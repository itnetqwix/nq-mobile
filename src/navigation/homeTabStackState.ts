import type { NavigationState, PartialState } from "@react-navigation/native";

/** Tab navigator state: index of the nested Home stack, or 0 if at root / unknown. */
export function homeStackIndexFromTabState(
  state: NavigationState | PartialState<NavigationState> | undefined
): number {
  if (!state?.routes?.length) return 0;
  const tabRoute = state.routes[state.index ?? 0];
  if (tabRoute?.name !== "Home") return 0;
  const stack = tabRoute.state as { index?: number } | undefined;
  return stack?.index ?? 0;
}
