/**
 * Static guard: rebuild path must detach handlers + generation-check async SDP.
 * (NativeCallEngine needs WebRTC natives — we assert source contracts.)
 */
import { readFileSync } from "fs";
import { join } from "path";

const src = readFileSync(
  join(__dirname, "../NativeCallEngine.ts"),
  "utf8"
);

describe("NativeCallEngine rebuild serialization", () => {
  it("detaches PC handlers before close", () => {
    expect(src).toMatch(/detachAndClosePc/);
    expect(src).toMatch(/ontrack = null/);
    expect(src).toMatch(/onicecandidate = null/);
  });

  it("bumps pcGeneration and skips overlapping rebuilds", () => {
    expect(src).toMatch(/pcGeneration \+= 1/);
    expect(src).toMatch(/rebuildInFlight/);
    expect(src).toMatch(/MIN_REBUILD_GAP_MS/);
  });

  it("ignores stale async offer/answer completions", () => {
    expect(src).toMatch(/this\.pcGeneration !== gen/);
    expect(src).toMatch(/this\.pc !== pc/);
  });

  it("prefers ICE restart before full reconnect", () => {
    expect(src).toMatch(/tryIceRestart/);
    expect(src).toMatch(/restartIce/);
  });

  it("ICE-restarts on disconnected and only rebuilds the PC on failed", () => {
    expect(src).toMatch(/iceDisconnectGraceRounds/);
    const body = src.slice(
      src.indexOf("private scheduleIceRecovery()"),
      src.indexOf("private buildPeerConnection()")
    );
    expect(body).toMatch(/if \(ice === "disconnected"\)/);
    expect(body).toMatch(/scheduleIceRecovery\(\);\s*return;/);
    expect(body.indexOf('reconnectPeer("ice_timeout")')).toBeGreaterThan(
      body.indexOf('if (ice === "disconnected")')
    );
  });

  it("caps rebuilds in a rolling window and tags the crash trigger", () => {
    expect(src).toMatch(/REBUILD_BUDGET = 3/);
    expect(src).toMatch(/admitRebuild\(trigger\)/);
    expect(src).toMatch(/recoveryTrigger: trigger/);
    expect(src).toMatch(/deferRebuild/);
  });

  it("only rotates peer identity when the PC is actually gone (avoids forcing the partner to rebuild on a transient socket reconnect)", () => {
    const body = src.slice(src.indexOf("rejoinSignal(): void"), src.indexOf("updateIceServers("));
    expect(body).toMatch(
      /!this\.pc \|\| pcState === "failed" \|\| pcState === "closed"\) \{\s*this\.rotatePeerIdentity\(\)/
    );
    // "connecting" / "disconnected" must NOT trigger a rotation — those self-heal via scheduleIceRecovery.
    expect(body).not.toMatch(/connectionState !== "connected"\) \{\s*this\.rotatePeerIdentity\(\)/);
  });

  it("skips getStats while a rebuild is in flight", () => {
    const body = src.slice(src.indexOf("async getRealtimeNetworkStats"));
    expect(body).toMatch(/this\.rebuildInFlight/);
    expect(body).toMatch(/intervalPacketLossPct/);
  });
});
