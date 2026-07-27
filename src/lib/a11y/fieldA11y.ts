/** Clamp Dynamic Type so auth/pay forms stay usable (matches FONT_SCALE_BOUNDS.max). */
export const A11Y_MAX_FONT_SIZE_MULTIPLIER = 1.35;

type FieldA11yInput = {
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
};

/**
 * Shared TextInput a11y props for FormField / TextField.
 * One place so auth + pay forms announce label, required, and errors.
 */
export function fieldAccessibilityProps({
  label,
  hint,
  error,
  required,
  accessibilityLabel,
  accessibilityHint,
}: FieldA11yInput) {
  const base =
    accessibilityLabel?.trim() ||
    (label
      ? `${label}${required ? ", required" : ""}`
      : undefined);
  const withError =
    error && base ? `${base}. Error: ${error}` : error && !base ? `Error: ${error}` : base;

  return {
    accessibilityLabel: withError,
    accessibilityHint: accessibilityHint ?? hint,
    maxFontSizeMultiplier: A11Y_MAX_FONT_SIZE_MULTIPLIER,
  };
}
