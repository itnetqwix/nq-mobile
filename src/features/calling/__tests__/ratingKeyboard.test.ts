/** The mandatory popup cannot be closed, so the review box and Submit must stay reachable. */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

const mockScrollToEnd = jest.fn();
const mockPostRating = jest.fn(async (_payload: Record<string, unknown>) => ({}));
let mockKeyboardShown: (() => void) | undefined;
jest.mock("react-native", () => {
  const React = require("react");
  const { reactNative, host } = require("../../auth/__tests__/support/rn");
  return reactNative({
    Modal: host("Modal"),
    TouchableWithoutFeedback: host("TouchableWithoutFeedback"),
    Keyboard: {
      dismiss: jest.fn(),
      addListener: (event: string, listener: () => void) => {
        if (event === "keyboardDidShow") mockKeyboardShown = listener;
        return { remove: jest.fn() };
      },
    },
    ScrollView: React.forwardRef(function ScrollView(props: { children: unknown }, ref: unknown) {
      React.useImperativeHandle(ref, () => ({ scrollToEnd: mockScrollToEnd }));
      return React.createElement("ScrollView", props, props.children);
    }),
  });
});
jest.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: require("../../auth/__tests__/support/rn").host("AnimatedView") },
  FadeIn: { duration: () => undefined },
}));
jest.mock("expo-constants", () => ({ __esModule: true, default: {} }));
jest.mock("@/components/ui", () => ({ Icon: () => null }));
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n());
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("../../../constants/accountType", () => ({ AccountType: { TRAINER: "Trainer" } }));
jest.mock("../../../lib/queryKeys", () => ({ queryKeys: {} }));
jest.mock("../../../lib/timing", () => ({
  useSubmitGuard: () => ({ submitting: false, guard: (run: () => unknown) => run() }),
}));
jest.mock("../../../lib/ui/useOverlaySheetStyles", () => ({ useOverlaySheetStyles: () => ({}) }));
jest.mock("../../../lib/haptics", () => ({ haptics: { success: jest.fn(), error: jest.fn() } }));
jest.mock("../../../lib/a11y/useReduceMotion", () => ({ useReduceMotion: () => true }));
jest.mock("../../points/api/pointsApi", () => ({}));
jest.mock("../../points/hooks/usePointsFeatures", () => ({ usePointsFeatures: () => ({}) }));
jest.mock("../postSessionApi", () => ({ postRating: mockPostRating }));
jest.mock("../../ai/LessonSummaryCard", () => ({ __esModule: true, default: () => null }));
jest.mock("../../reviews/StarRatingInput", () => ({
  StarRatingInput: require("../../auth/__tests__/support/rn").host("Stars"),
}));
jest.mock("../../reviews/ratingUtils", () => ({ ratingLabel: () => null }));
jest.mock("../../feedback/FeedbackSheet", () => ({ FeedbackSheet: () => null }));
jest.mock("../../plans/components/PlanRecordingCard", () => ({ PlanRecordingCard: () => null }));
jest.mock("../../reviews/storeReviewPrompt", () => ({
  isPositiveRating: () => true,
  recordRatingAndCheckPrompt: jest.fn(async () => false),
}));

import { RatingsModal } from "../components/RatingsModal";

let tree!: ReactTestRenderer;
function open(over: Record<string, unknown> = {}) {
  act(() => {
    tree = create(
      React.createElement(RatingsModal, {
        visible: true,
        onClose: jest.fn(),
        bookingId: "b1",
        accountType: "Trainee",
        ...over,
      })
    );
  });
}
const all = (type: string, root = tree.root) => root.findAll((n) => (n.type as unknown) === type);
const one = (type: string) => all(type)[0];
const texts = (root = tree.root) => all("Text", root).map((n) => n.props.children);
const pressSubmit = () =>
  act(async () => {
    all("Pressable")
      .filter((p) => texts(p).includes("postSessionRating.submit"))
      .pop()!
      .props.onPress();
  });

beforeEach(() => jest.clearAllMocks());
afterEach(() => act(() => tree.unmount()));

it("scrolls the review box into view while typing, whenever the space or the text changes", () => {
  open();
  const scroll = one("ScrollView");
  const reveals = [
    () => scroll.props.onLayout?.(),
    () => scroll.props.onContentSizeChange?.(),
    () => mockKeyboardShown?.(),
  ];
  reveals.forEach((reveal) => act(reveal));
  expect(mockScrollToEnd).not.toHaveBeenCalled();

  act(() => one("TextInput").props.onFocus?.());
  reveals.forEach((reveal) => {
    mockScrollToEnd.mockClear();
    act(reveal);
    expect(mockScrollToEnd).toHaveBeenCalled();
  });
});

it("keeps Submit and its error outside the scrolling part", async () => {
  open();
  await pressSubmit();
  const scrolled = texts(one("ScrollView"));
  for (const text of ["postSessionRating.submit", "postSessionRating.alertStarsBody"]) {
    expect(texts()).toContain(text);
    expect(scrolled).not.toContain(text);
  }
});

it("still cannot be closed or skipped after a lesson", () => {
  open();
  expect(one("Modal").props.onRequestClose).toBeUndefined();
  expect(texts()).not.toContain("postSessionRating.skip");
});

it.each([
  ["after a lesson", true],
  ["from Home or Sessions", false],
])("submits without a written review %s", async (_from, isFromCall) => {
  open({ isFromCall });
  all("Stars").forEach((stars) => act(() => stars.props.onChange(5)));
  await pressSubmit();
  expect(mockPostRating).toHaveBeenCalledWith(
    expect.objectContaining({ booking_id: "b1", remarksInfo: undefined })
  );
});
