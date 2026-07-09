/**
 * Live lesson QA matrix (manual + smoke references).
 */
import { LIVE_LESSON_QA_MATRIX } from "../liveLessonQaMatrix";

describe("live lesson QA matrix", () => {
  it("documents 26 E2E scenarios", () => {
    expect(LIVE_LESSON_QA_MATRIX).toHaveLength(26);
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

  it("dual-clip annotation does not auto setClipFocus on toolbar open", () => {
    const src = read("screens/NativeMeetingScreen.tsx");
    expect(src).not.toMatch(
      /annotationToolbarOpen[\s\S]{0,400}clipSync\.setClipFocus\(annotationSourcePane\)/
    );
    expect(src).toContain("unlockedAnnotPane");
    expect(src).toContain('dualClip && annotationToolbarOpen');
  });

  it("useClipSync seek emits scrubbing flag for live trainer scrub", () => {
    const src = read("useClipSync.ts");
    expect(src).toContain("scrubbing: !isCommit");
    expect(src).toContain("lastScrubSeekEmit");
    expect(src).toContain("payload?.scrubbing === true");
  });

  it("ClipPlaybackControls exposes slim inline timeline tier", () => {
    const src = read("components/ClipPlaybackControls.tsx");
    expect(src).toContain('"slim"');
    expect(src).toContain("hideTimeLabels");
  });

  it("useSessionDeparture recovers missed prompt on AppState active", () => {
    const src = read("useSessionDeparture.ts");
    expect(src).toContain("AppState.addEventListener");
    expect(src).toContain("recoverPendingPrompt");
    expect(src).toContain("onRespondError");
  });

  it("screenshot capture hides drawing overlay and prefers clip frames", () => {
    const meeting = read("screens/NativeMeetingScreen.tsx");
    expect(meeting).toContain("annotationArmed && !screenshot.capturing");
    expect(meeting).toContain("screenshot.takeScreenshot(sources)");
    expect(meeting).toContain("captureLiveFrameForScreenshot");
    expect(meeting).toContain("LiveVideoCaptureHost");
    const burnIn = read("components/AnnotationBurnInHost.tsx");
    expect(burnIn).toContain("EXPORT_WIDTH = 1080");
    expect(burnIn).toContain('resizeMode={job.projection?.contentFit === "contain" ? "contain" : "cover"}');
    const shotHook = read("useMeetingScreenshot.ts");
    expect(shotHook).toContain("captureLiveFrame && isLiveVideoReady");
    expect(shotHook).toContain("await captureLiveFrame()");
  });

  it("locked dual-clip scrub is enabled for trainer with seekLocked sync", () => {
    const meeting = read("screens/NativeMeetingScreen.tsx");
    expect(meeting).toContain("handleLockedClipSeek");
    expect(meeting).toContain("onSeek={handleLockedClipSeek}");
    expect(meeting).toContain("seekEnabled={isTrainer}");
    expect(meeting).not.toContain("seekEnabled={false}");
    const sync = read("useClipSync.ts");
    expect(sync).toContain("seekLocked");
    expect(sync).toContain("lockProgresses: [p0, p1]");
    expect(sync).toContain("lockProgresses: lockFromPayload");
  });
});
