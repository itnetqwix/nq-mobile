/**
 * ponytail: assert-based check for expo-fetch body bridge — fails if stash/take
 * race or serialize drops JSON keys (ceilings: in-memory Map; upgrade = custom axios adapter).
 */
import assert from "assert";
import {
  serializeAxiosData,
  stashExpoFetchBody,
  takeExpoFetchBody,
} from "./expoFetchBodyBridge";

const json = serializeAxiosData({ showAsOnline: true });
assert.strictEqual(json, JSON.stringify({ showAsOnline: true }));

const id = stashExpoFetchBody(json as string);
assert.ok(id.length > 0);
assert.strictEqual(takeExpoFetchBody(id), json);
assert.strictEqual(takeExpoFetchBody(id), undefined);

const formLike = serializeAxiosData("already-string");
assert.strictEqual(formLike, "already-string");

console.log("expoFetchBodyBridge check ok");
