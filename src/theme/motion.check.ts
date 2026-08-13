/**
 * ponytail: theme easings must be Reanimated worklets (WizardHeader / withTiming).
 * Skeleton and other RN Animated.timing callers must NOT use theme easings.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const src = fs.readFileSync(path.join(__dirname, "motion.ts"), "utf8");
assert.match(src, /from ["']react-native-reanimated["']/);
assert.doesNotMatch(src, /Easing[^]*from ["']react-native["']/);

const skeleton = fs.readFileSync(
  path.join(__dirname, "../components/ui/Skeleton.tsx"),
  "utf8"
);
assert.doesNotMatch(skeleton, /easings\./);
assert.match(skeleton, /Easing\.bezier/);
console.log("motion.check.ts: ok");
