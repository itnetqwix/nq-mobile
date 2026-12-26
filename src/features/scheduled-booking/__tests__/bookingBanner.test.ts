/** A refusal shown in one booking must not be waiting in the next one. */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

const stable = { data: undefined, isLoading: false, isFetching: false, isError: false, refetch: jest.fn() };
jest.mock("@tanstack/react-query", () => ({
  useQuery: () => stable,
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
  useMutation: () => ({ mutate: jest.fn(), isPending: false }),
}));
jest.mock("../../../api/client", () => ({ apiClient: {} }));
jest.mock("../../../lib/calendar/addToCalendar", () => ({ addEventToCalendar: jest.fn() }));
jest.mock("../../../lib/analytics", () => ({ track: jest.fn() }));
const mockUser = { _id: "u1" };
jest.mock("../../auth/context/AuthContext", () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock("../../notifications/NotificationContext", () => ({
  NOTIFICATION_TITLES: {},
  NOTIFICATION_TYPES: {},
  useNotifications: () => ({ emitNotification: jest.fn(), pushLocalToast: jest.fn() }),
}));
jest.mock("../../../lib/queryInvalidation", () => ({ upsertSessionInQueryCaches: jest.fn() }));
jest.mock("../../../lib/booking/bookingWalletGuard", () => ({
  confirmProceedToPaymentIfWalletShort: jest.fn(),
}));
jest.mock("../../../lib/network/requireOnlineForMoney", () => ({
  assertOnlineForMoney: jest.fn(),
  requireOnlineForMoney: jest.fn(() => true),
}));
jest.mock("../../../lib/http/getApiErrorMessage", () => ({ getApiErrorMessage: jest.fn() }));
jest.mock("../../../navigation/navigationRef", () => ({ navigateToWalletTopUp: jest.fn() }));
jest.mock("../scheduledBookingApi", () => ({}));
jest.mock("../../booking-core", () => {
  const clips = {
    selectedClipIds: [],
    toggleClip: jest.fn(),
    clipsQuery: {},
    flatClips: [],
    selectedClips: [],
    resetClips: jest.fn(),
  };
  const promo = { couponCode: "", resetPromo: jest.fn(), clearPromoResult: jest.fn() };
  const payment = {
    resetPayment: jest.fn(),
    chargingPrice: 0,
    setChargingPrice: jest.fn(),
    setPaymentIntentId: jest.fn(),
    setQuoteId: jest.fn(),
    setPricingQuote: jest.fn(),
  };
  return {
    useBookingClips: () => clips,
    useBookingPromo: () => promo,
    useBookingPayment: () => payment,
    addTraineeClipsToBookedSession: jest.fn(),
    parseInstantBookingMeta: jest.fn(),
  };
});
jest.mock("../../payments/useSessionPricingQuote", () => ({ useSessionPricingQuote: () => ({}) }));
jest.mock("../../ai/smartScheduleApi", () => ({ fetchSmartSchedule: jest.fn() }));
jest.mock("../../ai/aiConsent", () => ({ useAiConsent: () => false }));
jest.mock("../../../lib/user/resolveTraineeTimeZone", () => ({ resolveTraineeTimeZone: () => "UTC" }));
jest.mock("../../referral/api/referralApi", () => ({ postReferralPreviewCheckout: jest.fn() }));
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n(), {
  virtual: true,
});
jest.mock("../../wallet/hooks/useWalletBalance", () => ({ useWalletBalance: () => stable }));
jest.mock("../../wallet/security/walletPinPaymentFlow", () => ({}));
jest.mock("../../../lib/trainer/bookability", () => ({
  getTrainerBookability: () => ({ ok: false, message: "You already have a session then" }),
}));
jest.mock("../../../lib/pendingPaymentGuard", () => ({ clearPendingPayment: jest.fn() }));
jest.mock("../../../lib/legal/legalRecheckEvents", () => ({ emitLegalRecheck: jest.fn() }));
jest.mock("../../content/api/userLegalApi", () => ({ fetchLegalAcceptanceStatus: jest.fn() }));
jest.mock("../../packages/packagesApi", () => ({ usePackageCreditFor: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { useScheduledBookingWizard } from "../useScheduledBookingWizard";

const trainer = { _id: "t1", fullname: "Zed" };
const onDismiss = jest.fn();
let w!: ReturnType<typeof useScheduledBookingWizard>;
function Probe({ visible }: { visible: boolean }) {
  w = useScheduledBookingWizard({ visible, trainer, onDismiss });
  return null;
}

it("starts the next booking without the last one's error banner", () => {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(React.createElement(Probe, { visible: true }));
  });
  act(() => w.handleSubmit());
  expect(w.bannerMessage).toBe("You already have a session then");

  act(() => tree.update(React.createElement(Probe, { visible: false })));
  act(() => tree.update(React.createElement(Probe, { visible: true })));
  expect(w.bannerMessage).toBeNull();
  act(() => tree.unmount());
});

it("forgets the last booking's 'pick a time' message too", async () => {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(React.createElement(Probe, { visible: true }));
  });
  await act(async () => w.goNext());
  expect(w.selectionError).toBe("scheduledBooking.alerts.selectTimeBody");

  act(() => tree.update(React.createElement(Probe, { visible: false })));
  expect(w.selectionError).toBeNull();
  act(() => tree.unmount());
});
