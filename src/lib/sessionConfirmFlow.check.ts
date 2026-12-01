/**
 * ponytail: confirm/decline must invalidate cancelled + confirmed tabs immediately.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const inv = fs.readFileSync(
  path.join(__dirname, "queryInvalidation.ts"),
  "utf8"
);
assert.match(inv, /sessions\.list\(["']cancelled["']\)/);
assert.match(inv, /function invalidateSessionsNow/);
assert.match(inv, /flushScheduledInvalidationsForTests/);
assert.match(inv, /function removeSessionFromQueryCaches/);
assert.match(inv, /function cancelSessionListQueries/);

const modal = fs.readFileSync(
  path.join(__dirname, "../features/sessions/SessionActionModal.tsx"),
  "utf8"
);
assert.match(modal, /invalidateSessionsNow/);
assert.match(modal, /removeSessionFromQueryCaches/);
assert.match(modal, /cancelSessionListQueries/);
assert.match(modal, /prevStatus === "confirmed"/);

const instantCtx = fs.readFileSync(
  path.join(__dirname, "../features/instant-lesson/InstantLessonContext.tsx"),
  "utf8"
);
assert.match(instantCtx, /removeSessionFromQueryCaches/);
assert.match(instantCtx, /cancelSessionListQueries/);
assert.match(instantCtx, /declineInstantLessonRest/);

assert.match(inv, /isTerminalCancel/);
assert.match(inv, /BOOKING_STATUS_UPDATED/);

const friend = fs.readFileSync(
  path.join(__dirname, "../features/friends/screens/FriendDetailScreen.tsx"),
  "utf8"
);
assert.match(friend, /!canViewClips/);
assert.doesNotMatch(
  friend,
  /hasSessionGrant\s*\n\s*\?\s*t\("friends\.detail\.sessionGrantBanner"\)/
);

console.log("sessionConfirmFlow.check.ts: ok");
