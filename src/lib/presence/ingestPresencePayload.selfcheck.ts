/**
 * ponytail: assert-based check for presence ingest.
 * Run: npx tsx src/lib/presence/ingestPresencePayload.selfcheck.ts
 */
import {
  applyPresenceToIds,
  idsFromPresencePayload,
  onlineListHasUserId,
  presenceChangedUserId,
} from "./ingestPresencePayload";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const snap = idsFromPresencePayload({
  user: { a: {}, b: {} },
  status: "online",
});
assert(snap.mode === "snapshot", "snapshot mode");
assert(
  snap.mode === "snapshot" && snap.ids.includes("a") && snap.ids.includes("b"),
  "snapshot ids"
);

const preferDelta = idsFromPresencePayload({
  user: { a: {}, b: {} },
  status: "online",
  userId: "a",
});
assert(
  preferDelta.mode === "delta" &&
    preferDelta.userId === "a" &&
    preferDelta.online,
  "userId prefers delta over snapshot"
);

const online = idsFromPresencePayload({ userId: "x", status: "online" });
assert(online.mode === "delta" && online.online && online.userId === "x", "delta online");

const offline = idsFromPresencePayload({ userId: "x", status: "offline" });
assert(offline.mode === "delta" && !offline.online, "delta offline");

let ids = applyPresenceToIds([], online);
assert(ids.includes("x"), "add online");
ids = applyPresenceToIds(ids, offline);
assert(!ids.includes("x"), "remove offline");

ids = applyPresenceToIds(["old"], snap);
assert(ids.includes("a") && ids.includes("b") && !ids.includes("old"), "replace snapshot");

assert(presenceChangedUserId({ userId: "z" }) === "z", "changed id");
assert(idsFromPresencePayload(null).mode === "noop", "null noop");
assert(onlineListHasUserId([{ _id: "t1" }], "t1"), "list has id");
assert(!onlineListHasUserId([{ _id: "t1" }], "t2"), "list miss");

console.log("ingestPresencePayload.selfcheck: ok");
