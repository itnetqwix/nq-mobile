import { CommonActions, StackActions } from "@react-navigation/native";
import type { NavigationState, PartialState } from "@react-navigation/native";
import type { MainTabParamList } from "./types";
import { homeStackFromTabState } from "./homeTabStackState";

export {
  focusedHomeStack,
  homeStackFromTabState,
  homeStackIndexFromTabState,
  homeTabShouldReturnToDashboard,
} from "./homeTabStackState";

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
  viaRoot: boolean;
};

function resolveTabHost(navigation: NavLike): TabHost | null {
  let cursor: NavLike | undefined = navigation;
  while (cursor) {
    try {
      const state = cursor.getState?.();
      const names = state?.routeNames as string[] | undefined;
      if (Array.isArray(names) && names.includes("Home") && cursor.dispatch) {
        return {
          dispatch: cursor.dispatch.bind(cursor),
          tabState: state,
          viaDrawer: false,
          viaRoot: false,
        };
      }
      if (Array.isArray(names) && names.includes("Tabs") && cursor.dispatch) {
        const tabsRoute = state?.routes?.[state.index ?? 0];
        const nested =
          tabsRoute?.name === "Tabs" ? (tabsRoute.state as NavigationState | undefined) : undefined;
        return {
          dispatch: cursor.dispatch.bind(cursor),
          tabState: nested,
          viaDrawer: true,
          viaRoot: false,
        };
      }
      if (Array.isArray(names) && names.includes("Main") && cursor.dispatch) {
        return {
          dispatch: cursor.dispatch.bind(cursor),
          tabState: undefined,
          viaDrawer: false,
          viaRoot: true,
        };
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
      viaRoot: false,
    };
  }
  return null;
}

function navigateToHomeTab(
  dispatch: TabHost["dispatch"],
  viaDrawer: boolean
): void {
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

/**
 * Canonical "go to dashboard home" — drawer Home, Home tab re-tap, shortcuts.
 * Pops/resets the Home stack when nested (e.g. Game Plans), including when
 * another bottom tab is focused so the Home control always lands on the dashboard.
 */
export function navigateHomeDashboard(navigation: NavLike): void {
  const host = resolveTabHost(navigation);
  if (!host) return;

  const { dispatch, tabState, viaDrawer, viaRoot } = host;
  const onHomeTab = tabState?.routes?.[tabState.index ?? 0]?.name === "Home";
  const stack = homeStackFromTabState(tabState);
  const stackKey = stack?.key;
  const stackIndex = stack?.index ?? 0;
  const rootName = stack?.routes?.[0]?.name;

  if (viaRoot) {
    dispatch(
      CommonActions.navigate({
        name: "Main",
        params: {
          screen: "Tabs",
          params: {
            screen: "Home" as keyof MainTabParamList,
            params: { screen: "DashboardHome" },
          },
        },
      } as never)
    );
    return;
  }

  // Lesson exit can mount Game Plans as the Home stack's only route. popToTop
  // stays there. Reset so the bottom Home control actually opens the dashboard.
  if (stackKey && rootName && rootName !== "DashboardHome") {
    dispatch({
      ...CommonActions.reset({
        index: 0,
        routes: [{ name: "DashboardHome" }],
      }),
      target: stackKey,
    });
    if (onHomeTab) return;
    navigateToHomeTab(dispatch, viaDrawer);
    return;
  }

  if (stackIndex > 0 && stackKey) {
    dispatch({
      ...StackActions.popToTop(),
      target: stackKey,
    });
    if (onHomeTab) return;
    navigateToHomeTab(dispatch, viaDrawer);
    return;
  }

  navigateToHomeTab(dispatch, viaDrawer);
}
