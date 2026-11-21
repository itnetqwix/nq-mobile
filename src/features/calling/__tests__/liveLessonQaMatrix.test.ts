/**
 * Live lesson QA matrix (manual + smoke references).
 */
import { LIVE_LESSON_QA_MATRIX } from "../liveLessonQaMatrix";

describe("live lesson QA matrix", () => {
  it("documents 28 E2E scenarios", () => {
    expect(LIVE_LESSON_QA_MATRIX).toHaveLength(28);
    expect(LIVE_LESSON_QA_MATRIX[7].expected).toContain("SessionRejoinBlockedModal");
    expect(LIVE_LESSON_QA_MATRIX[18].expected).toContain("reconnect");
    expect(LIVE_LESSON_QA_MATRIX[19].expected).toContain("pane switcher");
    expect(LIVE_LESSON_QA_MATRIX[23].expected).toContain("post-call");
    expect(LIVE_LESSON_QA_MATRIX[22].scenario).toContain("live lesson");
  });
});

describe("KeyboardFormModal smoke", () => {
  it("CaptureQuickLabelModal uses keyboard-safe page sheet pattern", () => {
    // Structural smoke: component file exports modal with KeyboardFormModal import.
    const fs = require("fs");
    const path = require("path");
    const src = fs.readFileSync(
      path.join(__dirname, "../../capture/components/CaptureQuickLabelModal.tsx"),
      "utf8"
    );
    expect(src).toContain("KeyboardFormModal");
    expect(src).toContain('presentationStyle="pageSheet"');
    expect(src).not.toMatch(/KeyboardAvoidingView[\s\S]*transparent/);
  });
});

describe("live lesson structural smoke", () => {
  const fs = require("fs");
  const path = require("path");
  const read = (rel: string) =>
    fs.readFileSync(path.join(__dirname, "..", rel), "utf8");
  /** In-call surface after NativeMeetingScreen bifurcation. */
  const meetingSurface = () =>
    [
      read("meeting/MeetingSurface.tsx"),
      read("meeting/MeetingClipAnnotationStage.tsx"),
      read("meeting/useMeetingClipStage.tsx"),
      read("meeting/useMeetingAnnotationController.ts"),
      read("meeting/useMeetingClipSelection.ts"),
      read("meeting/useMeetingMediaReplay.ts"),
      read("meeting/MeetingEndOverlays.tsx"),
      read("meeting/MeetingSessionModals.tsx"),
      read("meeting/useMeetingPostCallFlow.ts"),
      read("meeting/MeetingChrome.tsx"),
      read("meeting/useMeetingScreenshotGlue.ts"),
    ].join("\n");

  it("dual-clip annotation does not auto setClipFocus on toolbar open", () => {
    const src = meetingSurface();
    expect(src).not.toMatch(
      /annotationToolbarOpen[\s\S]{0,400}clipSync\.setClipFocus\(annotationSourcePane\)/
    );
    expect(src).toContain("unlockedAnnotPane");
    // Clip 1 / Clip 2 toolbar pane switcher removed for now.
    expect(src).not.toContain("clipPaneSwitcher");
  });

  it("useClipSync seek emits scrubbing flag for live trainer scrub", () => {
    const src = read("useClipSync.ts");
    expect(src).toContain("scrubbing: !isCommit");
    expect(src).toContain("lastScrubSeekEmit");
    expect(src).toContain("payload?.scrubbing === true");
  });

  it("ClipPlayer mid-scrub uses Skia still-only once strip is warm", () => {
    const src = read("components/ClipPlayer.tsx");
    expect(src).toContain("scrubbingModeOptions");
    expect(src).toContain("scrubbingModeEnabled");
    expect(src).toContain("SCRUB_SEEK_TOLERANCE_SEC");
    // Mid-scrub: bus → applySeek; warm strip → android-still-only + Skia paint.
    expect(src).not.toContain("requestAnimationFrame");
    expect(src).toContain("android-still-only");
    expect(src).toContain("createScrubThumbnailPump");
    expect(src).toContain("ClipScrubSkiaOverlay");
    expect(src).toContain("onStripUpdate");
    expect(src).toContain("scrubSecSV");
    expect(src).toContain("Skia.Data.fromURI");
    expect(src).not.toContain("recyclingKey=");
    expect(src).not.toContain("thumb-paint");
    expect(src).toContain('surfaceType={Platform.OS === "android" ? "textureView" : undefined}');
    expect(src).toContain("key={`${remoteUri}-${retryKey}-${viewNonce}`}");
    expect(src).toContain("player.replaceAsync({ uri: mediaUri })");
    expect(src).toContain("if (getLiveLessonCrashContext().lessonId) return");
    expect(src).toContain("useDecodeOnlyFlag: true");
    expect(src).toContain("allowSkippingMediaCodecFlush: true");
    expect(src).toContain("shouldApplyScrubSeekSec");
    expect(src).toContain("shouldQueueAndroidScrubChase");
    expect(src).toContain("ANDROID_SCRUB_CHASE_MS");
    expect(src).toContain("androidChaseGenRef");
    expect(src).not.toContain("Number(player.currentTime)");
  });

  it("ClipPlaybackControls uses SharedValue thumb (no per-move setScrubSeconds)", () => {
    const src = read("components/ClipPlaybackControls.tsx");
    expect(src).toContain("pageX");
    expect(src).toContain("measureInWindow");
    expect(src).toContain("scrubSecSV");
    expect(src).toContain("useAnimatedStyle");
    expect(src).toContain("Gesture.Tap");
    expect(src).toContain("seek-tap");
    // Mid-drag must not storm React via setScrubSeconds.
    expect(src).not.toMatch(/onUpdate[\s\S]{0,400}setScrubSeconds/);
  });

  it("ClipPlaybackControls exposes slim inline timeline tier", () => {
    const src = read("components/ClipPlaybackControls.tsx");
    expect(src).toContain('"slim"');
    expect(src).toContain("hideTimeLabels");
    expect(src).toContain("playBtnSize: 28");
    expect(src).toContain("trackHeight: 3");
    expect(src).toContain("timelineCardWeb");
    expect(src).toContain("scrubWrap");
    expect(src).toContain("readOnly");
  });

  it("useSessionDeparture recovers missed prompt on AppState active", () => {
    const src = read("useSessionDeparture.ts");
    expect(src).toContain("AppState.addEventListener");
    expect(src).toContain("recoverPendingPrompt");
    expect(src).toContain("onRespondError");
  });

  it("screenshot capture hides drawing overlay and prefers clip frames", () => {
    const meeting = meetingSurface();
    expect(meeting).toMatch(/annotationArmed && ![\s\S]{0,40}screenshot\.capturing|screenshotCapturing/);
    expect(meeting).toContain("screenshot.takeScreenshot(sources)");
    expect(meeting).toContain("captureLiveFrameForScreenshot");
    expect(meeting).toContain("LiveVideoCaptureHost");
    // Dual-clip composite: gate RTC host off during clip stage (practice parity).
    expect(meeting).toContain("!p.hasClipStage || p.inLiveFocus");
    const burnIn = read("components/AnnotationBurnInHost.tsx");
    expect(burnIn).toContain("EXPORT_WIDTH = SCREENSHOT_CAPTURE_MAX_WIDTH");
    expect(burnIn).toContain('resizeMode={job.projection?.contentFit === "contain" ? "contain" : "cover"}');
    const shotHook = read("useMeetingScreenshot.ts");
    expect(shotHook).toContain("captureLiveFrame && isLiveVideoReady");
    expect(shotHook).toContain("await captureLiveFrame()");
    // Dual stack matches practice: plain captureRef, not RTC texture view-shot.
    expect(shotHook).toContain("captureCompositeFromFrames");
    expect(shotHook).toMatch(
      /captureCompositeFromFrames[\s\S]*?captureRef\(compositeHostRef/
    );
    // Dual-stack host width comes from SCREENSHOT_CAPTURE_MAX_WIDTH (1080).
    expect(shotHook).toContain("SCREENSHOT_CAPTURE_MAX_WIDTH");
  });

  it("screenshot capture prefers focused clip pane over stale dual layout", () => {
    const meeting = meetingSurface();
    expect(meeting).toContain("resolveScreenshotClipPanes");
    expect(meeting).toContain("screenshot.takeScreenshot(sources)");
    expect(meeting).toContain("composeAnnotationBurnInJpeg");
    const capture = read("screenshotLayout.ts");
    expect(capture).toContain("export function resolveScreenshotClipPanes");
  });

  it("locked dual-clip scrub is enabled for trainer with seekLocked sync", () => {
    const meeting = meetingSurface();
    expect(meeting).toContain("handleLockedClipSeek");
    expect(meeting).toMatch(/onLockedSeek[={:\s]+handleLockedClipSeek/);
    expect(meeting).toMatch(/seekEnabled=\{(?:isTrainer|p\.isTrainer)\}/);
    expect(meeting).not.toContain("seekEnabled={false}");
    const sync = read("useClipSync.ts");
    expect(sync).toContain("seekLocked");
    expect(sync).toContain("lockProgresses: [p0, p1]");
    expect(sync).toContain("lockProgresses: lockFromPayload");
  });

  it("leave lesson copy + trainer post-call game plan + shrunk handoff when rated", () => {
    const copy = read("lessonExitCopy.ts");
    expect(copy).toContain("leaveLessonHangupLabel");
    expect(copy).toContain("leaveLessonConfirmTitle");
    expect(copy).toContain("departureEndLabel");
    expect(copy).toContain("departureStayHint");
    expect(copy).toMatch(/timer pauses|keeps counting/);
    const meeting = meetingSurface();
    expect(meeting).toContain("wrapUpOpen");
    expect(meeting).toContain("ratingDoneThisSession");
    const modals = read("meeting/MeetingSessionModals.tsx");
    expect(modals).toContain("postCallFlow");
    expect(modals).toContain("SessionGamePlanModal");
    expect(modals).not.toContain("TrainerLessonWrapUpSheet");
    expect(modals).toContain("navigateToMyLocker");
    expect(modals).not.toContain("navigateToLockerClips");
    const gamePlan = read("components/SessionGamePlanModal.tsx");
    expect(gamePlan).toContain("postCallFlow");
    expect(gamePlan).toMatch(/Discard|discard/);
    const handoff = read("components/SessionHandoffScreen.tsx");
    expect(handoff).toContain("ratingAlreadyDone");
    const actions = read("components/ActionButtons.tsx");
    expect(actions).toContain("leaveLessonHangupLabel");
    const depart = read("components/SessionDepartureModal.tsx");
    expect(depart).toContain("departureEndLabel");
    expect(depart).toContain("departureStayLabel");
  });

  it("live lesson uses media-anchored AnnotationLayer (not DrawingOverlay UV stack)", () => {
    const meeting = meetingSurface();
    expect(meeting).toContain("AnnotationLayer");
    expect(meeting).toContain("useAnnotationSync");
    expect(meeting).not.toMatch(/import \{ DrawingOverlay/);
    expect(meeting).not.toContain("<DrawingOverlay");
    expect(meeting).not.toContain("resolveStrokeProjection");
    const coords = read("annotation/coords.ts");
    expect(coords).toContain("layerPointToUV");
    expect(coords).toContain("scalePointByCanvasSize");
    const clip = read("components/ClipPlayer.tsx");
    expect(clip).toContain("annotationOverlay");
    expect(clip).toContain("baseContainRect");
    expect(clip).toContain("StyleSheet.absoluteFill");
    const stage = read("meeting/useMeetingClipStage.tsx");
    expect(stage).toContain("contentFit=\"contain\"");
  });

  it("clip-mode camera tiles match live PIP size and restore from edge name tabs", () => {
    const tiles = read("meetingTileUtils.ts");
    expect(tiles).toContain("CLIP_MODE_PIP = { w: PIP_WIDTH, h: PIP_HEIGHT }");
    const strip = read("components/DualVideoStrip.tsx");
    expect(strip).not.toMatch(/if \(collapsed\) \{\s*return null/);
    expect(strip).toContain("onCollapsedChange(false)");
    expect(strip).toContain("onToggleHidden");
    const math = read("pipDragMath.ts");
    expect(math).toContain("HIDE_VISIBLE_RATIO = 0.35");
    const pip = read("components/DraggableVideoPip.tsx");
    expect(pip).toContain("eye-off-outline");
    expect(pip).toContain("eye-outline");
    expect(pip).toContain("Show ${tabLabel} camera");
    expect(pip).not.toContain("videocam-off-outline");
    const clipMini = read("components/ClipMiniPip.tsx");
    expect(clipMini).toContain("film-outline");
  });

  it("tracks recording start/finalize states but shows only 'Starting…' in the lesson", () => {
    const recording = read("useInstantLessonRecording.ts");
    const bar = read("components/RecordingBar.tsx");

    expect(recording).toContain('"starting"');
    expect(recording).toContain('"finalizing"');
    expect(recording).toContain('setRecordingUiState("starting")');
    expect(recording).toContain('setRecordingUiState("finalizing")');
    expect(bar).toContain("Starting…");
    // Saving is background work (product rule, 2026-11-01): no chip or pill over a live
    // lesson. Progress shows after the lesson (handoff screen / global upload pill).
    expect(bar).not.toContain("Preparing recording");
  });
});
