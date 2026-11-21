/**
 * Spotlight tour state: target registry + active tour + completion persistence.
 *
 * Targets register a View ref via `<TourTarget id>`; bottom-tab targets (`tab.<Route>`)
 * are computed from the fixed tab bar geometry (4 equal segments, see `VISIBLE_TABS`).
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
import { useWindowDimensions, type View, type ViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../../auth/context/AuthContext";
import { useTrainerSoftGate } from "../../verification/softGate/TrainerSoftGateContext";
import { FLOATING_TAB_BAR_HEIGHT } from "../../../navigation/tabBarInsets";
import { postOnboardingTour } from "./tourApi";
import {
  replayTourFor,
  selectTour,
  TOUR_STEPS,
  TOUR_VERSIONS,
  VISIBLE_TABS,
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
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const targets = useRef(new Map<string, React.RefObject<ViewInstance | null>>());
  const [active, setActive] = useState<ActiveTour | null>(null);
  // Tours already shown/finished this session — guards against re-trigger before /user/me refreshes.
  const shownRef = useRef(new Set<TourId>());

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
        if (!id) return resolve(null);
        if (id.startsWith("tab.")) {
          const idx = VISIBLE_TABS.indexOf(id.slice(4) as (typeof VISIBLE_TABS)[number]);
          if (idx < 0) return resolve(null);
          const w = width / VISIBLE_TABS.length;
          return resolve({
            x: idx * w,
            y: height - insets.bottom - FLOATING_TAB_BAR_HEIGHT,
            width: w,
            height: FLOATING_TAB_BAR_HEIGHT,
          });
        }
        const node = targets.current.get(id)?.current;
        if (!node) return resolve(null);
        node.measureInWindow((x, y, w, h) => resolve(w > 0 && h > 0 ? { x, y, width: w, height: h } : null));
      }),
    [width, height, insets.bottom]
  );

  const start = useCallback((tourId: TourId) => {
    shownRef.current.add(tourId);
    setActive({ tourId, steps: TOUR_STEPS[tourId], index: 0 });
  }, []);

  const maybeStart = useCallback(() => {
    if (active || status !== "signedIn") return;
    const tourId = selectTour({
      eligible: user?.onboarding_tour_eligible === true,
      accountType,
      reviewStatus,
      progress,
    });
    if (tourId && !shownRef.current.has(tourId)) start(tourId);
  }, [active, status, user, accountType, reviewStatus, progress, start]);

  const replay = useCallback(() => {
    const tourId = replayTourFor(accountType, reviewStatus);
    if (tourId) start(tourId);
  }, [accountType, reviewStatus, start]);

  const next = useCallback(
    () => setActive((a) => (a && a.index < a.steps.length - 1 ? { ...a, index: a.index + 1 } : a)),
    []
  );
  const back = useCallback(() => setActive((a) => (a && a.index > 0 ? { ...a, index: a.index - 1 } : a)), []);

  const finish = useCallback(
    (action: "complete" | "skip") => {
      if (!active) return;
      const { tourId } = active;
      const version = TOUR_VERSIONS[tourId];
      setActive(null);
      patchUser({
        onboarding_tour: {
          ...(progress ?? {}),
          [tourId]: { version, completed_at: new Date().toISOString(), skipped: action === "skip" },
        },
      });
      postOnboardingTour(tourId, version, action).catch(() => undefined);
    },
    [active, patchUser, progress]
  );

  // Close the tour if the user signs out mid-way.
  useEffect(() => {
    if (status !== "signedIn") setActive(null);
  }, [status]);

  const value = useMemo(
    () => ({ active, registerTarget, measureTarget, maybeStart, replay, next, back, finish }),
    [active, registerTarget, measureTarget, maybeStart, replay, next, back, finish]
  );
  return <TourContext.Provider value={value}>{children}</TourContext.Provider>;
}
