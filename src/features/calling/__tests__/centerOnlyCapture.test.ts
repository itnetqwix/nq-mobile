/**
 * Phil #2: recording / view_shot captures center stage only — PiPs stay outside
 * captureTargetRef; DualLiveStage omits self PiP while capturing.
 */
import { readFileSync } from "fs";
import { join } from "path";

const root = join(__dirname, "..");
const stage = readFileSync(
  join(root, "meeting/MeetingClipAnnotationStage.tsx"),
  "utf8"
);
const overlays = readFileSync(
  join(root, "meeting/MeetingCaptureVideoOverlays.tsx"),
  "utf8"
);
const dual = readFileSync(join(root, "components/DualLiveStage.tsx"), "utf8");
const surface = readFileSync(join(root, "meeting/MeetingSurface.tsx"), "utf8");

describe("center-only capture", () => {
  it("keeps captureVideoOverlays outside captureTargetRef", () => {
    const captureClose = stage.indexOf("{/* Phil #2: PiPs stay outside");
    const overlaysMount = stage.indexOf("{p.captureVideoOverlays ? (");
    expect(captureClose).toBeGreaterThan(-1);
    expect(overlaysMount).toBeGreaterThan(captureClose);
    expect(overlays).toMatch(/outside captureTargetRef/);
  });

  it("DualLiveStage can omit self PiP for capture", () => {
    expect(dual).toMatch(/omitPipForCapture/);
    expect(dual).toMatch(/!omitPipForCapture \? \(/);
    expect(stage).toMatch(/omitPipForCapture=\{!!p\.capturing/);
  });

  it("hides PiPs while native_screen is recording", () => {
    expect(surface).toMatch(/hidePipsForNativeScreen/);
    expect(surface).toMatch(/captureMode === "native_screen"/);
  });
});
