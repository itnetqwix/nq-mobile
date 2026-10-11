/**
 * Capture-lock policy: dismiss warning keeps blackout; only clearCaptureLock lifts it.
 * Hard-detach RTCViews under freeze so iOS ReplayKit cannot sample Metal layers.
 * Intentional Plus+ Record must ignore OS isCaptured during capture + teardown settle.
 */
import { readFileSync } from "fs";
import { join } from "path";

const recPath = join(__dirname, "../useInstantLessonRecording.ts");
const nativePath = join(
  __dirname,
  "../../../../modules/netqwix-meeting-native/src/index.ts"
);
const nativeRecorderPath = join(
  __dirname,
  "../../../../modules/netqwix-meeting-native/ios/NativeLessonScreenRecorder.swift"
);
const nativeModulePath = join(
  __dirname,
  "../../../../modules/netqwix-meeting-native/ios/NetQwixMeetingModule.swift"
);
const dualPath = join(__dirname, "../components/DualLiveStage.tsx");
const hostPath = join(__dirname, "../components/LiveVideoCaptureHost.tsx");
const stagePath = join(__dirname, "../meeting/MeetingClipAnnotationStage.tsx");
const surfacePath = join(__dirname, "../meeting/MeetingSurface.tsx");

const rec = readFileSync(recPath, "utf8");
const native = readFileSync(nativePath, "utf8");
const nativeRecorder = readFileSync(nativeRecorderPath, "utf8");
const nativeModule = readFileSync(nativeModulePath, "utf8");
const dual = readFileSync(dualPath, "utf8");
const host = readFileSync(hostPath, "utf8");
const stage = readFileSync(stagePath, "utf8");
const surface = readFileSync(surfacePath, "utf8");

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

  it("ignores OS capture while intentional Record / settle / upload", () => {
    expect(rec).toMatch(/shouldIgnoreOsCapture/);
    expect(rec).toMatch(/intentionalSettleUntilRef/);
    expect(rec).toMatch(/joinConsentAcceptedRef/);
    const reportBody = rec.slice(
      rec.indexOf("const reportScreenCapture"),
      rec.indexOf("const dismissScreenCaptureWarning")
    );
    expect(reportBody).toMatch(/shouldIgnoreOsCapture\(\)/);
    expect(reportBody).not.toMatch(
      /if \(intentionalCaptureRef\.current \|\| startedRef\.current\) return/
    );
  });

  it("holds intentionalCapture until after native stop (not finalize entry)", () => {
    const finalizeBody = rec.slice(
      rec.indexOf("const finalizeAndUpload"),
      rec.indexOf("useEffect(() => {\n    if (!socket)")
    );
    expect(finalizeBody).toMatch(/clearIntentionalCapture/);
    expect(finalizeBody).toMatch(/stopNativeLessonRecord/);
    // Must not clear intentional at the very start before stopNative.
    const beforeNativeStop = finalizeBody.slice(
      0,
      finalizeBody.indexOf("stopNativeLessonRecord")
    );
    expect(beforeNativeStop).not.toMatch(
      /intentionalCaptureRef\.current = false/
    );
  });

  it("exposes Android FLAG_SECURE hold APIs for in-app shot/record", () => {
    expect(native).toMatch(/setLessonCaptureSecureDesired/);
    expect(native).toMatch(/withLessonCaptureInsecure/);
    expect(native).toMatch(/acquireLessonCaptureInsecureHold/);
    expect(native).toMatch(/releaseLessonCaptureInsecureHold/);
  });

  it("filters NetQwix-owned ReplayKit capture from external capture detection", () => {
    expect(nativeRecorder).toMatch(/ownedCapture/);
    expect(nativeRecorder).toMatch(/ownedCapture = true/);
    expect(nativeRecorder).toMatch(
      /defer \{[\s\S]*ownedCapture = false/
    );
    expect(nativeModule).toMatch(
      /return !NativeLessonScreenRecorder\.isOwnedCapture/
    );
    expect(nativeModule).toMatch(/self\.isExternallyCaptured\(\)/);
  });

  it("DualLiveStage ORs freeze into remote and local stream-off", () => {
    expect(dual).toMatch(/remoteOff = !!remoteStreamOff \|\| freezePeerVisuals/);
    expect(dual).toMatch(/localOff = !!localStreamOff \|\| freezePeerVisuals/);
    expect(dual).toMatch(/isStreamOff=\{remoteOff\}/);
    expect(dual).toMatch(/isStreamOff=\{localOff\}/);
  });

  it("LiveVideoCaptureHost mounts only while capturing (not always-on)", () => {
    expect(stage).toMatch(
      /p\.isTrainer &&\s*\n?\s*p\.capturing &&\s*\n?\s*\(!p\.hasClipStage \|\| p\.inLiveFocus\)/
    );
    expect(host).toMatch(/detachStream/);
    expect(host).toMatch(/detachStream\s*\?\s*null/);
    expect(stage).toMatch(/detachStream=\{!!p\.freezePeerVisuals\}/);
  });

  it("MeetingIosPipHost disables while freeze lock is active", () => {
    expect(surface).toMatch(/!instantRecording\.freezeRemoteForCapture/);
  });

  it("MeetingIosPipHost arms only via iosPipHostEnabled (inactive/background)", () => {
    expect(surface).toMatch(/iosPipHostEnabled/);
  });

  it("blacks out the whole lesson (not just video) while the capture lock is on", () => {
    expect(surface).toMatch(
      /instantRecording\.captureLockActive \? \([\s\S]{0,300}StyleSheet\.absoluteFill[\s\S]{0,200}backgroundColor: "#000"/
    );
  });

  it("suppresses unauthorized Alert while ignoreOsCaptureWarning", () => {
    expect(surface).toMatch(/ignoreOsCaptureWarning/);
  });
});
