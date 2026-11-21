import type { NavigationState, PartialState } from "@react-navigation/native";
import { navigationRef } from "../../../navigation/navigationRef";
import { navigateHomeDashboard } from "../../../navigation/navigateHomeDashboard";

type ParentNav = {
  canGoBack?: () => boolean;
  goBack?: () => void;
  getState?: () => NavigationState | PartialState<NavigationState> | undefined;
};

/**
 * After sign-in, land on Home then dismiss the Auth modal.
 * `goBack` alone restored the tab the user signed in from (usually Account).
 */
export function dismissAuthAfterSignIn(navigation: {
  getParent?: () => ParentNav | undefined;
  canGoBack?: () => boolean;
  goBack?: () => void;
  getState?: () => NavigationState | PartialState<NavigationState> | undefined;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  dispatch?: (action: any) => void;
}): void {
  if (navigationRef.isReady()) {
    navigateHomeDashboard(navigationRef);
  } else {
    navigateHomeDashboard(navigation);
  }
  const parent = navigation.getParent?.();
  if (parent?.canGoBack?.()) {
    parent.goBack?.();
    return;
  }
  if (navigation.canGoBack?.()) {
    navigation.goBack?.();
  }
}
