/**
 * Pre-join lobby mic/camera choices must reach the native call engine.
 */
import fs from "fs";
import path from "path";

const ROOT = path.join(__dirname, "..");

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

describe("prejoin media state", () => {
  it("PrecallLobbyScreen maps lobby toggles to join nav params", () => {
    const lobby = read("screens/PrecallLobbyScreen.tsx");
    expect(lobby).toContain("startWithMicOff: !micOn");
    expect(lobby).toContain("startWithCameraOff: !cameraOn");
    expect(lobby).toContain("setDefaultMicOn");
    expect(lobby).toContain("setDefaultCameraOn");
  });

  it("PrecallLobby prewarms booking clip URLs to disk (Phase-1 buffer)", () => {
    const lobby = read("screens/PrecallLobbyScreen.tsx");
    expect(lobby).toContain("prewarmBookingClipUrls");
    expect(lobby).toContain("playableBookingClips");
  });

  it("Meeting route carries startWithMicOff and startWithCameraOff", () => {
    const types = fs.readFileSync(
      path.join(ROOT, "../../navigation/types.ts"),
      "utf8"
    );
    expect(types).toContain("startWithMicOff?: boolean");
    expect(types).toContain("startWithCameraOff?: boolean");
  });

  it("MeetingRouter persists lobby media flags on join", () => {
    const router = read("screens/MeetingRouter.tsx");
    expect(router).toContain("startWithMicOff");
    expect(router).toContain("startWithCameraOff");
  });

  it("NativeMeetingScreen hydrates skip-lobby prefs and passes flags to CallProvider", () => {
    const screen = read("screens/NativeMeetingScreen.tsx");
    expect(screen).toContain("defaultMicOn");
    expect(screen).toContain("defaultCameraOn");
    expect(screen).toContain("startWithMicOff");
    expect(screen).toContain("startWithCameraOff");
    expect(screen).toContain("ensureCallPermissionsAudioOnly");
  });

  it("CallContext and NativeCallEngine honor startWithMicOff / startWithCameraOff", () => {
    const ctx = read("CallContext.tsx");
    const engine = read("NativeCallEngine.ts");
    expect(ctx).toContain("startWithMicOff");
    expect(ctx).toContain("startWithCameraOff");
    expect(engine).toContain("this.startWithMicOff");
    expect(engine).toContain("this.startWithCameraOff");
    expect(engine).toMatch(/acquireLocalStream[\s\S]*startWithCameraOff[\s\S]*setCameraEnabled\(false\)/);
    expect(engine).toMatch(/acquireLocalStream[\s\S]*startWithMicOff[\s\S]*setMicEnabled\(false\)/);
  });

  it("callPreferences persist default mic/camera for rejoin", () => {
    const prefs = read("callPreferences.ts");
    expect(prefs).toContain("defaultMicOn");
    expect(prefs).toContain("defaultCameraOn");
    expect(prefs).toContain("DEFAULT_MIC_ON_KEY");
    expect(prefs).toContain("DEFAULT_CAMERA_ON_KEY");
  });
});
