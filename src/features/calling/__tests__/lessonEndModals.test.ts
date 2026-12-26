/** The partner-left prompt and reason form when the lesson cannot be ended. */
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { SessionDepartureModal } from "../components/SessionDepartureModal";
import { MeetingSessionModals } from "../meeting/MeetingSessionModals";

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: require("../../auth/__tests__/support/rn").host("AnimatedView") },
  FadeIn: { duration: () => undefined },
  FadeOut: { duration: () => undefined },
}));
jest.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
jest.mock("../../../theme/motion", () => ({ durations: { base: 1, fast: 1 } }));
jest.mock("../meetingTheme", () => ({ meetingTheme: new Proxy({}, { get: () => "black" }) }));
jest.mock("../../../constants/accountType", () => ({ AccountType: {} }));
jest.mock("../../../navigation/navigationRef", () => ({}));
jest.mock("../../../lib/analytics", () => ({ track: jest.fn() }));
jest.mock("../../../lib/queryInvalidation", () => ({}));
jest.mock("../../../lib/sessions/sessionRatingUtils", () => ({}));
jest.mock("../../ops/opsEventsApi", () => ({ reportOpsEvent: jest.fn() }));
jest.mock("../clipSyncUtils", () => ({ clipIdOf: () => "" }));
jest.mock("../postSessionRatingStore", () => ({}));
jest.mock("../screenshotUploadQueue", () => ({}));
jest.mock("../hooks/useExtensionPickerPrefetch", () => ({ useExtensionPickerPrefetch: () => null }));
function mockStub(name: string) {
  return { [name]: require("../../auth/__tests__/support/rn").host(name) };
}
jest.mock("../components/ClipPickerModal", () => mockStub("ClipPickerModal"));
jest.mock("../components/ExtensionWaitingForCoachModal", () => mockStub("ExtensionWaitingForCoachModal"));
jest.mock("../components/RatingsModal", () => mockStub("RatingsModal"));
jest.mock("../components/EarlyEndReasonModal", () => mockStub("EarlyEndReasonModal"));
jest.mock("../components/SessionExtensionModal", () => mockStub("SessionExtensionModal"));
jest.mock("../components/SessionGamePlanModal", () => mockStub("SessionGamePlanModal"));
jest.mock("../components/SessionHandoffScreen", () => mockStub("SessionHandoffScreen"));
jest.mock("../components/SessionRejoinBlockedModal", () => mockStub("SessionRejoinBlockedModal"));
jest.mock("../components/SessionScreenshotDetailsModal", () => mockStub("SessionScreenshotDetailsModal"));
jest.mock("../components/SessionScreenshotSheet", () => mockStub("SessionScreenshotSheet"));
jest.mock("../components/ScreenshotUploadChip", () => mockStub("ScreenshotUploadChip"));
jest.mock("../components/SessionTimeWarningModal", () => mockStub("SessionTimeWarningModal"));
jest.mock("../components/TrainerExtensionRequestModal", () => mockStub("TrainerExtensionRequestModal"));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const prompt = {
  sessionId: "lesson-1",
  departedRole: "trainer" as const,
  departedDisplayName: "Larry",
  rejoinDeadlineAt: null,
  bookedEndAt: null,
};
const HINT = "This lesson has not started yet, so it cannot be ended.";

const render = (el: React.ReactElement) => {
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => {
    tree = TestRenderer.create(el);
  });
  return tree;
};
const buttons = (tree: TestRenderer.ReactTestRenderer) =>
  tree.root.findAll((n) => n.type === ("Pressable" as never)).map((n) => n.props.accessibilityLabel);

describe("partner-left prompt", () => {
  const modal = (extra: object) =>
    render(
      React.createElement(SessionDepartureModal, {
        visible: true,
        prompt,
        isTrainer: false,
        responding: false,
        autoStayMs: 0,
        onStay: jest.fn(),
        onEndSession: jest.fn(),
        ...extra,
      })
    );

  it("offers only Stay, with the reason, while the lesson cannot be ended", () => {
    const tree = modal({ endBlockedHint: HINT });
    expect(buttons(tree)).toEqual(["Stay in lesson"]);
    expect(JSON.stringify(tree.toJSON())).toContain(HINT);
  });

  it("offers Stay and End otherwise, and shows a refusal message", () => {
    const tree = modal({ notice: "Refused by the server." });
    expect(buttons(tree)).toEqual(["Stay in lesson", "End lesson"]);
    expect(JSON.stringify(tree.toJSON())).toContain("Refused by the server.");
  });
});

describe("reason form after accepting a departure", () => {
  it("closes when the server refuses, so Stay is reachable", async () => {
    const setEndPartnerReasonOpen = jest.fn();
    const props = {
      lessonId: "lesson-1",
      isTrainer: false,
      departure: { prompt, responding: false, respond: jest.fn(async () => false) },
      endPartnerReasonOpen: true,
      setEndPartnerReasonOpen,
      setPartnerStayedAfterDeparture: jest.fn(),
      setWrapUpOpen: jest.fn(),
      liveLessonUx: { activeModal: null, showExtensionWaitingCoach: false },
      extensionFlow: {},
      screenshot: { screenshotKeys: [] },
      sessionBookingClips: [],
      selectedClips: [],
    } as never;
    const tree = render(React.createElement(MeetingSessionModals, props));
    const form = tree.root.find((n) => n.type === ("EarlyEndReasonModal" as never));
    await act(async () => void form.props.onConfirm({ reasonCode: "other" }));
    expect(setEndPartnerReasonOpen).toHaveBeenCalledWith(false);
  });
});
