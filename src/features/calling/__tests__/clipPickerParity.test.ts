/**
 * Clip picker ("Swing Picker") parity vs web MeetingClipPicker.
 *
 * Manual live-lesson QA (device):
 * - Instant/scheduled booking video step: 2-col grid, no X on unselected tiles
 * - Waiting modal attach clips: same grid
 * - Live: trainer clapperboard only → pick/replace on stage (FIFO at max 2); clear via picker row
 * - Dual lock/unlock are padlocks; Leave lesson text opens confirm
 */
import fs from "fs";
import path from "path";

const ROOT = path.join(__dirname, "..");
const UI_ROOT = path.join(__dirname, "../../../components/ui");

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

describe("clip picker parity", () => {
  it("ClipPickerModal exposes session, locker, trainee, shared, and library tabs", () => {
    const modal = read("components/ClipPickerModal.tsx");
    expect(modal).toContain('"session"');
    expect(modal).toContain('"locker"');
    expect(modal).toContain('"trainee"');
    expect(modal).toContain('"shared"');
    expect(modal).toContain('"library"');
    expect(modal).toContain("MAX_CLIPS = 2");
    expect(modal).toContain("postLibraryClipsNested");
    expect(modal).toContain("postSessionTraineeClipsNested");
    expect(modal).toContain("isPlayableVideoClip");
    expect(modal).toContain("isLikelyPdf");
    expect(modal).toContain("nextClipSelection");
    expect(modal).toContain("tabsScroll");
    expect(modal).toContain("clipCardMetrics");
  });

  it("per-tab load failure surfaces retry instead of one global spinner", () => {
    const modal = read("components/ClipPickerModal.tsx");
    expect(modal).toContain("tabErrors");
    expect(modal).toContain("loadLists({ showSpinner: true })");
    expect(modal).toContain('t("common.tryAgain")');
  });

  it("trainee mid-lesson clip path persists booking clips", () => {
    const src = read("traineeMidLessonClips.ts");
    expect(src).toContain("persistTraineeClipsOnBooking");
    expect(src).toContain("addTraineeClipsToBookedSession");
  });

  it("selected tiles show checkmark badge; unselected have no square-outline / default X", () => {
    const modal = read("components/ClipPickerModal.tsx");
    expect(modal).toContain('name="checkmark"');
    expect(modal).toContain("{selected ? (");
    expect(modal).not.toContain("square-outline");
    expect(modal).toContain("clearAndReturn");
  });

  it("ActionButtons: clapperboard when onOpenClipPicker provided; clear via picker", () => {
    const actions = read("components/ActionButtons.tsx");
    expect(actions).toContain("onOpenClipPicker");
    expect(actions).toContain('name="clapperboard"');
    expect(actions).toContain("active={!!inClipMode}");
    expect(actions).not.toContain("inClipMode && onExitClipMode");
    expect(actions).toContain("<LockGlyph");
    expect(actions).toContain("locked={!!clipLockActive}");
    expect(actions).toContain("endLabel");
    expect(actions).toContain("leaveLessonHangupLabel");
    expect(actions).not.toContain("phone-hangup");
    expect(actions).toContain('name={cameraStripCollapsed ? "eye-outline" : "eye-off-outline"}');
  });

  it("MeetingChrome gates clip picker to trainer only (web parity)", () => {
    const chrome = read("meeting/MeetingChrome.tsx");
    expect(chrome).toContain(
      "onOpenClipPicker={isTrainer ? () => setPickerOpen(true) : undefined}"
    );
  });

  it("leave reason Modal unmounts when closed; post-call deferred after close", () => {
    const modals = read("meeting/MeetingSessionModals.tsx");
    expect(modals).toContain("{leaveReasonOpen ? (");
    const flow = read("meeting/useMeetingPostCallFlow.ts");
    expect(flow).toContain("runAfterLeaveReasonModalClose");
    expect(flow).toContain("endCallThenOpenPostCall");
  });

  it("LockGlyph uses web lucide Lock / LockOpen paths", () => {
    const glyph = read("components/LockGlyph.tsx");
    expect(glyph).toContain("M7 11V7a5 5 0 0 1 10 0v4");
    expect(glyph).toContain("M7 11V7a5 5 0 0 1 9.9-1");
  });

  it("lock-open maps to LockOpenIcon padlock (not LockKey)", () => {
    const iconMap = fs.readFileSync(path.join(UI_ROOT, "iconMap.ts"), "utf8");
    expect(iconMap).toContain("LockOpenIcon");
    expect(iconMap).toMatch(/"lock-open-outline":\s*LockOpenIcon/);
    expect(iconMap).not.toMatch(/"lock-open-outline":\s*LockKeyIcon/);
  });
});
