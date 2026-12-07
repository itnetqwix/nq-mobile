import { useCallback } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import { useTabBarScrollContextOptional } from "../../../navigation/TabBarScrollContext";

/** Reports vertical scroll to hide/show the floating tab bar (Blinkit-style). */
export function useHomeScrollHandler() {
  const tabBar = useTabBarScrollContextOptional();

  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
      // At the very end, the bounce (and the list resizing as the bar leaves)
      // looks like scrolling up and would pop the bar straight back.
      if (contentOffset.y >= contentSize.height - layoutMeasurement.height - 2) return;
      tabBar?.reportScroll(contentOffset.y);
    },
    [tabBar]
  );

  return {
    onScroll,
    scrollEventThrottle: 16 as const,
  };
}
