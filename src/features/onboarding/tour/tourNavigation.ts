/**
 * Opens the page a tour step talks about. Uses the shared `navigationRef` because
 * the tour lives outside the navigator tree.
 */

import { StackActions } from "@react-navigation/native";
import { homeStackFromTabState } from "../../../navigation/homeTabStackState";
import { navigationRef } from "../../../navigation/navigationRef";
import type { TourRoute } from "./tourSteps";

const TARGETS: Record<TourRoute, { tab: string; params?: object }> = {
  home: { tab: "Home", params: { screen: "DashboardHome" } },
  book: { tab: "Home", params: { screen: "DashboardFeature", params: { featureId: "book-lesson" } } },
  sessions: { tab: "Schedule" },
  availability: { tab: "Home", params: { screen: "ShellSurface", params: { surfaceId: "trainerSchedule" } } },
  wallet: { tab: "Home", params: { screen: "ShellSurface", params: { surfaceId: "wallet" } } },
  community: { tab: "Home", params: { screen: "DashboardFeature", params: { featureId: "my-community" } } },
  chats: { tab: "Chats" },
  account: { tab: "Account" },
};

/** Pop the Home stack so tour pages don't pile up on top of each other. */
function popHomeStack() {
  const main = navigationRef.getRootState()?.routes.find((r) => r.name === "Main");
  const tabs = main?.state?.routes.find((r) => r.name === "Tabs");
  const stack = homeStackFromTabState(tabs?.state);
  if (stack?.key && (stack.index ?? 0) > 0) {
    navigationRef.dispatch({ ...StackActions.popToTop(), target: stack.key });
  }
}

export function goToTourRoute(route: TourRoute): void {
  if (!navigationRef.isReady()) return;
  popHomeStack();
  const { tab, params } = TARGETS[route];
  (navigationRef as any).navigate("Main", { screen: "Tabs", params: { screen: tab, params } });
}
