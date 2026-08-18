import { useMemo } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTabBarOverlayInset } from "./TabBarScrollContext";
import { floatingTabBarBottomInset } from "./tabBarInsets";

/**
 * Extra bottom padding for lists/FABs.
 * Inside MainTabs the scene wrapper already clears the overlay bar, so this
 * returns only `extra`. Outside tabs it includes the full overlay height.
 */
export function useFloatingTabBarBottomInset(extra = 0): number {
  const insets = useSafeAreaInsets();
  const overlay = useTabBarOverlayInset();
  return useMemo(() => {
    if (overlay != null) return extra;
    return floatingTabBarBottomInset(insets.bottom) + extra;
  }, [overlay, insets.bottom, extra]);
}
