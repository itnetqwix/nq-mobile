/**
 * Recording is background work. Starting, recording and saving must never change what the
 * trainer can do in a live lesson — no hidden controls, no heavy extra live view, no
 * "Saving recording" chip or pill over the lesson.
 */
import fs from "fs";
import path from "path";

const ROOT = path.join(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("recording never blocks the live lesson", () => {
  it("only the view-shot recorder puts the stage in capture mode", () => {
    const surface = read("meeting/MeetingSurface.tsx");
    const m = /capturing:\s*([\s\S]*?),\n\s*hideCaptureChrome/.exec(surface);
    expect(m).not.toBeNull();
    const expr = m![1];
    // Capture mode hides clip-stage controls and mounts a 1080x720 live view.
    expect(expr).toContain('captureMode === "view_shot"');
    expect(expr).not.toMatch(/recordingUiState\s*!==\s*"idle"/);
    expect(expr).not.toContain('"finalizing"');
    expect(expr).not.toContain('"starting"');
  });

  it("the recording bar has no saving chip", () => {
    const bar = read("components/RecordingBar.tsx");
    expect(bar).not.toMatch(/uiState === "finalizing"/);
    expect(bar).not.toContain("Preparing recording");
  });

  it("reserves a locker take at finalize, not while the lesson is live", () => {
    const hook = read("useInstantLessonRecording.ts");
    expect(hook).toMatch(/const finalizeAndUpload[\s\S]*reserveRecordingTake\(/);
    const finalize = hook.slice(hook.indexOf("const finalizeAndUpload"));
    expect(finalize.indexOf("stopNativeLessonRecord")).toBeLessThan(
      finalize.indexOf("await reserveTakeId()")
    );
  });

  it("the upload pill is hidden inside a live lesson", () => {
    const chrome = read("meeting/MeetingChrome.tsx");
    expect(chrome).toMatch(/<RecordingUploadPill[\s\S]*?suppress=\{lessonTimer\.status !== "ended"\}/);
    const pill = read("components/RecordingUploadPill.tsx");
    expect(pill).toMatch(/if \(suppress\) return null/);
  });
});
