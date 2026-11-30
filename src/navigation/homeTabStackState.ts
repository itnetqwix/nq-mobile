import type { NavigationState, PartialState } from "@react-navigation/native";

type HomeStackSlice = {
  key?: string;
  index?: number;
  routes?: { name?: string }[];
};

/** Home tab's nested stack, whether or not that tab is focused. */
export function homeStackFromTabState(
  state: NavigationState | PartialState<NavigationState> | undefined
): HomeStackSlice | null {
  if (!state?.routes?.length) return null;
  const homeRoute = state.routes.find((r) => r?.name === "Home");
  if (!homeRoute) return null;
  return (homeRoute.state as HomeStackSlice | undefined) ?? null;
}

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
  return homeStackFromTabState(state)?.index ?? 0;
}

/**
 * Home stack is not the dashboard — either nested screens, or a non-dashboard
 * root (post-lesson Game Plans). True even when another bottom tab is focused,
 * so the Home control can still reset before switching tabs.
 */
export function homeTabShouldReturnToDashboard(
  state: NavigationState | PartialState<NavigationState> | undefined
): boolean {
  const stack = homeStackFromTabState(state);
  if (!stack?.routes?.length) return false;
  const root = stack.routes[0]?.name;
  if (root && root !== "DashboardHome") return true;
  return (stack.index ?? 0) > 0;
}
