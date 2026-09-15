/** ponytail: parse accept HTTP + map socket/REST error codes for trainers. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const api = fs.readFileSync(
  path.join(__dirname, "instantLessonRestApi.ts"),
  "utf8"
);
assert.match(api, /parseInstantAcceptHttpResponse/);
assert.match(api, /row\.data \?\? row\.result/);

const ctx = fs.readFileSync(
  path.join(__dirname, "InstantLessonContext.tsx"),
  "utf8"
);
assert.match(ctx, /recoverConfirmedInstantJoinMs/);
assert.match(ctx, /coachId = userId \|\| coachId/);
assert.doesNotMatch(ctx, /focusTrainerRequestFromSession\(session\)/);
// Stale React-closure prev wiped accept modal; must read Redux getState.
assert.match(ctx, /store\.getState\(\)\.instantLesson\.trainerIncoming/);
assert.match(ctx, /resolveIncomingExpiresAtMs/);

const messages = fs.readFileSync(
  path.join(__dirname, "instantAcceptMessages.ts"),
  "utf8"
);
assert.match(messages, /invalid_booking/);

console.log("instantAcceptFlow.check.ts: ok");
