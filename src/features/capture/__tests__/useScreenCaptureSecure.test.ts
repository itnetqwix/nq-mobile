/**
 * Static check (same approach as calling/__tests__/captureLockPolicy.test.ts):
 * native module mocking isn't wired into jest.setup.js, so we assert the hook's
 * source calls the right netqwix-meeting-native functions on mount/unmount
 * rather than rendering it.
 */
import { readFileSync } from "fs";
import { join } from "path";

const hookPath = join(__dirname, "../hooks/useScreenCaptureSecure.ts");
const hook = readFileSync(hookPath, "utf8");

describe("useScreenCaptureSecure", () => {
  it("imports the live-lesson capture-lock primitives from netqwix-meeting-native", () => {
    expect(hook).toMatch(/from "netqwix-meeting-native"/);
    expect(hook).toMatch(/setLessonCaptureSecureDesired/);
    expect(hook).toMatch(/subscribeScreenCaptureChanged/);
  });

  it("enables FLAG_SECURE/isCaptured watch on mount and disables on unmount, only when enabled", () => {
    const effectBody = hook.slice(
      hook.indexOf("useEffect(() => {"),
      hook.indexOf("[enabled]")
    );
    expect(effectBody).toMatch(/if \(!enabled\) return;/);
    expect(effectBody).toMatch(/setLessonCaptureSecureDesired\(true\)/);
    expect(effectBody).toMatch(/return \(\) => {[\s\S]*setLessonCaptureSecureDesired\(false\)/);
  });

  it("forwards the raw captured boolean to the caller's callback", () => {
    expect(hook).toMatch(
      /subscribeScreenCaptureChanged\(\(captured\) => {\s*onCaptureDetected\?\.\(captured\);/
    );
  });
});
