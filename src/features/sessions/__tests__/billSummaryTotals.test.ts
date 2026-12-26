/** The lines on a lesson bill add up to what the server charged. */
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { BookingDetailsModal } from "../components/BookingDetailsModal";
import { fetchSessionDetail } from "../../home/api/homeApi";

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n(), { virtual: true });
jest.mock("@/components/ui", () => require("../../auth/__tests__/support/rn").uiKit(), { virtual: true });
jest.mock("../../../components/ui", () => {
  const { host } = require("../../auth/__tests__/support/rn");
  return {
    AppText: host("Text"),
    Button: host("Button"),
    CloseButton: host("CloseButton"),
    Skeleton: host("Skeleton"),
  };
});
jest.mock("../components/SessionDetailParts", () => {
  const { host } = require("../../auth/__tests__/support/rn");
  return {
    ActionList: host("ActionList"),
    DetailLine: host("DetailLine"),
    DetailSection: host("DetailSection"),
    SessionHero: host("SessionHero"),
  };
});
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("../../home/api/homeApi", () => ({ fetchSessionDetail: jest.fn() }));
jest.mock("../../../lib/sessions/formatDualTimezone", () => ({ formatDualTimezoneLine: () => null }));
jest.mock("../../../lib/ui/useOverlaySheetStyles", () => ({
  pageSheetPaddingTop: () => 0,
  pageSheetPaddingBottom: () => 0,
  pageSheetKeyboardOffset: () => 0,
}));
jest.mock("../../dashboard/components/ReviewReplyThread", () => ({ ReviewReplyThread: () => null }));
jest.mock("../../payments/TrainerEarningsBreakdown", () => ({ TrainerEarningsBreakdown: () => null }));
jest.mock("../../../lib/featureFlags", () => ({ FLAGS: {}, useFeatureFlag: () => false }));
jest.mock("../../tips/TipSheet", () => ({ TipSheet: () => null }));
jest.mock("../../tips/TranscriptSheet", () => ({ TranscriptSheet: () => null }));
jest.mock("../../tips/tipsApi", () => ({ fetchSessionTips: jest.fn(async () => []), formatMinor: String }));
jest.mock("../../tips/tipEligibility", () => ({ canSendTip: () => false, tipBlockedNote: () => null }));
jest.mock("../../../lib/queryInvalidation", () => ({ invalidateSessionsNow: jest.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function bill(escrow: Record<string, number>) {
  (fetchSessionDetail as jest.Mock).mockResolvedValue({
    session: { _id: "lesson-1", status: "completed" },
    escrow,
    payment_summary: { displayAmountTrainee: escrow.charge_total_minor / 100 },
  });
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(
      React.createElement(BookingDetailsModal, {
        visible: true,
        session: { _id: "lesson-1", status: "completed" },
        isTrainer: false,
        onClose: () => undefined,
      })
    );
    await new Promise((r) => setImmediate(r));
  });
  const texts = tree.root
    .findAll((n) => (n.type as unknown) === "Text")
    .map((n) => [n.props.children].flat().join(""));
  act(() => tree.unmount());
  return texts;
}
/** A bill row renders its label immediately followed by its value. */
const valueOf = (texts: string[], label: string) => texts[texts.indexOf(label) + 1];

it("includes the service fee the trainee was charged", async () => {
  const texts = await bill({
    session_subtotal_minor: 2000,
    trainee_platform_fee_minor: 50,
    trainer_platform_fee_minor: 50,
    charge_total_minor: 2100,
  });
  expect(valueOf(texts, "sessions.bill.serviceFee")).toBe("$0.50");
  expect(valueOf(texts, "sessions.bill.grandTotal")).toBe("$21.00");
  expect(valueOf(texts, "sessions.bill.toPay")).toBe("$21.00");
});

it("includes peak pricing", async () => {
  const texts = await bill({
    session_subtotal_minor: 2000,
    surge_minor: 300,
    charge_total_minor: 2300,
  });
  expect(valueOf(texts, "sessions.bill.peakPricing")).toBe("$3.00");
  expect(valueOf(texts, "sessions.bill.grandTotal")).toBe("$23.00");
});

it("renders what it is given inside its own modal", () => {
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => {
    tree = TestRenderer.create(
      React.createElement(
        BookingDetailsModal,
        { visible: false, session: { _id: "lesson-1" }, isTrainer: false, onClose: () => undefined },
        React.createElement("Popup")
      )
    );
  });
  const modal = tree.root.find((n) => (n.type as unknown) === "Modal");
  expect(modal.findAll((n) => (n.type as unknown) === "Popup")).toHaveLength(1);
  act(() => tree.unmount());
});
