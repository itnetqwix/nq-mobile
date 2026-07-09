/**
 * Prints the live-lesson QA checklist for manual Android + iOS testing.
 * Run: npx tsx scripts/run-live-lesson-qa-matrix.ts
 */
import { LIVE_LESSON_QA_MATRIX } from "../src/features/calling/liveLessonQaMatrix";

console.log("NetQwix live lesson QA matrix — run on Android AND iOS\n");
console.log(`Total scenarios: ${LIVE_LESSON_QA_MATRIX.length}\n`);

for (const row of LIVE_LESSON_QA_MATRIX) {
  console.log(`[${String(row.id).padStart(2, "0")}] ${row.scenario}`);
  console.log(`     Expected: ${row.expected}\n`);
}

console.log("Tip: use two physical devices (trainer + trainee) on the same session.");
console.log("Automated smoke: npm test -- liveLessonQaMatrix");
