import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, Text, View, type AppStateStatus } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { NetQwixLoader } from "../../../components/brand/NetQwixLoader";
import { getColdStartUnlockSnapshot } from "../security/coldStartUnlock";
import { requireAppUnlock } from "../security/appUnlock";
import { Button } from "../../../components/ui";
import { space, typography, useThemeColors } from "../../../theme";
import { useAuth } from "../context/AuthContext";

type Props = {
  children: React.ReactNode;
};

/** Re-prompt biometrics if the app was in background for more than this. */
const RELOCK_THRESHOLD_MS = 60 * 1000;

export function AppUnlockGate({ children }: Props) {
  const coldStart = getColdStartUnlockSnapshot();
  const [ready, setReady] = useState(
    coldStart.attempted ? coldStart.succeeded === true : false
  );
  const [failed, setFailed] = useState(
    coldStart.attempted ? coldStart.succeeded === false : false
  );
  const coldStartConsumed = useRef(coldStart.attempted);
  const backgroundedAt = useRef<number | null>(null);
  const { signOut } = useAuth();
  const { t } = useAppTranslation();
  const c = useThemeColors();

  const unlock = useCallback(async () => {
    setReady(false);
    setFailed(false);
    const ok = await requireAppUnlock().catch(() => false);
    if (ok) setReady(true);
    else setFailed(true);
  }, []);

  useEffect(() => {
    if (!coldStartConsumed.current) void unlock();
  }, [unlock]);

  /**
   * Foreground re-lock — keeps the app unlocked while the user is actively
   * using it but forces a fresh biometric prompt if it sat in the background
   * for longer than `RELOCK_THRESHOLD_MS`.
   */
  useEffect(() => {
    if (!ready) return;
    const sub = AppState.addEventListener("change", (next: AppStateStatus) => {
      if (next === "background" || next === "inactive") {
        backgroundedAt.current = Date.now();
        return;
      }
      if (next === "active") {
        const since = backgroundedAt.current;
        backgroundedAt.current = null;
        if (since === null) return;
        if (Date.now() - since < RELOCK_THRESHOLD_MS) return;

        void unlock();
      }
    });
    return () => sub.remove();
  }, [ready, unlock]);

  if (failed) {
    return (
      <View style={[styles.locked, { backgroundColor: c.surface }]}>
        <Text style={[typography.titleLg, styles.title, { color: c.text }]}>
          {t("auth.unlockToContinue")}
        </Text>
        <Button label={t("common.tryAgain")} size="lg" onPress={() => void unlock()} />
        <Button label={t("auth.signOut")} variant="ghost" onPress={() => void signOut()} />
      </View>
    );
  }

  if (!ready) {
    return (
      <NetQwixLoader
        message="Unlocking…"
        variant="fullscreen"
        motion="quick"
        backdrop="solid"
        showTips
      />
    );
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  locked: { flex: 1, justifyContent: "center", gap: space.md, padding: space.lg },
  title: { textAlign: "center", marginBottom: space.md },
});
