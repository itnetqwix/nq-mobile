/**
 * Run: npx tsx src/lib/trainer/trainerProfileViewer.selfcheck.ts
 */
import assert from "node:assert/strict";
import { AccountType } from "../../constants/accountType";
import { trainerProfileViewerFlags } from "./trainerProfileViewer";

assert.equal(trainerProfileViewerFlags(AccountType.TRAINER).showBooking, false);
assert.equal(trainerProfileViewerFlags(AccountType.TRAINER).showFavorite, false);
assert.equal(trainerProfileViewerFlags(AccountType.TRAINEE).showBooking, true);
assert.equal(trainerProfileViewerFlags(AccountType.TRAINEE).showFavorite, true);
assert.equal(trainerProfileViewerFlags(null).showBooking, true);

console.log("trainerProfileViewer.selfcheck: ok");
