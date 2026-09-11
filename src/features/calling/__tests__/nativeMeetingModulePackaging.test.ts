/**
 * Capture-lock / Record require the local Expo native module in the binary.
 * OTA JS updates alone cannot ship FLAG_SECURE / UIScreen.isCaptured / compose.
 */
import { readFileSync, existsSync } from "fs";
import { join } from "path";

const root = join(__dirname, "../../../..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const expoMod = join(
  root,
  "modules/netqwix-meeting-native/expo-module.config.json"
);
const iosMod = join(
  root,
  "modules/netqwix-meeting-native/ios/NetQwixMeetingModule.swift"
);
const androidMod = join(
  root,
  "modules/netqwix-meeting-native/android/src/main/java/expo/modules/netqwixmeeting/NetQwixMeetingModule.kt"
);
const jsBridge = readFileSync(
  join(root, "modules/netqwix-meeting-native/src/index.ts"),
  "utf8"
);

describe("netqwix-meeting-native packaging", () => {
  it("is a local dependency of nq-mobile", () => {
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    expect(String(deps["netqwix-meeting-native"] || "")).toMatch(
      /modules\/netqwix-meeting-native/
    );
  });

  it("ships iOS capture observer + Android FLAG_SECURE", () => {
    expect(existsSync(expoMod)).toBe(true);
    expect(existsSync(iosMod)).toBe(true);
    expect(existsSync(androidMod)).toBe(true);
    const ios = readFileSync(iosMod, "utf8");
    const android = readFileSync(androidMod, "utf8");
    expect(ios).toMatch(/capturedDidChangeNotification/);
    expect(ios).toMatch(/isCaptured/);
    expect(android).toMatch(/FLAG_SECURE/);
    expect(android).toMatch(/setLessonCaptureSecure/);
  });

  it("JS bridge defaults frameDurationMs to ~100ms not 12s", () => {
    expect(jsBridge).toMatch(/frameDurationMs\s*=\s*100\b/);
    expect(jsBridge).not.toMatch(/frameDurationMs\s*=\s*12_000/);
  });
});
