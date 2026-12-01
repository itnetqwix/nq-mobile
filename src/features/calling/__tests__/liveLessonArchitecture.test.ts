/**
 * Live lesson architecture — wiring + payment/extension edge-case smoke.
 */
import fs from "fs";
import path from "path";
import { LIVE_LESSON_QA_MATRIX } from "../liveLessonQaMatrix";
import { shouldCancelExtensionOnPaymentFailure } from "../extensionPaymentRecoverability";
import { phaseFromExtensionStatus, shouldRehydrateExtensionFromSync } from "../sessionExtensionFlowLogic";

const ROOT = path.join(__dirname, "..");

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

/** NativeMeetingScreen shell + in-call meeting/ modules after bifurcation. */
function meetingBundle(): string {
  return [
    read("screens/NativeMeetingScreen.tsx"),
    read("meeting/MeetingSurface.tsx"),
    read("meeting/MeetingSessionModals.tsx"),
    read("meeting/MeetingInlineBanners.tsx"),
    read("meeting/MeetingClipAnnotationStage.tsx"),
    read("meeting/useMeetingPostCallFlow.ts"),
    read("meeting/useMeetingClipStage.tsx"),
    read("meeting/useMeetingTimeWarnings.ts"),
    read("meeting/useMeetingPipControllers.ts"),
    read("meeting/MeetingChrome.tsx"),
    read("meeting/useMeetingScreenshotGlue.ts"),
  ].join("\n");
}

describe("live lesson architecture", () => {
  it("documents 28 QA scenarios covering payments, extensions, departure", () => {
    const ids = LIVE_LESSON_QA_MATRIX.map((r) => r.id);
    expect(ids).toEqual([...Array(28)].map((_, i) => i + 1));
    expect(LIVE_LESSON_QA_MATRIX.some((r) => r.scenario.includes("Extension"))).toBe(true);
    expect(LIVE_LESSON_QA_MATRIX.some((r) => r.scenario.includes("payment"))).toBe(true);
  });

  it("MeetingRouter runs join-readiness preflight for instant skip-lobby", () => {
    const src = read("screens/MeetingRouter.tsx");
    expect(src).toContain("fetchSessionJoinReadiness");
    expect(src).toContain("departure_rejoin_blocked");
    expect(src).toContain("SessionRejoinBlockedModal");
  });

  it("instant join navigation suppresses banner rehydrate during handoff", () => {
    const src = read("../instant-lesson/InstantLessonContext.tsx");
    expect(src).toContain("suppressRestoreWhileNavigating");
    expect(src).toContain("trainerNavSuppressLessonRef");
    expect(src).toContain("traineeNavSuppressLessonRef");
  });

  it("NativeMeetingScreen composes timer, extension, departure, and UX state", () => {
    const src = meetingBundle();
    expect(src).toContain("useLessonTimer");
    expect(src).toContain("useSessionExtensionFlow");
    expect(src).toContain("useSessionDeparture");
    expect(src).toContain("useLiveLessonUxState");
    expect(src).toContain("shouldDeferPostCallOnLessonEnd");
    expect(src).toContain("openPostCallFlow");
    expect(src).toContain("EXTEND_PROMPT_SECONDS");
  });

  it("lesson clips play muted so their audio cannot echo into the live mic", () => {
    const player = read("components/ClipPlayer.tsx");
    expect(player).toContain("muted = true");
    expect(player).toContain("p.muted = muted");
    // Lesson surfaces take the default; only solo practice opts back into sound.
    expect(meetingBundle()).not.toMatch(/muted[:=]\s*\{?false/);
    expect(read("../practice-session/PracticeClipStage.tsx")).toContain(
      "muted: false"
    );
  });

  it("Phase-1 clip buffer: prefer disk cache + gate scrub prewarm until local ready", () => {
    const player = read("components/ClipPlayer.tsx");
    expect(player).toContain("getCachedClipUri(remoteUri)");
    expect(player).toContain("scrubPrewarmEnabled");
    expect(player).toMatch(/if\s*\(\s*!scrubPrewarmEnabled\s*\|\|\s*initialLoading\s*\)/);
    const stage = read("meeting/useMeetingClipStage.tsx");
    expect(stage).toContain("scrubPrewarmEnabled: localReady || clipsInteractive");
    const surface = read("meeting/MeetingSurface.tsx");
    expect(surface).toContain("prewarmBookingClipUrls");
    const cache = read("clipScrubLocalCache.ts");
    expect(cache).toContain("MAX_CONCURRENT_DOWNLOADS");
    expect(cache).toContain("ensureClipCached");
  });

  it("pauses background CMS work while a live lesson owns the device", () => {
    const cmsHome = fs.readFileSync(
      path.join(__dirname, "../../content/hooks/useCmsHome.ts"),
      "utf8"
    );
    const cmsRefresh = fs.readFileSync(
      path.join(__dirname, "../../content/hooks/useCmsLiveRefresh.ts"),
      "utf8"
    );
    expect(cmsHome).toContain("!liveLessonActive");
    expect(cmsRefresh).toContain("!liveLessonActive");
  });

  it("presence hook reacts to every leave signal the server sends", () => {
    const presence = read("useSessionPresence.ts");
    // A status the hook ignores is the "frozen tile, no message" bug: the
    // partner sits watching a dead video with nothing explaining why.
    expect(presence).toContain('"reconnecting"');
    expect(presence).toContain("rejoinGraceEndsAt");
    // Trainee-leave copy has to branch: the clock is held while grace remains,
    // and genuinely keeps running once their grace budget is spent.
    expect(presence).toContain("while they rejoin");
    expect(presence).toContain("${graceSeconds}s");
    expect(presence).toContain("lesson timer is still running");
    // And the banner must correct itself once the grace expires.
    expect(presence).toContain("running again");
  });

  it("extension API uses idempotency on all mutating routes", () => {
    const src = read("sessionExtensionApi.ts");
    for (const route of [
      "sessionExtensionRequest",
      "sessionExtensionRespond",
      "sessionExtensionCancel",
      "sessionExtensionPaymentIntent",
      "sessionExtensionConfirm",
    ]) {
      expect(src).toContain(route);
    }
    expect(src).toContain("postWithIdempotencyRetry");
    expect(src).toContain("stableIdempotencyKey");
    expect(src).toContain("isIdempotencyConflict");
  });

  it("extension payment recoverability distinguishes terminal vs retryable errors", () => {
    expect(shouldCancelExtensionOnPaymentFailure("Quote expired")).toBe(true);
    expect(shouldCancelExtensionOnPaymentFailure("Your card was declined")).toBe(false);
    expect(shouldCancelExtensionOnPaymentFailure("already applied")).toBe(false);
  });

  it("extension state machine rehydrates after socket reconnect", () => {
    expect(
      shouldRehydrateExtensionFromSync({
        pendingRequestId: null,
        currentPhase: "idle",
        syncRequestId: "req-1",
      })
    ).toBe(true);
    expect(phaseFromExtensionStatus("accepted", { paying: true })).toBe("paying");
    expect(phaseFromExtensionStatus("rejected")).toBe("rejected");
  });

  it("trainer modal shows trainer net only; trainee charge uses locked cents", () => {
    const trainer = read("components/TrainerExtensionRequestModal.tsx");
    expect(trainer).toContain("You earn");
    expect(trainer).toContain("request?.trainerNetCents != null");
    expect(trainer).not.toContain("Number(request?.amount ?? 0)");
    const trainee = read("components/SessionExtensionModal.tsx");
    expect(trainee).toContain("request?.chargeTotalCents");
  });

  it("SessionExtensionModal confirms dismiss during paying phase", () => {
    const src = read("components/SessionExtensionModal.tsx");
    expect(src).toContain("extensionDismissPrompt");
    expect(src).toContain('cancelRequest("user_dismissed_modal")');
    expect(src).toContain("Timer paused");
    expect(src).toContain("payChipTextActive");
    expect(src).toContain("placeholderTextColor={meetingTheme.modalTextMuted}");
  });

  it("useSessionDeparture polls booked end while partner stayed", () => {
    const src = read("useSessionDeparture.ts");
    expect(src).toContain("bookedEndAt");
    expect(src).toContain("onAcceptedRef.current()");
  });

  it("useSessionExtensionFlow handles stripe cancel without server cancel", () => {
    const src = read("useSessionExtensionFlow.ts");
    expect(src).toContain('payErr.code === "Canceled"');
    expect(src).toContain("shouldCancelExtensionOnPaymentFailure");
    expect(src).toContain("pendingFromSync");
  });

  it("initiator skip-waiting is gated for QA #25", () => {
    const src = meetingBundle();
    expect(src).toContain("canInitiatorSkipWaiting");
    expect(src).toMatch(/disabled=\{!?(?:initiator)?[Cc]anSkipWaiting\}/);
    expect(src).toContain("stashPendingSessionRating(lessonId)");
  });

  it("dashboard wires departed-stay rejoin + post-call rating banners", () => {
    const home = fs.readFileSync(
      path.join(__dirname, "../../dashboard/screens/DashboardHomeScreen.tsx"),
      "utf8"
    );
    const unified = read("components/LiveLessonDashboardBanners.tsx");
    const banners = read("components/DepartedSessionDashboardBanners.tsx");
    expect(home).toContain("LiveLessonDashboardBanners");
    expect(unified).toContain("CallRejoinBanner");
    expect(unified).toContain("DepartedSessionDashboardBanners");
    expect(banners).toContain("SessionRejoinReminderBanner");
    expect(banners).toContain("stashPendingSessionRating");
  });

  it("lesson timer listens for LESSON_TIME_RESUMED after extension reject (QA #18)", () => {
    const src = read("useLessonTimer.ts");
    expect(src).toContain("LESSON_TIME_RESUMED");
    expect(src).toContain("RESUMED");
  });

  it("foreground recovery re-requests lesson state after app kill (QA #12)", () => {
    const src = read("hooks/useCallForegroundRecovery.ts");
    expect(src).toContain("LESSON_STATE_REQUEST");
    expect(src).toContain('next !== "active"');
  });

  it("trainer overflow opens screenshot gallery sheet", () => {
    const src = meetingBundle();
    expect(src).toContain('"screenshots"');
    expect(src).toContain("setScreenshotSheetOpen(true)");
  });

  it("MeetingChrome wires timer pause/resume and recording gate retry", () => {
    const chrome = read("meeting/MeetingChrome.tsx");
    expect(chrome).toContain("lessonTimer.requestPause");
    expect(chrome).toContain("lessonTimer.requestResume");
    expect(chrome).toContain("gateLoadError");
    expect(chrome).toContain("refreshGate");
    expect(chrome).toContain("clearGateLoadError");
    expect(chrome).not.toMatch(
      /onDismiss=\{\(\) => void instantRecording\.refreshGate/
    );
  });

  it("recording gate soft-fails mid-lesson polls and auto-starts on timer", () => {
    const rec = read("useInstantLessonRecording.ts");
    expect(rec).toContain("gateRef.current == null");
    expect(rec).toContain("clearGateLoadError");
    expect(rec).toContain("recordingDeclinedRef");
    expect(rec).toContain("autoStartArmedRef");
    expect(rec).toMatch(
      /lessonTimerStatus !== "running"[\s\S]*?canRecord[\s\S]*?autoStartFromJoinOptIn/
    );
  });

  it("recording soft-starts past missed first-frame probe and silences auto-retry alerts", () => {
    const rec = read("useInstantLessonRecording.ts");
    const capture = read("instantLessonRecordingCapture.ts");
    expect(rec).toContain("soft-start with sampler");
    expect(rec).toContain("FRAME_PROBE_ATTEMPTS");
    expect(rec).toContain("scheduleAutoRetry");
    expect(rec).toContain("manual?: boolean");
    expect(rec).not.toContain(
      "Couldn't start the lesson recording. The call is still on — try Record again."
    );
    expect(capture).toContain('reason: "permission" | "prepare"');
    expect(capture).toContain("audio prepare/record failed");
  });

  it("recording capture quality picker is plan-capped and disabled while live", () => {
    const rec = read("useInstantLessonRecording.ts");
    const bar = read("components/RecordingBar.tsx");
    expect(rec).toContain("captureQualityOptions");
    expect(rec).toContain("setCaptureQuality");
    expect(rec).toContain("allowedCaptureTiers");
    expect(rec).toMatch(
      /if \(startedRef\.current \|\| localRecordingLive\) return/
    );
    expect(bar).toContain("qualityOptions");
    expect(bar).toContain("onSelectQuality");
    expect(bar).toContain('uiState === "idle"');
    expect(rec).toContain("startNativeLessonRecord");
    expect(rec).toContain("native_screen");
  });

  it("isolates legacy native capture from LiveKit server egress", () => {
    const rec = read("useInstantLessonRecording.ts");
    const chrome = read("meeting/MeetingChrome.tsx");
    expect(rec).toContain("export const INSTANT_RECORDING_CAPTURE_ENABLED = true");
    expect(rec).toMatch(/if \(serverEgressRef\.current\)/);
    expect(rec).toMatch(
      /!serverEgress &&\s*!INSTANT_RECORDING_CAPTURE_ENABLED/
    );
    expect(rec).toMatch(
      /const showRecordingOptIn =\s*!serverEgress &&\s*INSTANT_RECORDING_CAPTURE_ENABLED/
    );
    expect(rec).toMatch(
      /if \(serverEgressRef\.current\) \{\s*[\s\S]*?emitRecording\(false, false\);\s*return;/
    );
    expect(chrome).toContain("canStop={!instantRecording.serverEgress}");
    // Native fail must not fall through to view-shot as a real take.
    expect(rec).toContain("not using view-shot as a real take");
    expect(rec).toMatch(
      /nativeStart === "failed"[\s\S]*?return false;/
    );
  });

  it("trainer expand emits LESSON_SET_FOCUSED_CLIP for egress focus", () => {
    const surface = read("meeting/MeetingSurface.tsx");
    expect(surface).toContain("lessonLive.setFocusedClip");
    expect(surface).toContain("clipSync.clipFocusIndex");
  });

  it("locked dual-clip onLockMode publishes scrubbing false both panes", () => {
    const sync = read("useClipSync.ts");
    expect(sync).toMatch(
      /onLockMode[\s\S]*?scrubbing:\s*false[\s\S]*?publishClipScrub/
    );
    expect(sync).toMatch(
      /!isTrainer && !both[\s\S]*?shouldApplyTraineeRemoteSeek/
    );
    expect(sync).toContain("pendingPlayAfterLockRef.current = null");
  });

  it("join path logs local stream timing in dev", () => {
    const engine = read("NativeCallEngine.ts");
    expect(engine).toContain("[NativeCallEngine] local stream ready");
  });

  it("leave / exit opens UI before recording finalize (web parity)", () => {
    const surface = read("meeting/MeetingSurface.tsx");
    expect(surface).toContain("runLeaveThenRecordingFinalize");
    expect(surface).toContain("exitMeetingWithRecording");
    expect(surface).toContain("handleReconnectFailedLeave");
    // Must not await finalize before opening leave / calling onExit.
    expect(surface).not.toMatch(
      /await awaitRecordingFinalize[\s\S]*?confirmExit\(\)/
    );
    expect(surface).toMatch(
      /runLeaveThenRecordingFinalize\(\{[\s\S]*?openLeaveOrExit:\s*confirmExit/
    );
    expect(surface).toMatch(
      /finalizeAndUpload\(\{\s*silent:\s*true\s*\}\)/
    );
  });

  it("recording replace-cancel does not continue upload", () => {
    const rec = read("useInstantLessonRecording.ts");
    expect(rec).not.toContain("Replace existing recording?");
    expect(rec).toContain("Multi-take");
    expect(rec).toMatch(/catch[\s\S]*return;/);
  });

  it("game plan publish honors game_plan_pdf_status pending", () => {
    const modal = read("components/SessionGamePlanModal.tsx");
    expect(modal).toContain("game_plan_pdf_status");
    expect(modal).toContain('pdfStatus === "pending"');
  });

  it("AppState backgrounds finalize active recording", () => {
    const rec = read("useInstantLessonRecording.ts");
    expect(rec).toContain("AppState.addEventListener");
  });

  it("adaptive network is disabled during leave / post-call teardown", () => {
    const surface = read("meeting/MeetingSurface.tsx");
    expect(surface).toMatch(
      /useAdaptiveLessonNetwork\(\{[\s\S]*?!leaveBusy[\s\S]*?!postCallFlowStarted[\s\S]*?!awaitingPartnerEnd[\s\S]*?!leaveReasonOpen/
    );
    expect(surface).toContain("suppressNetworkBanner");
    expect(surface).toMatch(
      /suppressNetworkBanner=\{[\s\S]*leaveBusy/
    );
  });

  it("soft-leave double failure forces endCall + post-call (no stuck mid-call)", () => {
    const flow = read("meeting/useMeetingPostCallFlow.ts");
    expect(flow).toContain("initiateSessionDeparture fallback also failed");
    expect(flow).toContain("Couldn't leave lesson");
    // After toast, must still tear down — reason sheet already closed.
    expect(flow).toMatch(
      /initiateSessionDeparture fallback also failed:[\s\S]*?Couldn't leave lesson[\s\S]*?endCallThenOpenPostCall\(\)/
    );
    expect(flow).toContain("withLeaveApiTimeout");
  });
});
