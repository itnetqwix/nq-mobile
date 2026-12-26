import * as SplashScreen from "expo-splash-screen";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { requireAppUnlock } from "../../features/auth/security/appUnlock";
import {
  markColdStartUnlockResult,
  resetColdStartUnlockState,
} from "../../features/auth/security/coldStartUnlock";
import { useReduceMotion } from "../../lib/a11y/useReduceMotion";
import { useAppSelector } from "../../store/hooks";
import { selectAuthStatus } from "../../store/selectors";
import { AppSplashScreen } from "./AppSplashScreen";
import { getIrisReveal } from "./irisLoader";
import { onAppShellReady, signalSplashCalm, waitForJsIdle } from "./splashHandoff";
import {
  CALM_MS,
  HANDOFF_MAX_WAIT_MS,
  HANDOFF_SETTLE_MS,
  IDLE_FRAME_MS,
  IDLE_STABLE_FRAMES,
  REVEAL_MS,
  REVEAL_REDUCED_MS,
} from "./splashMotion";
import { SPLASH_MAX_WAIT_MS, splashRemainingMs } from "./splashConstants";

SplashScreen.preventAutoHideAsync().catch(() => {
  /* Expo Go / web may not support native splash control */
});

/** Extra time past the nominal reveal length before the failsafe removes the splash. */
const REVEAL_FAILSAFE_MS = 1500;

/** Never keep the native launch screen up longer than this waiting for the JS splash's first paint. */
const NATIVE_SPLASH_MAX_MS = 900;

/**
 * splash    – splash only; auth restore, locale and biometric unlock run behind it.
 * calming   – splash freezes its looping motion; nothing moves while the heavy mount is about to happen.
 * handoff   – app mounts *underneath* the still splash, then we wait for the JS thread to settle.
 * revealing – content lifts away and an iris opens on the finished app.
 * ready     – splash unmounted.
 */
type BootstrapPhase = "splash" | "calming" | "handoff" | "revealing" | "ready";

type Props = {
  children: React.ReactNode;
  /** Parent signals locale / other one-time init finished. */
  appInitReady?: boolean;
};

/**
 * Single cold-start splash: auth restore + locale + biometric unlock all happen
 * behind the light-blue branded screen so the white in-app loader never stacks.
 *
 * Hand-off (why it is smooth): the native launch screen and the JS splash show identical pixels, so there is
 * no flash between them. When boot is done the splash first goes still, *then* the app mounts under it — the
 * unavoidable frame hitches of a first mount happen while nothing is moving — and the splash only opens once
 * the navigator has laid out its first screen and the JS thread is producing smooth frames again. The reveal
 * itself runs on the UI thread, so it cannot be disturbed by whatever the Locker is still loading.
 */
export function AppBootstrapGate({ children, appInitReady = true }: Props) {
  const { t } = useAppTranslation();
  const authStatus = useAppSelector(selectAuthStatus);
  const [phase, setPhase] = useState<BootstrapPhase>("splash");
  const [unlockHandled, setUnlockHandled] = useState(false);
  // Min-display is measured from the splash's first paint (not gate mount), so a slow launch can never
  // cut the animation short.
  const [splashStartedAt, setSplashStartedAt] = useState<number | null>(null);
  const reduceMotion = useReduceMotion();
  const calmStarted = useRef(false);
  const nativeSplashHidden = useRef(false);

  const statusMessage = useMemo(() => {
    if (authStatus === "loading") {
      return t("splash.preparing", { defaultValue: "Getting things ready" });
    }
    if (authStatus === "signedIn" && !unlockHandled) {
      return t("splash.signingIn", { defaultValue: "Signing you in" });
    }
    if (!appInitReady) {
      return t("splash.almostThere", { defaultValue: "Almost there" });
    }
    return undefined;
  }, [authStatus, unlockHandled, appInitReady, t]);

  const authReady = authStatus !== "loading";

  // The native launch screen shows the same pixels as the splash's first frame, so keep it up until the JS
  // splash has painted its logo (or a short cap), then drop it — no blank frame in between.
  const hideNativeSplash = useCallback(() => {
    setSplashStartedAt((prev) => prev ?? Date.now());
    if (nativeSplashHidden.current) return;
    nativeSplashHidden.current = true;
    void SplashScreen.hideAsync().catch(() => {});
  }, []);

  useEffect(() => {
    const cap = setTimeout(hideNativeSplash, NATIVE_SPLASH_MAX_MS);
    return () => clearTimeout(cap);
  }, [hideNativeSplash]);

  useEffect(() => {
    if (authStatus === "loading") {
      setUnlockHandled(false);
      resetColdStartUnlockState();
      return;
    }

    if (authStatus !== "signedIn") {
      markColdStartUnlockResult(true);
      setUnlockHandled(true);
      return;
    }

    let cancelled = false;
    void (async () => {
      // A rejected prompt must not leave the splash up for good.
      const ok = await requireAppUnlock().catch(() => false);
      if (!cancelled) {
        markColdStartUnlockResult(ok);
        setUnlockHandled(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authStatus]);

  const shellReady = authReady && appInitReady && unlockHandled;

  const beginCalm = useCallback(() => {
    if (calmStarted.current) return;
    calmStarted.current = true;
    // Load the iris module now, while the splash is about to freeze — never mid-animation.
    if (!reduceMotion) getIrisReveal();
    // Deferred start-up work (analytics SDKs) runs now, while nothing on screen is moving.
    signalSplashCalm();
    setPhase("calming");
  }, [reduceMotion]);

  const beginReveal = useCallback(() => {
    setPhase((current) => (current === "handoff" ? "revealing" : current));
  }, []);

  useEffect(() => {
    if (!shellReady || splashStartedAt === null) return;

    const remaining = splashRemainingMs(Date.now() - splashStartedAt);
    const timer = setTimeout(beginCalm, remaining);
    return () => clearTimeout(timer);
  }, [shellReady, splashStartedAt, beginCalm]);

  useEffect(() => {
    const failsafe = setTimeout(beginCalm, SPLASH_MAX_WAIT_MS);
    return () => clearTimeout(failsafe);
  }, [beginCalm]);

  // Calming: a beat of stillness, then mount the app under the frozen splash.
  useEffect(() => {
    if (phase !== "calming") return;
    const timer = setTimeout(() => setPhase("handoff"), CALM_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  // Handoff: wait for the navigator's first screen, then for smooth JS frames, then reveal.
  useEffect(() => {
    if (phase !== "handoff") return;

    let cancelIdle: (() => void) | undefined;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = onAppShellReady(() => {
      settle = setTimeout(() => {
        cancelIdle = waitForJsIdle(beginReveal, {
          stableFrames: IDLE_STABLE_FRAMES,
          frameMs: IDLE_FRAME_MS,
          maxMs: HANDOFF_MAX_WAIT_MS,
        });
      }, HANDOFF_SETTLE_MS);
    });
    const failsafe = setTimeout(beginReveal, HANDOFF_MAX_WAIT_MS + 600);

    return () => {
      unsubscribe();
      clearTimeout(failsafe);
      if (settle) clearTimeout(settle);
      cancelIdle?.();
    };
  }, [phase, beginReveal]);

  const finishReveal = useCallback(() => {
    setPhase((current) => (current === "revealing" ? "ready" : current));
  }, []);

  // The splash is removed when its reveal animation actually completes (`onRevealed`), so a late start on a
  // busy thread can never cut it short. This timer is only a failsafe in case that callback never fires.
  useEffect(() => {
    if (phase !== "revealing") return;
    const timer = setTimeout(finishReveal, (reduceMotion ? REVEAL_REDUCED_MS : REVEAL_MS) + REVEAL_FAILSAFE_MS);
    return () => clearTimeout(timer);
  }, [phase, reduceMotion, finishReveal]);

  // Same tree shape in every phase: the app (keyed) never remounts when the splash goes away,
  // and the splash (keyed) never remounts when the app mounts underneath it.
  const appMounted = phase === "handoff" || phase === "revealing" || phase === "ready";

  return (
    <View style={styles.shell}>
      {appMounted ? (
        <View key="app" style={styles.shell}>
          {children}
        </View>
      ) : null}
      {phase !== "ready" ? (
        <View key="splash" style={StyleSheet.absoluteFill} pointerEvents="auto">
          <AppSplashScreen
            exiting={phase === "revealing"}
            calm={phase !== "splash"}
            message={statusMessage}
            onReady={hideNativeSplash}
            onRevealed={finishReveal}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1 },
});
