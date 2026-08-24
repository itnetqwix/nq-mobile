/**
 * npx tsx src/features/calling/sessionExtensionWindows.selfcheck.ts
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  EXTEND_PROMPT_SECONDS,
  PAYMENT_WINDOW_SECONDS,
  secondsUntil,
} from "./sessionExtensionWindows";

assert.equal(EXTEND_PROMPT_SECONDS, 600);
assert.equal(PAYMENT_WINDOW_SECONDS, 60);
assert.equal(secondsUntil(new Date(Date.now() + 5000).toISOString(), Date.now()), 5);
assert.equal(secondsUntil(new Date(Date.now() - 1000).toISOString(), Date.now()), 0);

const chrome = fs.readFileSync(
  path.join(__dirname, "meeting/MeetingChrome.tsx"),
  "utf8"
);
assert.match(chrome, /EXTEND_PROMPT_SECONDS/);
assert.match(chrome, /remainingSeconds <= EXTEND_PROMPT_SECONDS/);

console.log("sessionExtensionWindows.selfcheck: ok");
