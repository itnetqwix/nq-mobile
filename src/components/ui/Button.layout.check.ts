/** ponytail: flex/width on Button must size the Animated.View wrapper, not only Pressable. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const src = fs.readFileSync(path.join(__dirname, "Button.tsx"), "utf8");
assert.match(src, /flatStyle\?\.flex/);
assert.match(src, /fillsParent/);
assert.match(src, /style,\s*scaleStyle/);
assert.doesNotMatch(
  src,
  /alignSelf: fullWidth \? "stretch" : "flex-start",\s*\},?\s*style,/
);

const modal = fs.readFileSync(
  path.join(
    __dirname,
    "../../features/instant-lesson/InstantLessonTrainerModal.tsx"
  ),
  "utf8"
);
assert.match(modal, /fullWidth=\{false\}/);
assert.match(modal, /instantLesson\.accept/);
assert.match(modal, /instantLesson\.decline/);

console.log("Button.layout.check.ts: ok");
