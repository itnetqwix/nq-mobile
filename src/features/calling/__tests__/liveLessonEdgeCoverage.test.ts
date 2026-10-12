/**
 * Structural smoke tests for live-lesson edge cases QA #4–16, #1–3, #8, #13–15, #19–23, payments.
 */
import fs from "fs";
import path from "path";

const ROOT = path.join(__dirname, "..");

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

function readDashboard(rel: string): string {
  return fs.readFileSync(path.join(ROOT, "..", "dashboard", rel), "utf8");
}

/** NativeMeetingScreen shell + in-call meeting/ modules after bifurcation. */
function meetingBundle(): string {
  return [
    read("screens/NativeMeetingScreen.tsx"),
    read("meeting/MeetingSurface.tsx"),
    read("meeting/MeetingEndOverlays.tsx"),
    read("meeting/MeetingSessionModals.tsx"),
    read("meeting/MeetingInlineBanners.tsx"),
    read("meeting/MeetingClipAnnotationStage.tsx"),
    read("meeting/useMeetingAnnotationController.ts"),
    read("meeting/useMeetingPostCallFlow.ts"),
    read("meeting/useMeetingClipStage.tsx"),
    read("meeting/useMeetingTimeWarnings.ts"),
    read("meeting/useMeetingPipControllers.ts"),
    read("meeting/MeetingChrome.tsx"),
    read("meeting/useMeetingScreenshotGlue.ts"),
  ].join("\n");
}

describe("live lesson edge coverage (QA #7–12)", () => {
  describe("departure symmetry (#4–6, #9, #16, #26)", () => {
    it("wires SessionDepartureModal for both roles with stay/end actions", () => {
      const meeting = meetingBundle();
      const modal = read("components/SessionDepartureModal.tsx");
      expect(meeting).toContain("SessionDepartureModal");
      expect(meeting).toContain("onStay={() =>");
      expect(meeting).toContain("onEndSession={() =>");
      expect(meeting).toContain("initiateSessionDeparture");
      expect(meeting).toContain("endSessionEarly");
      expect(modal).toContain("departureStayLabel");
      expect(modal).toContain("departureEndLabel");
      expect(meeting).not.toMatch(/onEndCall=\{isTrainer \? confirmExit/);
    });

    it("recovers missed departure prompt on AppState + interval poll", () => {
      const src = read("useSessionDeparture.ts");
      expect(src).toContain("AppState.addEventListener");
      expect(src).toContain("recoverPendingPrompt");
      expect(src).toContain("raiseSessionDepartureConcern");
      expect(src).toContain("showConcernButton");
    });

    it("shows trainee concern CTA after rejoin window", () => {
      const meeting = meetingBundle();
      expect(meeting).toContain("departure.showConcernButton");
      expect(meeting).toContain("departure.raiseConcern()");
      expect(meeting).toContain("Report concern to support");
    });
  });

  describe("rejoin blocked / call slot (#7–8, #14)", () => {
    it("MeetingRouter preflights join readiness before skip-lobby rejoin", () => {
      const router = read("screens/MeetingRouter.tsx");
      expect(router).toContain("fetchSessionJoinReadiness");
      expect(router).toContain("departure_rejoin_blocked");
      expect(router).toContain("SessionRejoinBlockedModal");
    });

    it("CallRejoinBanner checks join readiness before navigating", () => {
      const banner = read("components/CallRejoinBanner.tsx");
      expect(banner).toContain("fetchSessionJoinReadiness");
      expect(banner).toContain("departure_rejoin_blocked");
    });

    it("surfaces call-slot takeover modal", () => {
      const meeting = meetingBundle();
      expect(meeting).toContain("CallSlotTakenOverModal");
      expect(meeting).toContain("onSlotTakenOver");
    });

    it("dashboard shows both disconnect rejoin and departed-stay banners", () => {
      const home = readDashboard("screens/DashboardHomeScreen.tsx");
      const unified = read("components/LiveLessonDashboardBanners.tsx");
      expect(home).toContain("LiveLessonDashboardBanners");
      expect(unified).toContain("CallRejoinBanner");
      expect(unified).toContain("DepartedSessionDashboardBanners");
    });

    it("persists departed-stay session for off-meeting poll", () => {
      const store = read("departedStaySessionStore.ts");
      const meeting = meetingBundle();
      expect(store).toContain("stashDepartedStaySession");
      expect(meeting).toContain("stashDepartedStaySession");
      expect(meeting).toContain("setLastInterruptedSession(null)");
    });
  });

  describe("network / media (#1–3, #13–15, #19)", () => {
    it("pauses timer after sustained network outage (trainer client)", () => {
      const hook = read("hooks/useLessonNetworkOutagePause.ts");
      expect(hook).toContain("OUTAGE_PAUSE_MS = 45_000");
      expect(hook).toContain("network_outage");
      expect(hook).toContain("setTimeout(pause");
    });

    it("disables adaptive network + banner during leave teardown", () => {
      const surface = read("meeting/MeetingSurface.tsx");
      expect(surface).toMatch(
        /useAdaptiveLessonNetwork\(\{[\s\S]*?!leaveBusy[\s\S]*?!leaveReasonOpen/
      );
      expect(surface).toMatch(/suppressNetworkBanner=\{[\s\S]*leaveBusy/);
    });

    it("shows reconnect-failed overlay and recovery actions", () => {
      const meeting = meetingBundle();
      const overlay = read("components/ReconnectFailedOverlay.tsx");
      expect(meeting).toContain("ReconnectFailedOverlay");
      expect(meeting).toContain("handleReconnectFailedRejoin");
      expect(overlay).toContain("onRejoin");
    });

    it("suppresses duplicate peer-joined toast on ICE reconnect", () => {
      const ctx = fs.readFileSync(
        path.join(ROOT, "CallContext.tsx"),
        "utf8"
      );
      expect(ctx).toContain('info.reason === "reconnect"');
      expect(ctx).toContain("peersJoinNotifiedRef");
    });

    it("recovers connection on foreground", () => {
      const recovery = read("hooks/useCallForegroundRecovery.ts");
      expect(recovery).toContain("recoverConnection");
      expect(recovery).toContain("LESSON_STATE_REQUEST");
    });
  });

  describe("clips / screenshots (#20–23)", () => {
    it("supports dual-clip annotation pane switching without auto-focus", () => {
      const meeting = meetingBundle();
      expect(meeting).toContain("unlockedAnnotPane");
      expect(meeting).toContain("annotationToolbarOpen");
      expect(meeting).not.toMatch(
        /annotationToolbarOpen[\s\S]{0,400}clipSync\.setClipFocus\(annotationSourcePane\)/
      );
    });

    it("trainer locked scrub syncs trainee progress", () => {
      const sync = read("useClipSync.ts");
      const seek = read("clipSeekSync.ts");
      expect(sync).toContain("seekLocked");
      expect(seek).toContain("shouldEmitTrainerScrub");
      expect(seek).toContain("TRAINER_SCRUB_EMIT_MS");
    });

    it("screenshot path uses live capture + annotation burn-in", () => {
      const meeting = meetingBundle();
      const shot = read("useMeetingScreenshot.ts");
      const burnIn = read("components/AnnotationBurnInHost.tsx");
      expect(meeting).toContain("LiveVideoCaptureHost");
      expect(meeting).toContain("captureLiveFrameForScreenshot");
      expect(shot).toContain("captureLiveFrame");
      expect(burnIn).toContain("EXPORT_WIDTH = SCREENSHOT_CAPTURE_MAX_WIDTH");
    });
  });

  describe("extension payments (#11–12)", () => {
    it("supports wallet, card, and mixed confirm paths", () => {
      const flow = read("useSessionExtensionFlow.ts");
      const api = read("sessionExtensionApi.ts");
      expect(flow).toContain('method: "card" | "wallet" | "mixed"');
      expect(flow).toContain("pendingFromSync");
      expect(api).toContain("ext-confirm-mixed");
      expect(api).toContain("wallet_amount");
    });

    it("distinguishes recoverable vs terminal payment failures", () => {
      const recover = read("extensionPaymentRecoverability.ts");
      expect(recover).toContain("shouldCancelExtensionOnPaymentFailure");
    });
  });

  describe("instant vs scheduled + post-call (#17, #18, #24)", () => {
    it("instant lessons use distinct timer chrome and join-readiness", () => {
      const meeting = meetingBundle();
      expect(meeting).toContain('variant={isInstant ? "instant" : "scheduled"}');
      expect(meeting).toContain("joinReadiness");
      expect(meeting).toContain("is_instant");
    });

    it("surfaces extension rejection and listens for timer resume", () => {
      const modal = read("components/SessionExtensionModal.tsx");
      const timer = read("useLessonTimer.ts");
      const ext = read("useSessionExtensionFlow.ts");
      expect(modal).toMatch(/declined|rejected/i);
      expect(timer).toContain("LESSON_TIME_RESUMED");
      expect(ext).toContain("REJECTED");
    });

    it("both roles reach post-call when partner accepts end", () => {
      const meeting = meetingBundle();
      expect(meeting).toContain("onPartnerAcceptedEnd");
      expect(meeting).toContain("setWrapUpOpen(true)");
      expect(meeting).toContain("setRatingsOpen(true)");
      expect(meeting).toContain("openPostCallFlow");
    });
  });

  describe("deferred epics (#12 — documented, not implemented)", () => {
    it("documents unsupported web-in-lesson and OS recording epics", () => {
      const phases = read("LESSON_UX_PHASES.md");
      expect(phases).toContain("Web client in same native lesson");
      expect(phases).toContain("OS-level screen recording");
      expect(phases).toContain("PiP multi-tile composite");
      expect(phases).toContain("MeetingClipToolbar");
    });

    it("does not ship MeetingClipToolbar in the meeting screen", () => {
      const meeting = meetingBundle();
      expect(meeting).not.toContain("MeetingClipToolbar");
    });
  });
});
