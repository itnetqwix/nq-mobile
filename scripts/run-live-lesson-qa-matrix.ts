/**
 * Prints the live-lesson QA checklist for manual Android + iOS testing.
 * Run: npx tsx scripts/run-live-lesson-qa-matrix.ts
 */
import { LIVE_LESSON_QA_MATRIX } from "../src/features/calling/liveLessonQaMatrix";
import {
  LIVE_LESSON_QA_STATUS,
  qaRowsPendingDevicePass,
  qaRowsWithCodeCoverage,
} from "../src/features/calling/liveLessonQaMatrixStatus";
import {
  DEVICE_GEO_PRIORITY_CELLS,
  DEVICE_GEO_SMOKES,
} from "../src/features/calling/liveLessonDeviceGeoMatrix";

const statusById = new Map(LIVE_LESSON_QA_STATUS.map((r) => [r.id, r]));

console.log("NetQwix live lesson QA matrix — last phase (Android + iOS)\n");
console.log(`Total scenarios: ${LIVE_LESSON_QA_MATRIX.length}`);
console.log(`Code-covered (automated smoke): ${qaRowsWithCodeCoverage().length}`);
console.log(`Still needs device pass: ${qaRowsPendingDevicePass().length}\n`);

console.log("─── REMAINING: two-device manual QA ───\n");
for (const row of qaRowsPendingDevicePass()) {
  const matrix = LIVE_LESSON_QA_MATRIX.find((m) => m.id === row.id);
  if (!matrix) continue;
  console.log(`[${String(row.id).padStart(2, "0")}] ${matrix.scenario}`);
  console.log(`     Expected: ${matrix.expected}`);
  console.log(`     Mobile: ${row.mobile}`);
  console.log(`     Backend: ${row.backend}\n`);
}

console.log("─── CODE-COVERED (verify on device if time permits) ───\n");
for (const row of qaRowsWithCodeCoverage()) {
  const matrix = LIVE_LESSON_QA_MATRIX.find((m) => m.id === row.id);
  if (!matrix) continue;
  console.log(`[${String(row.id).padStart(2, "0")}] ${matrix.scenario}`);
  console.log(`     Expected: ${matrix.expected}\n`);
}

console.log("─── FULL MATRIX ───\n");
for (const row of LIVE_LESSON_QA_MATRIX) {
  const status = statusById.get(row.id);
  const tag = status?.coverage === "device" ? "DEVICE" : "CODE";
  console.log(`[${String(row.id).padStart(2, "0")}] [${tag}] ${row.scenario}`);
  console.log(`     Expected: ${row.expected}\n`);
}

console.log("─── DEVICE × GEO (run these; do not automate) ───\n");
console.log("Smokes per cell (QA id from this matrix):");
for (const s of DEVICE_GEO_SMOKES) {
  console.log(`  [${String(s.qa).padStart(2, "0")}] ${s.title}`);
}
console.log("");
console.log("Priority cells first:");
for (const c of DEVICE_GEO_PRIORITY_CELLS) {
  console.log(
    `  [${c.id}] ${c.trainer} → ${c.trainee}  ${c.geo}  — ${c.why}`
  );
}
console.log("");
console.log("After each call: nq-admin → Live lessons → copy share pack.");
console.log("Confirm client, os, country, avgRttMs, relayPct, clip play_ok.\n");

console.log("Tip: use two physical devices (trainer + trainee) on the same session.");
console.log("Automated smoke: npm test -- liveLessonQaMatrix liveLessonQaMatrixCoverage liveLessonEdgeCoverage");
