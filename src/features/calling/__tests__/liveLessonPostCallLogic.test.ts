import {
  canInitiatorSkipWaiting,
  shouldConfirmExtensionDismiss,
  shouldDeferPostCallOnLessonEnd,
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
