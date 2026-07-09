---
name: frontend-design
description: >-
  Distinctive, intentional mobile UI design for NetQwix (React Native / Expo).
  Use when building or reshaping screens, components, layouts, empty states,
  modals, visual polish, typography, motion, or when the user mentions design,
  UX, UI kit, theme, or frontend-design.
---

# NetQwix Mobile Frontend Design

Apply the aesthetic discipline from [upstream frontend-design](../../../.agents/skills/frontend-design/SKILL.md) — distinctive choices, one signature moment, copy that serves navigation — **inside this app's constraints**.

**Before writing UI code**, read [mobile-reference.md](mobile-reference.md) for tokens, primitives, and file paths.

## Product context

NetQwix is a sports coaching marketplace: trainers, trainees, live lessons, locker clips, chat, wallet, scheduling. The audience expects **professional, calm, trustworthy** mobile UX — not a marketing landing page. Boldness belongs in **one focal element per screen** (hero stat, primary CTA, lesson stage), not everywhere.

## Mobile design process

1. **Name the screen's job** — one sentence: what the user came to do.
2. **Reuse first** — check `src/components/ui/` and an adjacent feature screen before inventing layout.
3. **Plan in tokens** — palette from `useThemeColors()`, type from `typography` / `useScaledTypography()`, spacing from `space`, radii from `radii`. No raw hex in feature code unless adding a new semantic token in `src/theme/colors.ts`.
4. **Pick one signature** — e.g. earnings hero, clip thumbnail grid, chat bubble rhythm. Keep chrome quiet.
5. **Self-critique** — would this screen be mistaken for a generic RN template? Cut one decorative element.

## Implementation rules

| Do | Don't |
|----|-------|
| `useThemeColors()` + `useThemedStyles()` for themed styles | Static `colors` in runtime UI (dark mode breaks) |
| `Button`, `Card`, `ListRow`, `EmptyState`, `Sheet`, `Header` from `components/ui` | New one-off pressables when a primitive exists |
| `space`, `radii`, `typography` tokens | Magic numbers for padding/font unless layout-specific |
| `haptics.tap` / `press` / `success` on meaningful actions | Haptics on every `onPress` |
| `durations` + `easings` from `theme/motion` | Random animation durations |
| `useSafeAreaInsets()` for headers/composers | Hard-coded status-bar padding |
| i18n `t("key")` for user-visible strings | Hard-coded English in features |
| `minTapTarget` 44px (`layout.minTapTarget`) | Tiny touch targets |
| Skeletons from `ContentSkeletons` while loading | Blank white flash |
| `AccessibilityLabel` / `accessibilityRole` on icon-only controls | Icon buttons with no a11y |

## Screen patterns

- **Tab roots** — wrap in `TabScreenShell`; use `MorphRefreshHeader` + pull-to-refresh where lists refresh.
- **Stack screens** — `Screen` / `ScreenContainer` + `Header` or inline header; respect back navigation.
- **Forms** — `FormField` + `TextField`; `KeyboardAwareScrollScreen` or `KeyboardFormModal`.
- **Lists** — `FlashList` with `FLASHLIST_PERF_DEFAULTS`; section headers via `SectionHeader`.
- **Empty / error** — `EmptyState` with a **specific** next action, not generic apology copy.
- **Sheets** — `Sheet` or feature modal; dismiss on backdrop; `paddingBottom: insets.bottom`.

## Copy (mobile)

Same discipline as upstream skill, tuned for thumbs:

- Sentence case, active voice, verb-led buttons (`Save changes`, not `Submit`).
- Errors: what happened + what to do next. No "Oops!" or "Something went wrong" alone.
- Empty states: invite one action (`Book a lesson`, `Upload a clip`).

## Ponytail alignment

Prefer extending the UI kit and theme over bespoke styling. If a pattern appears twice, it belongs in `components/ui` or `useThemedStyles` — not copied across features.

## When to go deeper

- Token / palette changes → `src/theme/` + `mobile-reference.md` § Theme
- New shared primitive → `src/components/ui/` + export from `index.ts`
- Feature-specific overlay styles → `features/*/hooks/use*OverlayStyles.ts` (see chats)
