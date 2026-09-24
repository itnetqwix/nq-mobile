/**
 * ponytail: optimistic rating patch must close locker eligibility.
 * Run: npx tsx src/lib/sessions/sessionRatingUtils.check.ts
 */
import assert from "node:assert/strict";
import {
  hasViewerRated,
  optimisticViewerRatingsPatch,
} from "./sessionRatingUtils";
import { shouldOfferSessionRating } from "./shouldOfferSessionRating";

const now = new Date("2026-08-19T17:00:00.000Z");
const base = {
  _id: "sess1",
  status: "completed",
  end_time: "2026-08-14T20:56:06.808Z",
};

const patched = { ...base, ...optimisticViewerRatingsPatch(base, true) };
assert.equal(hasViewerRated(patched, true), true);
assert.equal(
  shouldOfferSessionRating(patched, true, { now }),
  false,
  "trainer optimistic patch must not re-offer rating"
);

console.log("sessionRatingUtils.check ok");
