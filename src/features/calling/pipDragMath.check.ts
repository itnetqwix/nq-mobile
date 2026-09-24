/**
 * Self-check: PIP free-placement clamps and hide-edge detection.
 * Run: npx tsx src/features/calling/pipDragMath.check.ts
 */
import assert from "node:assert/strict";

import {
  clampPipPosition,
  detectHideEdge,
  dualUnlockedMidTimelineBand,
  dualUnlockedPipY,
  PIP_HEIGHT,
  PIP_WIDTH,
} from "./pipDragMath";

const bounds = { width: 400, height: 800 };
const safeTop = 40;
const reservedBottom = 100;

const mid = clampPipPosition(120, 300, bounds, safeTop, reservedBottom);
assert.equal(mid.x, 120);
assert.equal(mid.y, 300);

const offRight = clampPipPosition(999, 300, bounds, safeTop, reservedBottom);
assert.equal(offRight.x, bounds.width - PIP_WIDTH);
assert.equal(offRight.y, 300);

const offTop = clampPipPosition(10, 0, bounds, safeTop, reservedBottom);
assert.equal(offTop.y, safeTop);

const noHide = detectHideEdge(16, 200, bounds, safeTop, reservedBottom);
assert.equal(noHide, null);

const hideLeft = detectHideEdge(
  -PIP_WIDTH * 0.7,
  200,
  bounds,
  safeTop,
  reservedBottom
);
assert.equal(hideLeft, "left");

const hideRight = detectHideEdge(
  bounds.width - PIP_WIDTH * 0.3,
  200,
  bounds,
  safeTop,
  reservedBottom
);
assert.equal(hideRight, "right");

assert.equal(PIP_HEIGHT, Math.round(PIP_WIDTH * (124 / 88)));

const band = dualUnlockedMidTimelineBand(bounds, safeTop, reservedBottom);
assert.ok(band.top < band.bottom);
const onBand = clampPipPosition(
  16,
  band.top + 4,
  bounds,
  safeTop,
  reservedBottom,
  PIP_WIDTH,
  PIP_HEIGHT,
  [band]
);
assert.ok(
  onBand.y + PIP_HEIGHT <= band.top + 0.5 || onBand.y >= band.bottom - 0.5,
  "PIP must settle clear of mid timeline band"
);

const localY = dualUnlockedPipY("local", bounds, safeTop, reservedBottom);
const remoteY = dualUnlockedPipY("remote", bounds, safeTop, reservedBottom);
assert.ok(localY + PIP_HEIGHT <= band.top + 0.5);
assert.ok(remoteY >= band.bottom - 0.5);
assert.ok(localY < remoteY);

console.log("pipDragMath.check.ts: ok");
