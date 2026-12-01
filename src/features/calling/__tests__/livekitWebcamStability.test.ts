/**
 * LiveKit phone cams: merge remote A/V into one MediaStream, publish the
 * getUserMedia tracks (never a second camera), and show recording as a PiP icon.
 */
import fs from "fs";
import path from "path";

const ROOT = path.join(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("livekit webcam stability + recording pip icon", () => {
  it("merges remote tracks instead of replacing the MediaStream", () => {
    const eng = read("LiveKitCallEngine.ts");
    expect(eng).toContain("upsertRemoteTrack");
    expect(eng).toContain("remoteTrackIds");
    expect(eng).toMatch(/trackUnsubscribed/);
    expect(eng).not.toMatch(
      /trackSubscribed[\s\S]{0,200}const remote = new MediaStream\(\);\s*remote\.addTrack/
    );
  });

  it("publishes getUserMedia tracks instead of opening a second camera", () => {
    const eng = read("LiveKitCallEngine.ts");
    expect(eng).toContain("publishTrack");
    expect(eng).toContain("publishedLocalTracks");
    // Signal connect before capture; never open a second camera via setCameraEnabled(true).
    expect(eng).toMatch(
      /room\.connect[\s\S]+getUserMedia[\s\S]+publishTrack/
    );
    expect(eng).not.toMatch(
      /await room\.connect[\s\S]{0,400}setCameraEnabled\(!this\.cfg\.startWithCameraOff\)/
    );
  });

  it("retries signal connect and prefixes LiveKit in the error", () => {
    const eng = read("LiveKitCallEngine.ts");
    expect(eng).toContain("CONNECT_ATTEMPTS");
    expect(eng).toContain("websocketTimeout");
    expect(eng).toMatch(/LiveKit could not reach media server/);
  });

  it("keeps last remote stream across null churn in CallContext", () => {
    const ctx = read("CallContext.tsx");
    expect(ctx).toMatch(/onRemoteStream:[\s\S]*?if \(!stream\) return;/);
  });

  it("recording chrome has no REC timer text; PiP has the icon badge", () => {
    const bar = read("components/RecordingBar.tsx");
    const badge = read("components/RecordingPipBadge.tsx");
    const dual = read("components/DualLiveStage.tsx");
    expect(bar).not.toMatch(/REC \$\{/);
    expect(bar).not.toContain("REC paused");
    expect(badge).toContain("RecordingPipBadge");
    expect(dual).toContain("showRecordingBadge");
    expect(dual).toContain("RecordingPipBadge");
  });
});
