/**
 * Receive path must truncate like trainer buffer (jetsam on long draw sessions).
 */
import { readFileSync } from "fs";
import { join } from "path";

const src = readFileSync(join(__dirname, "../useDrawingSync.ts"), "utf8");

describe("useDrawingSync remote stroke cap", () => {
  it("caps received strokes at MAX_REPLAY_STROKES", () => {
    expect(src).toMatch(/MAX_REPLAY_STROKES = 400/);
    expect(src).toMatch(/next\.length > MAX_REPLAY_STROKES/);
    expect(src).toMatch(/next\.slice\(-MAX_REPLAY_STROKES\)/);
  });
});
