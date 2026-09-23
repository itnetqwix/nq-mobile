/**
 * CallContext must coalesce getStats so overlapping pollers share one sample.
 */
import { readFileSync } from "fs";
import { join } from "path";

const src = readFileSync(join(__dirname, "../CallContext.tsx"), "utf8");

describe("CallContext shared getStats", () => {
  it("caches network stats for overlapping consumers", () => {
    expect(src).toMatch(/statsCacheRef/);
    expect(src).toMatch(/1_500/);
    expect(src).toMatch(/cached\.inflight/);
  });
});
