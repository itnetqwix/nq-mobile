/**
 * iOS presents a modal from the view controller it is declared in, and one controller can
 * present only one at a time. The rating popup opened from the details sheet must therefore
 * be declared inside that sheet, not beside it.
 */
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { SessionActionModal } from "../SessionActionModal";

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({}),
  useQuery: () => ({ data: undefined, refetch: jest.fn() }),
}));
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n(), { virtual: true });
jest.mock("@/components/ui", () => require("../../auth/__tests__/support/rn").uiKit(), { virtual: true });
jest.mock("../../../components/ui", () => {
  const { host } = require("../../auth/__tests__/support/rn");
  return { AppText: host("Text"), Button: host("Button"), CloseButton: host("CloseButton"), Pill: host("Pill") };
});
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("../../auth/context/AuthContext", () => ({ useAuth: () => ({ accountType: "Trainee" }) }));
jest.mock("../../home/api/homeApi", () => ({ fetchSessionDetail: jest.fn(async () => null) }));
jest.mock("../../../lib/ui/resultPopup", () => ({ showResult: jest.fn() }));
jest.mock("../../../lib/ui/notify", () => ({ notify: {} }));
jest.mock("../../../lib/ui/useOverlaySheetStyles", () => ({ useOverlaySheetStyles: () => ({}) }));
jest.mock("../../../lib/featureFlags", () => ({ FLAGS: {}, useFeatureFlag: () => false }));
jest.mock("../../../lib/http/getApiErrorMessage", () => ({ getApiErrorMessage: () => "" }));
jest.mock("../../../lib/queryInvalidation", () => ({}));
jest.mock("../offlineBookingActionQueue", () => ({}));
jest.mock("../../../navigation/navigationRef", () => ({ navigationRef: {} }));
jest.mock("../../../lib/calendar/addToCalendar", () => ({ addSessionToCalendar: jest.fn() }));
jest.mock("../../calling/postSessionRatingStore", () => ({ markSessionRatingShown: jest.fn() }));
jest.mock("../../calling/sessionLiveApi", () => ({}));
jest.mock("../components/BookingDetailsModal", () => ({
  BookingDetailsModal: require("../../auth/__tests__/support/rn").host("BookingDetailsModal"),
}));
jest.mock("../../calling/components/RatingsModal", () => ({
  RatingsModal: require("../../auth/__tests__/support/rn").host("RatingsModal"),
}));
jest.mock("../components/RescheduleSessionSheet", () => ({ RescheduleSessionSheet: () => null }));
jest.mock("../components/SessionEarlyEndActions", () => ({ SessionEarlyEndActions: () => null }));
jest.mock("../components/SessionCancellationInfo", () => ({
  CancellationPolicyNote: () => null,
  SessionCancellationSummary: () => null,
}));
jest.mock("../../instant-lesson/components/InstantLessonSessionActions", () => ({
  InstantLessonSessionActions: () => null,
}));
jest.mock("../../calling/components/SessionGamePlanModal", () => ({ SessionGamePlanModal: () => null }));
jest.mock("../../dashboard/components/locker/LockerViewerModal", () => ({ LockerViewerModal: () => null }));
jest.mock("../components/SessionDetailParts", () => {
  const { host } = require("../../auth/__tests__/support/rn");
  return {
    ActionList: host("ActionList"),
    DetailLine: host("DetailLine"),
    DetailSection: host("DetailSection"),
    SessionHero: host("SessionHero"),
  };
});
jest.mock("../lib/sessionGamePlanAccess", () => ({
  resolveSessionGamePlanViewer: jest.fn(),
  sessionPartyIds: () => ({}),
}));
jest.mock("../sessionActionStyles", () => ({ useStyles: () => ({}) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const session = {
  _id: "lesson-1",
  status: "completed",
  booked_date: "2026-06-15",
  start_time: "2026-06-15T14:00:00.000Z",
  end_time: "2026-06-15T15:00:00.000Z",
};

const find = (t: TestRenderer.ReactTestRenderer, name: string) =>
  t.root.findAll((n) => (n.type as unknown) === name);
const insideDetails = (node: TestRenderer.ReactTestInstance) => {
  for (let p = node.parent; p; p = p.parent) {
    if ((p.type as unknown) === "BookingDetailsModal") return true;
  }
  return false;
};

function open() {
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => {
    tree = TestRenderer.create(
      React.createElement(SessionActionModal, { visible: true, session, onClose: () => undefined })
    );
  });
  return tree;
}

it("declares the rating popup inside the details sheet while that sheet is up", () => {
  const tree = open();
  const viewDetails = find(tree, "Button").find((b) => b.props.label === "sessions.viewBookingDetails")!;
  act(() => viewDetails.props.onPress());
  act(() => find(tree, "BookingDetailsModal")[0].props.onRateSession());

  const popups = find(tree, "RatingsModal").filter((m) => m.props.visible);
  expect(popups).toHaveLength(1);
  expect(insideDetails(popups[0])).toBe(true);
  act(() => tree.unmount());
});

it("keeps one rating popup, outside the details sheet, while the sheet is closed", () => {
  const tree = open();
  const popups = find(tree, "RatingsModal");
  expect(popups).toHaveLength(1);
  expect(insideDetails(popups[0])).toBe(false);
  act(() => tree.unmount());
});
