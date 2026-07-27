/**
 * Self-check: field a11y helpers.
 * npx tsx src/lib/a11y/fieldA11y.selfcheck.ts
 */
import assert from "node:assert/strict";
import {
  A11Y_MAX_FONT_SIZE_MULTIPLIER,
  fieldAccessibilityProps,
} from "./fieldA11y";

const labeled = fieldAccessibilityProps({
  label: "Email",
  required: true,
});
assert.equal(labeled.accessibilityLabel, "Email, required");
assert.equal(labeled.maxFontSizeMultiplier, A11Y_MAX_FONT_SIZE_MULTIPLIER);

const errored = fieldAccessibilityProps({
  label: "Password",
  error: "Too short",
  required: true,
});
assert.equal(
  errored.accessibilityLabel,
  "Password, required. Error: Too short"
);

const override = fieldAccessibilityProps({
  label: "PIN",
  accessibilityLabel: "Wallet PIN",
});
assert.equal(override.accessibilityLabel, "Wallet PIN");

console.log("fieldA11y.selfcheck: OK");
