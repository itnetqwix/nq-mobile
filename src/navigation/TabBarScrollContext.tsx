import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import {
  Easing,
  makeMutable,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { floatingTabBarBottomInset } from "./tabBarInsets";

/** How far the tab bar translates off-screen when hidden on scroll. */
export const TAB_BAR_HIDE_OFFSET = 120;
const SCROLL_DELTA_THRESHOLD = 8;
const MIN_SCROLL_Y_TO_HIDE = 64;
const TAB_BAR_MOTION = { duration: 260, easing: Easing.out(Easing.cubic) };

type TabBarScrollContextValue = {
  translateY: SharedValue<number>;
  reportScroll: (y: number) => void;
  setVisible: (visible: boolean) => void;
  overlayInset: number;
  setOverlayInset: (inset: number) => void;
};

const TabBarScrollContext = createContext<TabBarScrollContextValue | null>(null);

/**
 * Hide progress of the tab bar (0 shown, TAB_BAR_HIDE_OFFSET hidden). Module level
 * so things mounted outside the provider (the Zizzy button) move in the same frame.
 */
export const tabBarTranslateY = makeMutable(0);
let targetOffset = 0;

export function setTabBarHidden(hidden: boolean): void {
  const next = hidden ? TAB_BAR_HIDE_OFFSET : 0;
  // Re-issuing the same animation on every scroll event restarts its easing and stutters.
  if (next === targetOffset) return;
  targetOffset = next;
  tabBarTranslateY.value = withTiming(next, TAB_BAR_MOTION);
}

export function TabBarScrollProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const translateY = tabBarTranslateY;
  const lastY = useSharedValue(0);
  const [overlayInset, setOverlayInset] = useState(() =>
    floatingTabBarBottomInset(insets.bottom)
  );

  const setVisible = useCallback((visible: boolean) => setTabBarHidden(!visible), []);

  const reportScroll = useCallback(
    (y: number) => {
      if (y <= MIN_SCROLL_Y_TO_HIDE) {
        lastY.value = y;
        setTabBarHidden(false);
        return;
      }
      const delta = y - lastY.value;
      // Keep the old anchor so a slow drag still adds up to the threshold.
      if (Math.abs(delta) <= SCROLL_DELTA_THRESHOLD) return;
      lastY.value = y;
      setTabBarHidden(delta > 0);
    },
    [lastY]
  );

  const value = useMemo(
    () => ({ translateY, reportScroll, setVisible, overlayInset, setOverlayInset }),
    [translateY, reportScroll, setVisible, overlayInset]
  );

  return (
    <TabBarScrollContext.Provider value={value}>{children}</TabBarScrollContext.Provider>
  );
}

export function useTabBarScrollContext(): TabBarScrollContextValue {
  const ctx = useContext(TabBarScrollContext);
  if (!ctx) {
    throw new Error("useTabBarScrollContext must be used within TabBarScrollProvider");
  }
  return ctx;
}

/** Optional — returns no-op handlers when provider is absent (e.g. tests). */
export function useTabBarScrollContextOptional(): TabBarScrollContextValue | null {
  return useContext(TabBarScrollContext);
}

export function useTabBarAnimatedOffset() {
  const ctx = useTabBarScrollContextOptional();
  const translateY = ctx?.translateY ?? null;

  return useAnimatedStyle(() => ({
    transform: [{ translateY: translateY ? translateY.value : 0 }],
  }));
}

/** Shrinks scene bottom padding in sync with the hide-on-scroll tab bar. */
export function useTabBarAnimatedSceneStyle() {
  const ctx = useTabBarScrollContextOptional();
  const translateY = ctx?.translateY;
  const maxInset = ctx?.overlayInset ?? 0;

  return useAnimatedStyle(() => {
    if (!translateY || maxInset <= 0) {
      return { paddingBottom: 0 };
    }
    const progress = Math.min(translateY.value / TAB_BAR_HIDE_OFFSET, 1);
    return { paddingBottom: maxInset * (1 - progress) };
  }, [maxInset]);
}

/** Overlay height reserved under tab scenes (0 when the bar is hidden). */
export function useTabBarOverlayInset(): number | null {
  return useTabBarScrollContextOptional()?.overlayInset ?? null;
}

export function useTabBarOverlayInsetSetter(): ((inset: number) => void) | undefined {
  return useTabBarScrollContextOptional()?.setOverlayInset;
}
