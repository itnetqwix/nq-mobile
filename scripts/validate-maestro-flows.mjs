#!/usr/bin/env node
/**
 * Lightweight Maestro flow validation for CI (no device / app required).
 * Ensures flow files exist and declare required env keys.
 * Also enforces the NET-38 critical-path map.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const flowsDir = path.join(root, "e2e", "maestro");
const requiredEnv = ["APP_ID", "TRAINEE_EMAIL", "TRAINEE_PASSWORD"];

/** Critical money/trust paths — must exist (see docs/MAESTRO_CRITICAL_PATHS.md). */
const CRITICAL_PATHS = [
  "flows/login-trainee.yaml",
  "flows/open-auth.yaml",
  "auth-signin.yaml",
  "auth-signin-invalid.yaml",
  "auth-forgot-password.yaml",
  "auth-magic-link.yaml",
  "auth-signup-trainee.yaml",
  "auth-signup-navigation.yaml",
  "scheduled-booking-wizard.yaml",
  "scheduled-book-call-gameplan.yaml",
  "instant-book-accept-join-end.yaml",
  "wallet-topup-book-cancel.yaml",
];

let failed = 0;

for (const rel of CRITICAL_PATHS) {
  const full = path.join(flowsDir, rel);
  if (!fs.existsSync(full)) {
    console.error(`[FAIL] critical path missing: e2e/maestro/${rel}`);
    failed += 1;
  } else {
    console.log(`[OK] critical path ${rel}`);
  }
}

const topLevel = fs
  .readdirSync(flowsDir)
  .filter((f) => f.endsWith(".yaml") || f.endsWith(".yml"));

if (topLevel.length === 0) {
  console.error("No Maestro flow files found in e2e/maestro/");
  process.exit(1);
}

function validateFile(filePath, label) {
  const text = fs.readFileSync(filePath, "utf8");
  if (!text.includes("appId:") && !text.includes("runFlow:")) {
    // Nested step files may only contain steps without appId (runFlow includes).
    if (!label.includes("flows/")) {
      console.error(`[FAIL] ${label}: missing appId`);
      failed += 1;
      return;
    }
  }
  if (!label.includes("flows/")) {
    for (const key of requiredEnv) {
      if (!text.includes(`${key}:`) && !text.includes(`\${${key}}`)) {
        console.error(`[FAIL] ${label}: missing env reference ${key}`);
        failed += 1;
      }
    }
  }
  if (!text.includes("---") && !label.includes("flows/")) {
    console.error(`[FAIL] ${label}: missing YAML document separator ---`);
    failed += 1;
    return;
  }
  console.log(`[OK] ${label}`);
}

for (const file of topLevel) {
  validateFile(path.join(flowsDir, file), file);
}

const flowsSub = path.join(flowsDir, "flows");
if (fs.existsSync(flowsSub)) {
  for (const file of fs.readdirSync(flowsSub).filter((f) => f.endsWith(".yaml"))) {
    validateFile(path.join(flowsSub, file), `flows/${file}`);
  }
}

const examplePath = path.join(flowsDir, ".env.example");
if (!fs.existsSync(examplePath)) {
  console.error("[FAIL] e2e/maestro/.env.example is missing");
  failed += 1;
} else {
  const example = fs.readFileSync(examplePath, "utf8");
  for (const key of requiredEnv) {
    if (!example.includes(key)) {
      console.error(`[FAIL] .env.example missing ${key}`);
      failed += 1;
    }
  }
}

if (failed > 0) {
  console.error(`\n${failed} validation error(s)\n`);
  process.exit(1);
}

console.log(`\nValidated Maestro flows + ${CRITICAL_PATHS.length} critical paths.\n`);
