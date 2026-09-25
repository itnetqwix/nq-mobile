import {
  canInitiatorSkipWaiting,
  LEAVE_REASON_POST_CALL_DEFER_MS,
  runAfterLeaveReasonModalClose,
  shouldConfirmExtensionDismiss,
  shouldDeferPostCallOnLessonEnd,
  shouldShowInMeetingRejoinBlocked,
  shouldSuppressReadinessBanner,
  withLeaveApiTimeout,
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
    const waiting = {
      timerStatus: "waiting",
      postCallFlowStarted: false,
      awaitingPartnerEnd: false,
      hasEndedNotice: false,
      ratingsOpen: false,
      wrapUpOpen: false,
      handoffOpen: false,
    };

    it("stays visible while waiting for VIDEO_READY / countdown", () => {
      expect(shouldSuppressReadinessBanner(waiting)).toBe(false);
    });

    it("hides Loading/Syncing once the lesson timer is running or paused", () => {
      expect(
        shouldSuppressReadinessBanner({ ...waiting, timerStatus: "running" })
      ).toBe(true);
      expect(
        shouldSuppressReadinessBanner({ ...waiting, timerStatus: "paused" })
      ).toBe(true);
    });

    it("hides Video Syncing after end / post-call / waiting", () => {
      expect(shouldSuppressReadinessBanner({ ...waiting, timerStatus: "ended" })).toBe(
        true
      );
      expect(
        shouldSuppressReadinessBanner({ ...waiting, postCallFlowStarted: true })
      ).toBe(true);
      expect(
        shouldSuppressReadinessBanner({ ...waiting, awaitingPartnerEnd: true })
      ).toBe(true);
      expect(shouldSuppressReadinessBanner({ ...waiting, hasEndedNotice: true })).toBe(
        true
      );
      expect(shouldSuppressReadinessBanner({ ...waiting, ratingsOpen: true })).toBe(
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
    it("allows skip once wait timeout has fired", () => {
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

  describe("runAfterLeaveReasonModalClose", () => {
    it("defers work so ratings Modal does not race leave-reason teardown", () => {
      jest.useFakeTimers();
      const run = jest.fn();
      const cancel = runAfterLeaveReasonModalClose(run);
      expect(run).not.toHaveBeenCalled();
      jest.advanceTimersByTime(LEAVE_REASON_POST_CALL_DEFER_MS - 1);
      expect(run).not.toHaveBeenCalled();
      jest.advanceTimersByTime(1);
      expect(run).toHaveBeenCalledTimes(1);
      cancel();
      jest.useRealTimers();
    });

    it("cancel prevents the deferred run", () => {
      jest.useFakeTimers();
      const run = jest.fn();
      const cancel = runAfterLeaveReasonModalClose(run);
      cancel();
      jest.advanceTimersByTime(LEAVE_REASON_POST_CALL_DEFER_MS + 20);
      expect(run).not.toHaveBeenCalled();
      jest.useRealTimers();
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

  describe("withLeaveApiTimeout", () => {
    it("resolves when the request finishes in time", async () => {
      await expect(withLeaveApiTimeout(Promise.resolve("ok"), 1000)).resolves.toBe(
        "ok"
      );
    });

    it("rejects when the request hangs past the cap", async () => {
      jest.useFakeTimers();
      const p = withLeaveApiTimeout(
        new Promise<string>(() => {
          /* never resolves */
        }),
        100
      );
      const assertion = expect(p).rejects.toThrow(/timed out/i);
      jest.advanceTimersByTime(100);
      await assertion;
      jest.useRealTimers();
    });
  });
});
