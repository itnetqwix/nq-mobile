/**
 * ponytail: assert calendar day resolves in a known zone
 */
import assert from "node:assert/strict";
import { DateTime, Settings } from "luxon";
import { resolveCalendarDay } from "./resolveCalendarDay";

Settings.defaultZone = "utc";
const expected = DateTime.fromISO("2026-09-08T12:00:00Z").day;

assert.equal(resolveCalendarDay("America/New_York"), expected);
assert.equal(resolveCalendarDay("Pacific/Auckland"), expected);

console.log("resolveCalendarDay.check.ts: ok");
