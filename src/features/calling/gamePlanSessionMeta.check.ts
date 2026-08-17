/**
 * ponytail: PDF footer Created stamp uses ordinal dates in the generation TZ.
 * Run: npx tsx src/features/calling/gamePlanSessionMeta.check.ts
 */
import assert from "node:assert/strict";
import {
  formatGamePlanFooterRows,
  formatGamePlanMasthead,
} from "./gamePlanSessionMeta";

const rows = formatGamePlanFooterRows({
  startTime: new Date("2026-08-14T12:00:00Z"),
  timeZone: "UTC",
  generatedAt: new Date("2026-08-14T16:32:00Z"),
  generatedTimeZone: "America/New_York",
});
const created = rows.find((r) => r.label === "Created")?.value ?? "";
assert.match(created, /August 14th, 2026/);
assert.match(created, /America\/New_York/);
const date = rows.find((r) => r.label === "Date")?.value ?? "";
assert.equal(date, "August 14th, 2026");

const mast = formatGamePlanMasthead({
  traineeName: "Alex Chen",
  startTime: new Date("2026-08-14T12:00:00Z"),
  timeZone: "UTC",
});
assert.equal(mast.date, "August 14th, 2026");

console.log("gamePlanSessionMeta.check.ts: ok");
