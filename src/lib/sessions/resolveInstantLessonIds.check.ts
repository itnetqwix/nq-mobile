/**
 * ponytail: resolveInstantLessonIds must accept coach_id alias or accept UI throws
 * missing_session_ids while Alert already fired.
 */
import assert from "assert";
import { resolveInstantLessonIds } from "./sessionUtils";

const fromCoachAlias = resolveInstantLessonIds({
  _id: "lesson1",
  coach_id: "coachA",
  trainee_id: "traineeB",
});
assert.strictEqual(fromCoachAlias.lessonId, "lesson1");
assert.strictEqual(fromCoachAlias.coachId, "coachA");
assert.strictEqual(fromCoachAlias.traineeId, "traineeB");

const fromTrainerId = resolveInstantLessonIds({
  id: "lesson2",
  trainer_id: "coachC",
  traineeId: "traineeD",
});
assert.strictEqual(fromTrainerId.coachId, "coachC");
assert.strictEqual(fromTrainerId.traineeId, "traineeD");

const missing = resolveInstantLessonIds({ _id: "x" });
assert.strictEqual(missing.traineeId, "");

console.log("resolveInstantLessonIds check ok");
