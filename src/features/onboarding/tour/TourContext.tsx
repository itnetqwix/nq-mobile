/**
 * Spotlight tour state: target registry, active tour, page navigation, the
 * first-run welcome, and completion persistence.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ViewInstance } from "react-native";
import * as SecureStore from "expo-secure-store";
import { useAuth } from "../../auth/context/AuthContext";
import { useTrainerSoftGate } from "../../verification/softGate/TrainerSoftGateContext";
import { postOnboardingTour } from "./tourApi";
import { goToTourRoute } from "./tourNavigation";
import {
  replayTourFor,
  selectTour,
  selectWelcome,
  TOUR_STEPS,
  TOUR_VERSIONS,
  type TourId,
  type TourProgress,
  type TourStep,
} from "./tourSteps";

export type TourRect = { x: number; y: number; width: number; height: number };

type ActiveTour = { tourId: TourId; steps: TourStep[]; index: number };

type TourContextValue = {
  active: ActiveTour | null;
  registerTarget: (id: string, ref: React.RefObject<ViewInstance | null>) => () => void;
  measureTarget: (id: string | null) => Promise<TourRect | null>;
  /** Tour to introduce with the first-run welcome screen, or `null`. */
  welcome: TourId | null;
  startFromWelcome: () => void;
  skipFromWelcome: () => void;
  /** Start the tour this user is due (no-op if none / already running). */
  maybeStart: () => void;
  /** Replay from Settings, regardless of completion state. */
  replay: () => void;
  next: () => void;
  back: () => void;
  finish: (action: "complete" | "skip") => void;
};

const noop = () => undefined;
const TourContext = createContext<TourContextValue>({
  active: null,
  registerTarget: () => noop,
  measureTarget: async () => null,
  welcome: null,
  startFromWelcome: noop,
  skipFromWelcome: noop,
  maybeStart: noop,
  replay: noop,
  next: noop,
  back: noop,
  finish: noop,
});

export const useTour = () => useContext(TourContext);

export function TourProvider({ children }: { children: React.ReactNode }) {
  const { user, accountType, status, patchUser } = useAuth();
  const { reviewStatus } = useTrainerSoftGate();
  const targets = useRef(new Map<string, React.RefObject<ViewInstance | null>>());
  const [active, setActive] = useState<ActiveTour | null>(null);
  // Tours already shown/finished this session — guards against re-trigger before /user/me refreshes.
  const shownRef = useRef(new Set<string>());
  const userId = user?._id ? String(user._id) : null;
  const welcomeKey = userId ? `nq.welcome.seen.${userId}` : null;
  /** `null` while the stored flag is loading, so neither welcome nor tour can jump the gun. */
  const [welcomeSeen, setWelcomeSeen] = useState<{ key: string; seen: boolean } | null>(null);

  const progress = (user?.onboarding_tour ?? null) as TourProgress | null;

  const registerTarget = useCallback((id: string, ref: React.RefObject<ViewInstance | null>) => {
    targets.current.set(id, ref);
    return () => {
      if (targets.current.get(id) === ref) targets.current.delete(id);
    };
  }, []);

  const measureTarget = useCallback(
    (id: string | null): Promise<TourRect | null> =>
      new Promise((resolve) => {
        const node = id ? targets.current.get(id)?.current : null;
        if (!node) return resolve(null);
        node.measureInWindow((x, y, w, h) => resolve(w > 0 && h > 0 ? { x, y, width: w, height: h } : null));
      }),
    []
  );

  useEffect(() => {
    if (!welcomeKey) return;
    let cancelled = false;
    void SecureStore.getItemAsync(welcomeKey)
      .catch(() => null)
      .then((value) => {
        if (!cancelled) setWelcomeSeen({ key: welcomeKey, seen: value === "1" });
      });
    return () => {
      cancelled = true;
    };
  }, [welcomeKey]);

  const selection = {
    eligible: user?.onboarding_tour_eligible === true,
    accountType,
    reviewStatus,
    progress,
  };
  const welcomeLoaded = !!welcomeKey && welcomeSeen?.key === welcomeKey;
  const welcome =
    status === "signedIn" && !active && welcomeLoaded && !welcomeSeen.seen ? selectWelcome(selection) : null;

  const start = useCallback(
    (tourId: TourId) => {
      shownRef.current.add(`${userId}:${tourId}`);
      setActive({ tourId, steps: TOUR_STEPS[tourId], index: 0 });
    },
    [userId]
  );

  const maybeStart = useCallback(() => {
    // The welcome screen starts the first tour itself.
    if (active || welcome || !welcomeLoaded || status !== "signedIn") return;
    const tourId = selectTour(selection);
    if (tourId && !shownRef.current.has(`${userId}:${tourId}`)) start(tourId);
  }, [active, welcome, welcomeLoaded, status, user, accountType, reviewStatus, progress, userId, start]);

  const markWelcomeSeen = useCallback(() => {
    if (!welcomeKey) return;
    setWelcomeSeen({ key: welcomeKey, seen: true });
    void SecureStore.setItemAsync(welcomeKey, "1").catch(() => undefined);
  }, [welcomeKey]);

  const startFromWelcome = useCallback(() => {
    if (!welcome) return;
    markWelcomeSeen();
    start(welcome);
  }, [welcome, markWelcomeSeen, start]);

  const replay = useCallback(() => {
    const tourId = replayTourFor(accountType, reviewStatus);
    if (tourId) start(tourId);
  }, [accountType, reviewStatus, start]);

  const next = useCallback(
    () => setActive((a) => (a && a.index < a.steps.length - 1 ? { ...a, index: a.index + 1 } : a)),
    []
  );
  const back = useCallback(() => setActive((a) => (a && a.index > 0 ? { ...a, index: a.index - 1 } : a)), []);

  const record = useCallback(
    (tourId: TourId, action: "complete" | "skip") => {
      const version = TOUR_VERSIONS[tourId];
      shownRef.current.add(`${userId}:${tourId}`);
      patchUser({
        onboarding_tour: {
          ...(progress ?? {}),
          [tourId]: { version, completed_at: new Date().toISOString(), skipped: action === "skip" },
        },
      });
      postOnboardingTour(tourId, version, action).catch(() => undefined);
    },
    [patchUser, progress, userId]
  );

  const finish = useCallback(
    (action: "complete" | "skip") => {
      if (!active) return;
      setActive(null);
      goToTourRoute("home");
      record(active.tourId, action);
    },
    [active, record]
  );

  const skipFromWelcome = useCallback(() => {
    if (!welcome) return;
    markWelcomeSeen();
    record(welcome, "skip");
  }, [welcome, markWelcomeSeen, record]);

  // Open the page for the current step (Next and Back alike).
  const route = active ? active.steps[active.index]?.route ?? "home" : null;
  useEffect(() => {
    if (route) goToTourRoute(route);
  }, [route]);

  // Close the tour if the user signs out mid-way.
  useEffect(() => {
    if (status !== "signedIn") setActive(null);
  }, [status]);

  const value = useMemo(
    () => ({
      active,
      registerTarget,
      measureTarget,
      welcome,
      startFromWelcome,
      skipFromWelcome,
      maybeStart,
      replay,
      next,
      back,
      finish,
    }),
    [active, registerTarget, measureTarget, welcome, startFromWelcome, skipFromWelcome, maybeStart, replay, next, back, finish]
  );
  return <TourContext.Provider value={value}>{children}</TourContext.Provider>;
}
