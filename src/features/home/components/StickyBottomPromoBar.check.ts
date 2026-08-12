/**
 * ponytail: assert sticky promo never calls hooks after an early return
 * (root cause of "Rendered more hooks than during the previous render" on home).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const src = fs.readFileSync(
  path.join(__dirname, "StickyBottomPromoBar.tsx"),
  "utf8"
);

const fnStart = src.indexOf("export function StickyBottomPromoBar");
const fnEnd = src.indexOf("\nfunction useStyles(", fnStart);
assert.ok(fnStart >= 0 && fnEnd > fnStart, "locate StickyBottomPromoBar body");
const body = src.slice(fnStart, fnEnd);

const early = body.indexOf("if (isLoading || !banner) return null;");
assert.ok(early > 0, "expected early return when no banner");

const hookAfter = body.slice(early).match(/\buse[A-Z]\w*\s*\(/);
assert.ok(!hookAfter, "must not call hooks after early return");

const hookBefore = body.slice(0, early).includes("useMarketplaceStickyHostInsets");
assert.ok(hookBefore, "useMarketplaceStickyHostInsets must run before early return");

console.log("StickyBottomPromoBar.check.ts: ok");
