/**
 * ponytail: OnlinePulseBorder must stay border-only (no green fill),
 * so listing tiles don't wash green. Ceiling: shared chrome component.
 */
import assert from "assert";
import fs from "fs";
import path from "path";

const src = fs.readFileSync(
  path.join(__dirname, "OnlinePulseBorder.tsx"),
  "utf8"
);

assert.ok(!/backgroundColor:\s*pulse/.test(src), "must not animate green fill");
assert.ok(!/outputRange:.*successSubtle/.test(src), "must not pulse successSubtle fill");
assert.ok(/borderWidth:\s*3/.test(src), "online border should be thicker (3)");
assert.ok(/backgroundColor:\s*["']transparent["']/.test(src), "outer fill transparent");

console.log("OnlinePulseBorder check ok");
