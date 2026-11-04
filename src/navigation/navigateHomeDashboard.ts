import { CommonActions, StackActions } from "@react-navigation/native";
import type { NavigationState, PartialState } from "@react-navigation/native";
import type { MainTabParamList } from "./types";
import { homeStackIndexFromTabState } from "./homeTabStackState";

export { homeStackIndexFromTabState } from "./homeTabStackState";

type NavLike = {
  getState?: () => NavigationState | PartialState<NavigationState> | undefined;
  // RN `dispatch` is contravariant vs `(action: unknown) => void`; keep loose so drawer/tab props assign.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  dispatch?: (action: any) => void;
  getParent?: () => NavLike | undefined;
};

type TabHost = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  dispatch: (action: any) => void;
  /** Bottom-tab navigator state, whether `host` is the tab nav or the drawer. */
  tabState: NavigationState | PartialState<NavigationState> | undefined;
  viaDrawer: boolean;
};

function resolveTabHost(navigation: NavLike): TabHost | null {
  let cursor: NavLike | undefined = navigation;
  while (cursor) {
    try {
      const state = cursor.getState?.();
      const names = state?.routeNames as string[] | undefined;
      if (Array.isArray(names) && names.includes("Home") && cursor.dispatch) {
        return { dispatch: cursor.dispatch.bind(cursor), tabState: state, viaDrawer: false };
      }
      if (Array.isArray(names) && names.includes("Tabs") && cursor.dispatch) {
        const tabsRoute = state?.routes?.[state.index ?? 0];
        const nested =
          tabsRoute?.name === "Tabs" ? (tabsRoute.state as NavigationState | undefined) : undefined;
        return { dispatch: cursor.dispatch.bind(cursor), tabState: nested, viaDrawer: true };
      }
    } catch {
      /* walk up */
    }
    cursor = typeof cursor.getParent === "function" ? cursor.getParent() : undefined;
  }
  if (navigation.dispatch) {
    return {
      dispatch: navigation.dispatch.bind(navigation),
      tabState: undefined,
      viaDrawer: false,
    };
  }
  return null;
}

/**
 * Canonical "go to dashboard home" — drawer Home, Home tab re-tap, shortcuts.
 * Pops the Home stack when already on the Home tab but nested (e.g. Game Plans).
 */
export function navigateHomeDashboard(navigation: NavLike): void {
  const host = resolveTabHost(navigation);
  if (!host) return;

  const { dispatch, tabState, viaDrawer } = host;
  const onHomeTab = tabState?.routes?.[tabState.index ?? 0]?.name === "Home";
  const homeRoute = tabState?.routes?.find((r) => r.name === "Home");
  const stackKey = homeRoute?.state?.key;
  const stackIndex = homeStackIndexFromTabState(tabState);

  if (onHomeTab && stackIndex > 0 && stackKey) {
    dispatch({
      ...StackActions.popToTop(),
      target: stackKey,
    });
    return;
  }

  if (viaDrawer) {
    dispatch(
      CommonActions.navigate({
        name: "Tabs",
        params: {
          screen: "Home" as keyof MainTabParamList,
          params: { screen: "DashboardHome" },
        },
      })
    );
    return;
  }

  dispatch(
    CommonActions.navigate({
      name: "Home" as keyof MainTabParamList,
      params: { screen: "DashboardHome" },
    } as never)
  );
}
