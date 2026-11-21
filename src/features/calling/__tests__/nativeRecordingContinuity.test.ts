import fs from "fs";
import path from "path";

const nativeRoot = path.join(
  __dirname,
  "../../../../modules/netqwix-meeting-native"
);

const read = (rel: string) =>
  fs.readFileSync(path.join(nativeRoot, rel), "utf8");

describe("native lesson recording audio continuity", () => {
  it("keeps long iOS takes when ReplayKit mic samples disappear", () => {
    const swift = read("ios/NativeLessonScreenRecorder.swift");
    expect(swift).toContain("maxMicGapSeconds");
    expect(swift).toContain("micHealthMinimumTakeSeconds");
    expect(swift).toContain(
      "if captureStartedAt == 0 { captureStartedAt = Date().timeIntervalSince1970 }"
    );
    expect(swift).toContain("mic gap on take, keeping file");
    expect(swift).not.toContain("incomplete take discarded");
  });

  it("waits for ReplayKit stop before starting and keeps video-only files", () => {
    const swift = read("ios/NativeLessonScreenRecorder.swift");
    expect(swift).toContain("done.wait(timeout: .now() + 3)");
    expect(swift).toContain("isAlreadyRecordingError");
    expect(swift).toContain("Keep video-only files");
    expect(swift).not.toContain("video-only take discarded");
  });

  it("measures Android WebRTC mic callback gaps independently of silence", () => {
    const tap = read(
      "android/src/main/java/expo/modules/netqwixmeeting/LessonAudioTap.kt"
    );
    const recorder = read(
      "android/src/main/java/expo/modules/netqwixmeeting/NativeLessonScreenRecorder.kt"
    );
    expect(tap).toContain("fun micHealth");
    expect(tap).toContain("callbackCount++");
    expect(recorder).toContain("startElapsedMs = SystemClock.elapsedRealtime()");
    expect(recorder).toContain("micHealth.worstGapMs >= 8_000L");
    expect(recorder).toContain("outputFile.delete()");
    expect(recorder).toContain("Keep video-only files");
    expect(recorder).toContain("maybeStartMuxer");
    expect(recorder).not.toContain("missing audio track");
  });

  it("restores the call mic while either participant is recording", () => {
    const hook = fs.readFileSync(
      path.join(__dirname, "../useInstantLessonRecording.ts"),
      "utf8"
    );
    expect(hook).toContain("if (!localRecordingLive && !peerRecordingLive) return");
    expect(hook).toContain("setInterval(() => ensureMicOn?.(), 2000)");
    expect(hook).toContain('socket.on("disconnect", onDisconnect)');
  });
});
