/**
 * npx tsx src/features/dashboard/lib/sessionRecordingTake.selfcheck.ts
 */
import assert from "assert";
import {
  listViewerRecordingTakes,
  pickViewerRecordingTake,
  recordingCardKind,
  recordingFailureHint,
  recordingStatusLabel,
  recordingTakeLabel,
} from "./sessionRecordingTake";

const owned = pickViewerRecordingTake(
  [
    { owner_id: "peer", status: "ready", is_owner: false, take_index: 1 },
    { owner_id: "me", status: "failed", is_owner: true, take_index: 1 },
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

const multi = listViewerRecordingTakes(
  [
    { _id: "b", owner_id: "me", status: "ready", is_owner: true, take_index: 2 },
    { _id: "a", owner_id: "me", status: "ready", is_owner: true, take_index: 1 },
  ],
  "me"
);
assert.equal(multi[0]._id, "a");
assert.equal(recordingTakeLabel(multi[1]), "Take 2");
assert.equal(pickViewerRecordingTake(multi, "me")?._id, "b");
assert.equal(
  recordingStatusLabel({ status: "ready", has_audio: false }),
  "Video (no audio)"
);
assert.equal(
  recordingFailureHint({ status: "ready", has_audio: false }),
  "This take has no audio. Unmute next time to capture sound."
);

console.log("sessionRecordingTake.selfcheck: ok");
