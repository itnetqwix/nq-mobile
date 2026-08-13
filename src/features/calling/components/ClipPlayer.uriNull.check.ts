/**
 * Guard: ClipPlayer must not call String.includes on null uri.
 * Run: npx tsx src/features/calling/components/ClipPlayer.uriNull.check.ts
 */
import assert from "node:assert/strict";
import {
  clipUriScheme,
  normalizeClipMediaUri,
} from "../clipPlayerUri";

assert.equal(normalizeClipMediaUri(null), "");
assert.equal(normalizeClipMediaUri(undefined), "");
assert.equal(normalizeClipMediaUri(""), "");
assert.equal(normalizeClipMediaUri("  "), "");
assert.equal(normalizeClipMediaUri("https://cdn.example/clip.mp4"), "https://cdn.example/clip.mp4");
assert.equal(clipUriScheme(""), "none");
assert.equal(clipUriScheme("https://cdn.example/clip.mp4"), "https");
console.log("ClipPlayer.uriNull.check: ok");
