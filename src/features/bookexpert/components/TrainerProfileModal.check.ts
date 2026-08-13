/**
 * ponytail: assert TrainerProfileModal never calls hooks after isSelf/missing-data early return
 * (root cause of "Rendered more hooks than during the previous render" on home profile modal).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const src = fs.readFileSync(
  path.join(__dirname, "TrainerProfileModal.tsx"),
  "utf8"
);

const fnStart = src.indexOf("export function TrainerProfileModal");
assert.ok(fnStart >= 0, "locate TrainerProfileModal");
const body = src.slice(fnStart);

const early = body.indexOf("if (!data || isSelf) return null;");
assert.ok(early > 0, "expected early return for !data || isSelf");

const hookAfter = body.slice(early).match(/\buse(Memo|Effect|State|Callback|Ref|Query)\s*\(/);
assert.ok(!hookAfter, `must not call hooks after early return (found ${hookAfter?.[0]})`);

assert.ok(
  body.slice(0, early).includes("todayPreviewChips = useMemo"),
  "todayPreviewChips useMemo must run before early return"
);

console.log("TrainerProfileModal.check.ts: ok");
