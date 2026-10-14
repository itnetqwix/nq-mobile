/**
 * Guard: trainer → trainee play/pause + scrub protocol.
 *  - a drag pauses once at its START (not on release), so tap-seeks / replay never change play state
 *  - heartbeats carry the real play state (paused beacon) so a lost PLAY/PAUSE heals
 *  - the scrub gesture keeps a stable onSeek and commits when a drag is cancelled
 */
import fs from "fs";
import path from "path";
import { buildLockedSeekSocketPayload } from "../clipSeekSync";

const read = (rel: string) => fs.readFileSync(path.join(__dirname, "..", rel), "utf8");

describe("play/pause + scrub sync protocol", () => {
  const clipSync = read("useClipSync.ts");
  const stage = read("meeting/useMeetingClipStage.tsx");
  const controls = read("components/ClipPlaybackControls.tsx");

  it("pauses at scrub start and never on a committed seek", () => {
    expect(clipSync).toContain("pauseAtScrubStart");
    expect(clipSync).toContain("scrubActiveRef");
    expect(clipSync).not.toContain("pauseAtScrubCommit");
    expect(stage).not.toContain("pause: commit");
  });

  it("keeps PLAY / heartbeat progress fresh from seeks", () => {
    expect(clipSync).toMatch(/if \(vid\) lastProgressByClipId\.current\[String\(vid\)\] = progressSeconds/);
  });

  it("heartbeat carries the real play state and idles as a paused beacon", () => {
    expect(clipSync).toContain("pausedBeaconIntervalMs");
    expect(clipSync).toMatch(/playing,\s*\n\s*heartbeat: true/);
  });

  it("scrub gesture uses a stable onSeek and releases the peer on cancel", () => {
    expect(controls).toContain("onSeekRef");
    expect(controls).toContain("scrubInFlightRef");
    expect(controls).toMatch(/onSeekRef\.current\(lastScrubSecRef\.current, true\)/);
  });

  it("locked commit payload no longer forces a play state", () => {
    const payload = buildLockedSeekSocketPayload({
      videoId: "a",
      progress: 1,
      lockProgresses: [1, 2],
      scrubbing: false,
      userInfo: {},
    });
    expect(payload).not.toHaveProperty("playing");
  });
});
