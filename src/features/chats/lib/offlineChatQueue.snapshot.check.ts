/**
 * ponytail: useSyncExternalStore snapshots must be referentially stable
 */
import assert from "node:assert/strict";

const EMPTY: { clientId: string }[] = [];
let failedSends = [{ clientId: "a", conversationId: "c1" }];
let version = 0;
const cache = new Map<string, { version: number; snapshot: typeof failedSends }>();

function bump() {
  version += 1;
  cache.clear();
}

function snapshotFor(conversationId?: string) {
  if (!conversationId) return EMPTY;
  const key = conversationId;
  const hit = cache.get(key);
  if (hit && hit.version === version) return hit.snapshot;
  const next = failedSends.filter((f) => f.conversationId === conversationId);
  cache.set(key, { version, snapshot: next });
  return next;
}

const first = snapshotFor("c1");
const second = snapshotFor("c1");
assert.equal(first, second, "same reference when store unchanged");

failedSends = failedSends.concat({ clientId: "b", conversationId: "c1" });
bump();
const third = snapshotFor("c1");
assert.notEqual(first, third, "new reference after mutation");
assert.equal(third.length, 2);

console.log("offlineChatQueue.snapshot.check.ts: ok");
