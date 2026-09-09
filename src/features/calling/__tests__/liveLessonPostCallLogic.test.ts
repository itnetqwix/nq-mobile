import {
  canInitiatorSkipWaiting,
  shouldConfirmExtensionDismiss,
  shouldDeferPostCallOnLessonEnd,
  shouldShowInMeetingRejoinBlocked,
  shouldSuppressReadinessBanner,
} from "../liveLessonPostCallLogic";

describe("liveLessonPostCallLogic", () => {
  describe("shouldDeferPostCallOnLessonEnd", () => {
    it("blocks while departure prompt is open", () => {
      expect(
        shouldDeferPostCallOnLessonEnd({
          hasDeparturePrompt: true,
          waitingAfterDecline: false,
          timerStatus: "ended",
          awaitingPartnerEnd: false,
          postCallAlreadyStarted: false,
        })
      ).toBe(true);
    });

    it("defers post-call while partner stayed but timer not ended yet", () => {
      expect(
        shouldDeferPostCallOnLessonEnd({
          hasDeparturePrompt: false,
          waitingAfterDecline: true,
          timerStatus: "paused",
          awaitingPartnerEnd: false,
          postCallAlreadyStarted: false,
        })
      ).toBe(true);
    });

    it("allows post-call when partner stayed and booked window ended (QA #10)", () => {
      expect(
        shouldDeferPostCallOnLessonEnd({
          hasDeparturePrompt: false,
          waitingAfterDecline: true,
          timerStatus: "ended",
          awaitingPartnerEnd: false,
          postCallAlreadyStarted: false,
        })
      ).toBe(false);
    });

    it("waits for partner response when initiator ended call", () => {
      expect(
        shouldDeferPostCallOnLessonEnd({
          hasDeparturePrompt: false,
          waitingAfterDecline: false,
          timerStatus: "running",
          awaitingPartnerEnd: true,
          postCallAlreadyStarted: false,
        })
      ).toBe(true);
    });
  });

  describe("shouldSuppressReadinessBanner", () => {
    const idle = {
      timerStatus: "running",
      postCallFlowStarted: false,
      awaitingPartnerEnd: false,
      hasEndedNotice: false,
      ratingsOpen: false,
      wrapUpOpen: false,
      handoffOpen: false,
    };

    it("stays visible during an active lesson", () => {
      expect(shouldSuppressReadinessBanner(idle)).toBe(false);
    });

    it("hides Video Syncing after end / post-call / waiting", () => {
      expect(shouldSuppressReadinessBanner({ ...idle, timerStatus: "ended" })).toBe(
        true
      );
      expect(
        shouldSuppressReadinessBanner({ ...idle, postCallFlowStarted: true })
      ).toBe(true);
      expect(
        shouldSuppressReadinessBanner({ ...idle, awaitingPartnerEnd: true })
      ).toBe(true);
      expect(shouldSuppressReadinessBanner({ ...idle, hasEndedNotice: true })).toBe(
        true
      );
      expect(shouldSuppressReadinessBanner({ ...idle, ratingsOpen: true })).toBe(
        true
      );
    });
  });

  describe("shouldShowInMeetingRejoinBlocked", () => {
    it("only shows while still in an active meeting", () => {
      expect(
        shouldShowInMeetingRejoinBlocked({
          joinCode: "departure_rejoin_blocked",
          postCallFlowStarted: false,
          awaitingPartnerEnd: false,
          timerStatus: "running",
        })
      ).toBe(true);
      expect(
        shouldShowInMeetingRejoinBlocked({
          joinCode: "departure_rejoin_blocked",
          postCallFlowStarted: true,
          awaitingPartnerEnd: false,
          timerStatus: "running",
        })
      ).toBe(false);
      expect(
        shouldShowInMeetingRejoinBlocked({
          joinCode: "departure_rejoin_blocked",
          postCallFlowStarted: false,
          awaitingPartnerEnd: false,
          timerStatus: "ended",
        })
      ).toBe(false);
    });
  });

  describe("canInitiatorSkipWaiting (QA #25)", () => {
    it("blocks skip until the 12s wait timeout", () => {
      expect(
        canInitiatorSkipWaiting({
          awaitingPartnerTimedOut: false,
          partnerStayedAfterDeparture: false,
        })
      ).toBe(false);
      expect(
        canInitiatorSkipWaiting({
          awaitingPartnerTimedOut: true,
          partnerStayedAfterDeparture: false,
        })
      ).toBe(true);
    });

    it("never allows skip when partner chose Stay", () => {
      expect(
        canInitiatorSkipWaiting({
          awaitingPartnerTimedOut: true,
          partnerStayedAfterDeparture: true,
        })
      ).toBe(false);
    });
  });

  describe("shouldConfirmExtensionDismiss", () => {
    it("requires confirm during trainer wait, payment, and stripe sheet", () => {
      expect(shouldConfirmExtensionDismiss("awaiting_trainer")).toBe(true);
      expect(shouldConfirmExtensionDismiss("awaiting_payment")).toBe(true);
      expect(shouldConfirmExtensionDismiss("paying")).toBe(true);
      expect(shouldConfirmExtensionDismiss("idle")).toBe(false);
    });
  });
});
