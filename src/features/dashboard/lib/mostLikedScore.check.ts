/**
 * ponytail: most-liked needs both avg + volume — a single 5★ must not beat many solid reviews.
 */
import assert from "assert";
import {
  compareTrainersByMostLiked,
  getTrainerMostLikedScore,
  isTrainerMostLikedEligible,
  pickMostLikedTrainerIds,
} from "../../bookexpert/lib/trainerUtils";

const loneFive = { _id: "a", avgRating: 5, reviewCount: 1 };
const solidMany = { _id: "b", avgRating: 4.7, reviewCount: 40 };
const weakMany = { _id: "c", avgRating: 3.2, reviewCount: 200 };
const noReviews = { _id: "d", avgRating: 5, reviewCount: 0 };

assert.ok(getTrainerMostLikedScore(solidMany) > getTrainerMostLikedScore(loneFive));
assert.ok(getTrainerMostLikedScore(solidMany) > getTrainerMostLikedScore(weakMany));
assert.strictEqual(getTrainerMostLikedScore(noReviews), 0);
assert.ok(compareTrainersByMostLiked(loneFive, solidMany) > 0);

const top = pickMostLikedTrainerIds([loneFive, solidMany, weakMany, noReviews], 1);
assert.ok(top.has("b"));
assert.ok(!top.has("a"));

assert.ok(isTrainerMostLikedEligible(solidMany));
assert.ok(!isTrainerMostLikedEligible(loneFive));
assert.ok(!isTrainerMostLikedEligible(weakMany));
assert.strictEqual(pickMostLikedTrainerIds([loneFive, weakMany, noReviews], 3).size, 0);

console.log("mostLikedScore check ok");
