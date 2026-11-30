/**
 * Default live cameras = partner full + self PiP (not 50/50).
 * Focus / layout sync forces pip on peers.
 */
import { readFileSync } from "fs";
import { join } from "path";

const root = join(__dirname, "..");
const dual = readFileSync(join(root, "components/DualLiveStage.tsx"), "utf8");
const layout = readFileSync(join(root, "useMeetingLayout.ts"), "utf8");
const stage = readFileSync(
  join(root, "meeting/MeetingClipAnnotationStage.tsx"),
  "utf8"
);

describe("live webcam PiP default", () => {
  it("DualLiveStage defaults to partner-full + self PiP when not stacked", () => {
    expect(dual).toMatch(/stacked = false/);
    // Center-only capture also forces partner-full (omitPipForCapture).
    expect(dual).toMatch(/if \(!stacked \|\| omitPipForCapture\)/);
    expect(dual).toMatch(/DraggableVideoPip/);
    expect(dual).toMatch(/tileId="local"/);
  });

  it("MeetingClipAnnotationStage passes liveCameraStacked into DualLiveStage", () => {
    expect(stage).toMatch(/stacked=\{!!p\.liveCameraStacked\}/);
  });

  it("receiving focus forces pip (stacked false)", () => {
    expect(layout).toMatch(/if \(id != null\) setLiveCameraStacked\(false\)/);
    expect(layout).toMatch(
      /focusedStreamId != null && payload\.focusedStreamId !== ""[\s\S]*?setLiveCameraStacked\(false\)/
    );
  });

  it("clearing focus does not emit empty ON_VIDEO_SELECT swap", () => {
    expect(layout).toMatch(
      /if \(userId != null\) \{\s*socket\.emit\(CLIP_EVENTS\.ON_VIDEO_SELECT/
    );
  });
});
