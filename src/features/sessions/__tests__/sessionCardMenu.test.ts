/**
 * "Cancel booking" opens the session modal. Doing that in the same tap that closes the card's
 * menu sheet froze the app on iOS, so the action must wait for the sheet to be gone.
 */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

const openSession = jest.fn();

jest.mock("react-native", () => require("../../auth/__tests__/support/rn").reactNative());
jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock("@/i18n/useAppTranslation", () => require("../../auth/__tests__/support/rn").i18n(), {
  virtual: true,
});
jest.mock("../../../components/ui", () => {
  const { host } = require("../../auth/__tests__/support/rn");
  return Object.fromEntries(
    ["AppText", "Avatar", "Button", "Icon", "ListRow", "Pill", "Sheet"].map((n) => [n, host(n)])
  );
});
jest.mock("../../../lib/calendar/addToCalendar", () => ({ addSessionToCalendar: jest.fn() }));
jest.mock("../../../lib/motion/FadeInView", () => ({
  FadeInView: require("../../auth/__tests__/support/rn").host("FadeInView"),
}));
jest.mock("../../../lib/payments/paymentStatusLabels", () => ({ getSessionRefundChip: () => null }));
jest.mock("../../../lib/sessions/sessionDay", () => ({ dayRelation: () => "", sessionDayKey: () => "" }));
jest.mock("../../../lib/sessions/rebook", () => ({ sameTimeNextWeekIso: () => null }));
jest.mock("../../../lib/sessions/sessionUtils", () => ({
  canEnterLesson: () => false,
  canPromptEarlySessionEnd: () => false,
  formatSessionWhen: () => ({ dateLabel: "Mon", timeLabel: "10:00" }),
  getInstantAcceptDeadlineMs: () => null,
  getInstantJoinDeadlineMs: () => null,
  getJoinDisabledReason: () => "",
  getOtherParty: () => ({ _id: "t1", fullname: "Eli" }),
  getSessionEnd: () => null,
  getSessionOutcomeI18nKey: () => null,
  getSessionStart: () => null,
  isInstantLesson: () => false,
  isPendingBooking: () => true,
  isSessionTerminalForUI: () => false,
  normalizeSessionStatus: () => "booked",
  shouldShowRejoin: () => false,
  meetingParamsForSession: () => ({}),
}));
jest.mock("../../../navigation/navigationRef", () => ({ navigateToBookTrainer: jest.fn() }));
jest.mock("../../../theme", () => require("../../auth/__tests__/support/rn").theme());
jest.mock("../../instant-lesson/components/InstantLessonDeadlineChip", () => ({
  InstantLessonDeadlineChip: () => null,
}));
jest.mock("../../instant-lesson/components/InstantLessonSessionActions", () => ({
  InstantLessonSessionActions: () => null,
}));
jest.mock("../SessionBookingContext", () => ({ useSessionBooking: () => ({ openSession }) }));
jest.mock("../components/SessionEarlyEndActions", () => ({ SessionEarlyEndActions: () => null }));

import { SessionCard } from "../components/SessionListCards";

describe("session card menu", () => {
  it("opens the cancel flow only after the menu sheet has gone", () => {
    let tree!: ReactTestRenderer;
    const session = { _id: "s1" };
    act(() => {
      tree = create(
        React.createElement(SessionCard, { session, accountType: "Trainee", activeTab: "upcoming" })
      );
    });
    const all = (type: string) => tree.root.findAll((n) => (n.type as unknown) === type);
    const sheet = () => all("Sheet")[0];

    act(() => all("Pressable").find((p) => p.props.accessibilityLabel === "sessions.moreActions")!.props.onPress());
    act(() => all("ListRow")[0].props.onPress());

    expect(sheet().props.visible).toBe(false);
    expect(openSession).not.toHaveBeenCalled();

    act(() => sheet().props.onClosed());
    expect(openSession).toHaveBeenCalledWith(session, { intent: "cancel" });

    // A later close (backdrop) must not replay it.
    act(() => sheet().props.onClosed());
    expect(openSession).toHaveBeenCalledTimes(1);
  });
});
