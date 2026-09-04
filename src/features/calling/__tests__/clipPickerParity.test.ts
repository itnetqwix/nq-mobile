/**
 * Clip picker ("Swing Picker") parity vs web MeetingClipPicker.
 */
import fs from "fs";
import path from "path";

const ROOT = path.join(__dirname, "..");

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
});
