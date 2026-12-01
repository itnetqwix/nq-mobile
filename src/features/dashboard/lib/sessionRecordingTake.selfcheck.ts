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

// Failed takes are filtered out of the visible list — owned ready wins over peer.
const owned = pickViewerRecordingTake(
  [
    { owner_id: "peer", status: "ready", is_owner: false, take_index: 1 },
    { owner_id: "me", status: "ready", is_owner: true, take_index: 1 },
  ],
  "me"
);
assert.equal(owned?.owner_id, "me");
assert.equal(recordingCardKind(owned), "video");
assert.equal(recordingStatusLabel(owned), "Video");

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
assert.equal(recordingTakeLabel(multi[1]), "Recording");
assert.equal(pickViewerRecordingTake(multi, "me")?._id, "b");

// Merged + same-id share alias must not emit duplicate keys for FlatList.
const mergedDup = listViewerRecordingTakes(
  [
    {
      _id: "m1",
      owner_id: "me",
      status: "ready",
      is_merged: true,
      is_share_alias: true,
      has_file: true,
      take_index: 1,
    },
    {
      _id: "m1",
      owner_id: "me",
      status: "ready",
      is_share_alias: true,
      has_file: true,
      take_index: 1,
    },
  ],
  "me"
);
assert.equal(mergedDup.length, 1);
assert.equal(mergedDup[0]._id, "m1");

assert.equal(
  recordingStatusLabel({ status: "ready", has_audio: false }),
  "Video (no audio)"
);
assert.equal(
  recordingFailureHint({ status: "ready", has_audio: false }),
  "This take has no audio. Unmute next time to capture sound."
);

console.log("sessionRecordingTake.selfcheck: ok");
