import type { NavigationState, PartialState } from "@react-navigation/native";

type HomeStackSlice = {
  key?: string;
  index?: number;
  routes?: { name?: string }[];
};

/** Focused Home tab's nested stack, when the Home tab is the one on screen. */
export function focusedHomeStack(
  state: NavigationState | PartialState<NavigationState> | undefined
): HomeStackSlice | null {
  if (!state?.routes?.length) return null;
  const tabRoute = state.routes[state.index ?? 0];
  if (tabRoute?.name !== "Home") return null;
  return (tabRoute.state as HomeStackSlice | undefined) ?? null;
}

/** Tab navigator state: index of the nested Home stack, or 0 if at root / unknown. */
export function homeStackIndexFromTabState(
  state: NavigationState | PartialState<NavigationState> | undefined
): number {
  return focusedHomeStack(state)?.index ?? 0;
}

/**
 * Home is showing a screen that is not the dashboard.
 * Post-lesson Game Plans can be the stack root (index 0), so a plain pop is a no-op.
 */
export function homeTabShouldReturnToDashboard(
  state: NavigationState | PartialState<NavigationState> | undefined
): boolean {
  const stack = focusedHomeStack(state);
  if (!stack?.routes?.length) return false;
  const root = stack.routes[0]?.name;
  if (root && root !== "DashboardHome") return true;
  return (stack.index ?? 0) > 0;
}
