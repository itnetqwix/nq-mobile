/**
 * npx tsx src/features/dashboard/lib/sessionRecordingTake.selfcheck.ts
 */
import assert from "assert";
import {
  pickViewerRecordingTake,
  recordingCardKind,
  recordingStatusLabel,
} from "./sessionRecordingTake";

const owned = pickViewerRecordingTake(
  [
    { owner_id: "peer", status: "ready", is_owner: false },
    { owner_id: "me", status: "failed", is_owner: true },
  ],
  "me"
);
assert.equal(owned?.owner_id, "me");
assert.equal(recordingCardKind(owned), "none");
assert.equal(recordingStatusLabel(owned), "Failed");

assert.equal(
  pickViewerRecordingTake([{ owner_id: "x", status: "ready" }], "y")?.owner_id,
  "x"
);

console.log("sessionRecordingTake.selfcheck: ok");
