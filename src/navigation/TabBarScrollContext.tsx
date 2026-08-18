import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { floatingTabBarBottomInset } from "./tabBarInsets";

const HIDE_OFFSET = 120;
const SCROLL_DELTA_THRESHOLD = 8;
const MIN_SCROLL_Y_TO_HIDE = 64;

type TabBarScrollContextValue = {
  translateY: SharedValue<number>;
  reportScroll: (y: number) => void;
  setVisible: (visible: boolean) => void;
  overlayInset: number;
  setOverlayInset: (inset: number) => void;
};

const TabBarScrollContext = createContext<TabBarScrollContextValue | null>(null);

export function TabBarScrollProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const translateY = useSharedValue(0);
  const lastY = useSharedValue(0);
  const [overlayInset, setOverlayInset] = useState(() =>
    floatingTabBarBottomInset(insets.bottom)
  );

  const setVisible = useCallback(
    (visible: boolean) => {
      translateY.value = withTiming(visible ? 0 : HIDE_OFFSET, { duration: 220 });
    },
    [translateY]
  );

  const reportScroll = useCallback(
    (y: number) => {
      const prev = lastY.value;
      const delta = y - prev;
      lastY.value = y;

      if (y <= MIN_SCROLL_Y_TO_HIDE) {
        if (translateY.value !== 0) {
          translateY.value = withTiming(0, { duration: 220 });
        }
        return;
      }

      if (delta > SCROLL_DELTA_THRESHOLD) {
        if (translateY.value !== HIDE_OFFSET) {
          translateY.value = withTiming(HIDE_OFFSET, { duration: 220 });
        }
      } else if (delta < -SCROLL_DELTA_THRESHOLD) {
        if (translateY.value !== 0) {
          translateY.value = withTiming(0, { duration: 220 });
        }
      }
    },
    [lastY, translateY]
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

/** Overlay height reserved under tab scenes (0 when the bar is hidden). */
export function useTabBarOverlayInset(): number | null {
  return useTabBarScrollContextOptional()?.overlayInset ?? null;
}

export function useTabBarOverlayInsetSetter(): ((inset: number) => void) | undefined {
  return useTabBarScrollContextOptional()?.setOverlayInset;
}
