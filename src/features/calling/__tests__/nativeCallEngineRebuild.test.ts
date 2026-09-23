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
});
