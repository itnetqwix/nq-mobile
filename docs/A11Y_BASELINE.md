# Mobile a11y baseline — auth + pay/booking

Parallel to website NET-42, scoped to native patterns (VoiceOver / TalkBack + Dynamic Type).

## System wiring (shared)

| Piece | Where |
|-------|--------|
| Field label / required / error announcement | `lib/a11y/fieldA11y.ts` → `FormField`, `TextField` |
| Font scale clamp on inputs/labels | `maxFontSizeMultiplier` = `FONT_SCALE_BOUNDS.max` (1.35) |
| Error live region | FormField / TextField error text `accessibilityLiveRegion="polite"` |
| Button name | `Button` defaults `accessibilityLabel` to `label`/`title` |
| Password eye toggle | `PasswordVisibilityToggle` + `common.showPassword` / `hidePassword` |

Auth screens (`LoginScreen`, `SignUpScreen`, …) already use `FormField` — they inherit the above without per-screen duplication.

## Pay / booking

| Control | Status |
|---------|--------|
| Wallet top-up primary CTA | `Button` (inherits label a11y) |
| Instant lesson payment CTAs | `WizardStepPayment` wallet / card / mixed / primary + PIN field labels |
| Setup errors | `accessibilityRole="alert"` on payment error box |
| Add funds link | Labeled with shortfall amount |

## Check

```bash
npx tsx src/lib/a11y/fieldA11y.selfcheck.ts
```

Manual: iOS Settings → Accessibility → Display & Text Size → Larger Text; VoiceOver on Login + Pay step.

## Out of scope

- Full marketplace list-card Dynamic Type QA on device
- Meeting stage a11y (separate)
- SEO (N/A on native)
- Full-screen offline modal (`useNetworkStatus` still stubbed — slim banner + money gates instead)
