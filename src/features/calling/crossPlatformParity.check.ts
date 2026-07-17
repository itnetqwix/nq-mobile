/**
 * Cross-platform lock + text parity self-check (mobile).
 * Run: npx tsx src/features/calling/crossPlatformParity.check.ts
 */
import { buildLockModeFields, readLockMode } from "./clipEvents";
import {
  parseAnnotationPayload,
  serializeAnnotationStroke,
} from "./annotation/serialize";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

assert(readLockMode({ lockMode: true }) === true, "lockMode");
assert(readLockMode({ locked: false }) === false, "locked false");
const fields = buildLockModeFields(true);
assert(!!(fields.lockMode && fields.locked && fields.isLocked && fields.isLockMode), "aliases");

const stroke = serializeAnnotationStroke({
  kind: "text",
  text: "hi",
  points: [{ u: 0.1, v: 0.2 }],
  color: "#f17013",
  width: 4,
});
assert(stroke.includes('"kind":"text"'), "emit kind text");
const parsed = parseAnnotationPayload({ strikes: stroke });
assert(parsed !== null && parsed !== "clear" && parsed.kind === "text" && parsed.text === "hi", "round-trip");

const webLegacy = JSON.stringify({
  kind: "text",
  coordSpace: "layerUv",
  points: [{ u: 0.4, v: 0.5 }],
  text: "web",
  color: "#000",
  width: 2,
});
const fromWeb = parseAnnotationPayload({ strikes: webLegacy });
assert(fromWeb !== null && fromWeb !== "clear" && fromWeb.kind === "text" && fromWeb.text === "web", "web→mobile text");

console.log("mobile crossPlatformParity checks passed");
