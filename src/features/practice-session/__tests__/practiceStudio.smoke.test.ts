import fs from "fs";
import path from "path";

const ROOT = path.join(__dirname, "..");

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

describe("practice session studio", () => {
  it("trainer studio reuses live-lesson chrome + media-anchored annotation", () => {
    const studio = read("PracticeStudio.tsx");
    expect(studio).toContain("AnnotationLayer");
    expect(studio).toContain("AnnotationToolbar");
    expect(studio).toContain("ActionButtons");
    expect(studio).toContain("TimeRemaining");
    expect(studio).toContain("useChatRoomChrome");
    expect(studio).toContain("MeetingTrainerOverflowMenu");
    expect(studio).toContain("PracticeClipStage");
    expect(studio).toContain("takeScreenshot");
    expect(studio).toContain("captureClipFrames");
    expect(studio).toContain("acceptNonBlankCapture");
    expect(studio).toContain("LiveVideoCaptureHost");
    expect(studio).toContain("composeAnnotationBurnInJpeg");
    expect(studio).toContain("PracticeGamePlanSheet");
    expect(studio).not.toContain('stage === "board"');
    expect(studio).toContain("onToggleClipLock");
    expect(studio).toContain("setGamePlanOpen");
    expect(studio).toContain("PracticeHistoryList");
    expect(studio).toContain("DURATIONS_MIN = [15, 30]");
    expect(studio).toContain("zoomGesturesEnabled={false}");
    expect(studio).toContain("sessionStartedAt");
    expect(studio).toContain("lockMode");
    expect(studio).not.toContain("clipPaneSwitcher");
  });

  it("PracticeSessionScreen opens studio for trainers", () => {
    const screen = read(
      path.join("..", "dashboard", "screens", "PracticeSessionScreen.tsx")
    );
    expect(screen).toContain("PracticeStudio");
    expect(screen).toContain("AccountType.TRAINER");
    expect(screen).not.toContain("availableNow");
    expect(screen).not.toContain("comingSoon");
  });

  it("landing explains live-lesson trainer controls and no practice zoom", () => {
    const guide = read("PracticeTrainerGuide.tsx");
    expect(guide).toContain("Live lesson controls");
    expect(guide).toContain("Annotate");
    expect(guide).toContain("Lock videos");
    expect(guide).toContain("Screenshot");
    expect(guide).toContain("No pinch-zoom in practice");
    expect(guide).toContain("Past practice");
  });

  it("clip stage uses unlocked/locked dual timelines", () => {
    const stage = read("PracticeClipStage.tsx");
    expect(stage).toContain("UnlockedDualClipStage");
    expect(stage).toContain("LockedDualClipStage");
    expect(stage).toContain("enabled={annotationArmed}");
  });

  it("practice PDF history stays out of lesson Game Plans", () => {
    const sheet = read("PracticeGamePlanSheet.tsx");
    const history = read("PracticeHistoryList.tsx");
    const storage = read("practiceHistoryStorage.ts");
    const studio = read("PracticeStudio.tsx");
    expect(sheet).toContain("buildGamePlanPdfHtml");
    expect(sheet).toContain("getNetQwixLogoDataUrl");
    expect(sheet).toContain("updateFrame");
    expect(sheet).toContain("Frame title");
    expect(sheet).toContain("sessionKindLabel");
    expect(sheet).toContain("purpose:");
    expect(history).toContain("Past practice");
    expect(history).toContain("LockerViewerModal");
    expect(history).toContain('mode="pdf"');
    expect(history).toContain("Open PDF plan");
    expect(storage).toContain("nq.practiceHistory.");
    expect(storage).toContain("PracticeHistoryShot");
    expect(storage).toContain("assertLocalFileIsPdf");
    expect(storage).not.toContain("saveSessionGamePlan");
    expect(studio).toContain("planSavedThisSession");
    expect(studio).toContain("already saved under Past practice");
  });

  it("practice timeline seeks video while scrubbing", () => {
    const studio = read("PracticeStudio.tsx");
    const stage = read("PracticeClipStage.tsx");
    const player = fs.readFileSync(
      path.join(ROOT, "..", "calling", "components", "ClipPlayer.tsx"),
      "utf8"
    );
    expect(studio).toContain("scrubbingByPane");
    expect(studio).toMatch(/setSeekTargetMs[\s\S]*sec \* 1000/);
    expect(studio).not.toMatch(/if \(!commit\) return;\s*setSeekTargetMs/);
    // Live parity: React progress updates on commit only; mid-scrub is bus + scrubSeconds.
    expect(studio).toMatch(/if \(commit\) \{\s*setProgress/);
    expect(stage).toContain("scrubbing:");
    expect(studio).toContain("publishClipScrub");
    expect(studio).toContain("practiceScrubVideoId");
    expect(stage).toContain("scrubVideoId");
    expect(stage).toContain("scrubbing={scrubbingByPane[0]}");
    expect(player).toContain('surfaceType={Platform.OS === "android" ? "textureView" : undefined}');
    expect(player).toContain("useDecodeOnlyFlag: true");
    expect(player).toContain("allowSkippingMediaCodecFlush: true");
    // Warm filmstrip mid-scrub: still frames via Skia (scrub-v7); cold strip chases Exo.
    expect(player).toContain("android-still-only");
    expect(player).not.toContain("requestAnimationFrame");
  });

  it("practice camera preview uses bare RTCView with zOrder above capture host", () => {
    const studio = read("PracticeStudio.tsx");
    expect(studio).toContain("RTCView");
    expect(studio).toContain("streamUrl");
    expect(studio).toContain('video: { facingMode: facing }');
    expect(studio).toContain("ensureCallPermissions");
    expect(studio).toContain("LiveVideoCaptureHost");
    expect(studio).toContain("zOrder={1}");
    expect(studio).toContain("zOrder={2}");
    // Capture host only while capturing — dual SurfaceView blacks Android preview.
    expect(studio).toMatch(
      /stage === "video" && capturing \? \(\s*<LiveVideoCaptureHost/
    );
    expect(studio).not.toContain("UserBox");
    expect(studio).toContain("resolveClipPlayback");
  });

  it("ending a live practice returns to practice landing, not dashboard", () => {
    const studio = read("PracticeStudio.tsx");
    const screen = read(
      path.join("..", "dashboard", "screens", "PracticeSessionScreen.tsx")
    );
    expect(studio).toContain("setStarted(false)");
    expect(studio).toMatch(/const endSession = useCallback\(\(\) => \{[\s\S]*setStarted\(false\)/);
    expect(studio).not.toMatch(/const endSession = useCallback\(\(\) => \{[\s\S]*onExit\(\)/);
    expect(studio).toContain("onPress={onExit}");
    expect(screen).toContain("navigation.goBack()");
  });
});
