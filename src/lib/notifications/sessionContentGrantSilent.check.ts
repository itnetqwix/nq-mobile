/**
 * Silent session-content unlock: inbox only, no push/toast.
 * Run: npx tsx src/lib/notifications/sessionContentGrantSilent.check.ts
 */
import assert from "node:assert/strict";
import {
  resolveNotificationAudience,
  shouldDeliverNotification,
} from "./notificationAudience";

assert.equal(
  resolveNotificationAudience({ kind: "session_content_grant" }),
  "trainer"
);
assert.equal(
  shouldDeliverNotification("Trainee", {
    kind: "session_content_grant",
    grantRole: "expert",
  }),
  false
);
assert.equal(
  shouldDeliverNotification("Trainer", {
    kind: "session_content_grant",
    grantRole: "enthusiast",
    silent: "1",
  }),
  true
);
assert.equal(
  shouldDeliverNotification("Trainee", null, "Expert content unlocked", "…"),
  false
);

function isSilentInbox(bookingInfo: Record<string, unknown>): boolean {
  return (
    String(bookingInfo.silent ?? "") === "1" ||
    String(bookingInfo.silent ?? "").toLowerCase() === "true" ||
    String(bookingInfo.kind ?? "").toLowerCase() === "session_content_grant"
  );
}
assert.equal(isSilentInbox({ kind: "session_content_grant" }), true);
assert.equal(isSilentInbox({ kind: "chat_message" }), false);

console.log("sessionContentGrantSilent.check: ok");
