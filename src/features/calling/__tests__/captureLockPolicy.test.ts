/**
 * Capture-lock policy: dismiss warning keeps blackout; only clearCaptureLock lifts it.
 */
import { readFileSync } from "fs";
import { join } from "path";

const recPath = join(__dirname, "../useInstantLessonRecording.ts");
const nativePath = join(
  __dirname,
  "../../../../modules/netqwix-meeting-native/src/index.ts"
);
const rec = readFileSync(recPath, "utf8");
const native = readFileSync(nativePath, "utf8");

describe("live lesson capture lock", () => {
  it("dismisses warning without clearing freeze lock", () => {
    const dismissBody = rec.slice(
      rec.indexOf("const dismissScreenCaptureWarning"),
      rec.indexOf("const clearCaptureLock")
    );
    expect(dismissBody).not.toMatch(/setFreezeRemoteForCapture\(false\)/);
    expect(dismissBody).toMatch(/setScreenCaptureWarning\(false\)/);
  });

  it("clearCaptureLock lifts freeze and warning", () => {
    const clearBody = rec.slice(
      rec.indexOf("const clearCaptureLock"),
      rec.indexOf("const captureLockActive")
    );
    expect(clearBody).toMatch(/setFreezeRemoteForCapture\(false\)/);
    expect(clearBody).toMatch(/setScreenCaptureWarning\(false\)/);
  });

  it("exposes Android FLAG_SECURE hold APIs for in-app shot/record", () => {
    expect(native).toMatch(/setLessonCaptureSecureDesired/);
    expect(native).toMatch(/withLessonCaptureInsecure/);
    expect(native).toMatch(/acquireLessonCaptureInsecureHold/);
    expect(native).toMatch(/releaseLessonCaptureInsecureHold/);
  });
});
