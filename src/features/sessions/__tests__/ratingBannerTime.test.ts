/** The rating popup opened from Home or Sessions states when the lesson was, not midnight. */
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { PostSessionRatingBanner } from "../components/PostSessionRatingBanner";

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n(), { virtual: true });
jest.mock("@/components/ui", () => require("../../auth/__tests__/support/rn").uiKit(), { virtual: true });
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("../../calling/components/RatingsModal", () => ({
  RatingsModal: require("../../auth/__tests__/support/rn").host("RatingsModal"),
}));
jest.mock("../../calling/postSessionRatingStore", () => ({
  confirmViewerRated: jest.fn(async () => false),
  consumePendingSessionRating: jest.fn(async () => null),
  dismissRatingBanner: jest.fn(),
  isRatingBannerDismissed: jest.fn(async () => false),
  markSessionRatingShown: jest.fn(),
}));
jest.mock("../../../lib/sessions/shouldOfferSessionRating", () => ({
  shouldOfferSessionRating: () => true,
}));
jest.mock("../../../lib/queryInvalidation", () => ({
  invalidateSessionsNow: jest.fn(),
  patchSessionInQueryCaches: jest.fn(),
}));
jest.mock("../../tips/TipSheet", () => ({ TipSheet: () => null }));
jest.mock("../../tips/TipPromptBanner", () => ({ dismissTipPrompt: jest.fn() }));
jest.mock("../../tips/tipsApi", () => ({ fetchTipQuote: jest.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("shows the lesson's start time, not the date stored at midnight UTC", async () => {
  const session = {
    _id: "lesson-1",
    booked_date: "2026-12-26T00:00:00.000Z",
    start_time: "2026-12-26T08:17:00.000Z",
  };
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(
      React.createElement(PostSessionRatingBanner, { session, accountType: "Trainee" })
    );
    await new Promise((r) => setImmediate(r));
  });

  const expected = new Date(session.start_time).toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  expect(tree.root.findByType("RatingsModal" as never).props.sessionWhen).toBe(expected);
  act(() => tree.unmount());
});
