# NetQwix Mobile — Design System Reference

Quick map for agents implementing UI. Canonical sources are the files themselves; this doc is the index.

## Theme (`src/theme/`)

| Import | Use for |
|--------|---------|
| `useThemeColors()` | All runtime colors (light/dark) |
| `useThemedStyles(fn)` | `StyleSheet.create` with palette callback |
| `useScaledTypography()` | Body copy / headings with Dynamic Type |
| `typography.*` | Fixed chrome (dense grids, icons paired to text) |
| `space` | `xxs` 2 → `xxl` 48 |
| `radii` | `sm` 8 → `pill` 999 |
| `layout.minTapTarget` | 44 — minimum pressable size |
| `durations` / `easings` | `fast` 120ms, `base` 200ms, `slow` 320ms |
| `shadows` / `themedShadow()` | Elevated cards, floating tab bar |

### Brand palette (semantic — never hard-code in features)

- **Navy** `brandNavy` / `brand` — `#000080` primary CTA, headers
- **Accent** `brandAccent` — `#1976d2` links, info emphasis
- **Surfaces** `background`, `surface`, `surfaceElevated`, `surfaceMuted`
- **Chat** `chatBubbleOutgoing`, `chatBubbleIncoming`, `chatPresence`
- **Status** `success`, `warning`, `danger`, `info` + `*Subtle` / `*Text` variants

Fonts: **Poppins** stack (`theme/fonts.ts`). Display tiers for hero numbers; `bodyMd` (14px) is default body.

## UI kit (`src/components/ui/`)

Import barrel: `import { Button, Card, ListRow, ... } from "../../components/ui"`

| Primitive | When |
|-----------|------|
| `Button` | Every CTA — variants: primary, secondary, ghost, danger, link |
| `Card` | Grouped content blocks |
| `ListRow` | Settings, menus, tappable rows with chevron |
| `EmptyState` | Zero-data screens |
| `Banner` | Inline warning/info strip |
| `Pill` / `SegmentedControl` | Filters, toggles |
| `Sheet` | Bottom sheets |
| `Header` | Stack screen title + actions |
| `Screen` / `ScreenContainer` | Safe-area screen wrapper |
| `FormField` / `TextField` | Inputs |
| `Skeleton` / `*Skeleton` | Loading placeholders |
| `KeyboardStickyComposerLayout` | Chat-style composer above keyboard |
| `MorphRefreshHeader` | Pull-to-refresh morph header |

## Layout (`src/lib/layout/`)

- `TabScreenShell` — tab root wrapper (floating tab bar inset)
- `useHorizontalGutter()` — consistent horizontal padding on tablets
- `FLASHLIST_PERF_DEFAULTS` — `src/lib/lists/flatListPerf.ts`

## Haptics (`src/lib/haptics.ts`)

`tap` · `select` · `press` · `impact` · `success` · `warning` · `error` — calm, WhatsApp-style. Use on meaningful state changes, not every list row.

## i18n

User-visible strings: `src/i18n/locales/en.json` via `useTranslation()` / `t()`. Add keys for new copy; keep button labels consistent through flows.

## Feature layout conventions

```
src/features/<domain>/
  screens/       # route-level UI
  components/    # domain-specific pieces
  hooks/         # useThemedStyles helpers when repeated
```

Existing polished references:

- **Chat** — `ChatRoomScreen`, `MessageActionsSheet`, `useChatOverlayStyles`
- **Dashboard home** — `TraineeDiscoverDashboard`, `HomeSection`
- **Wallet** — `WalletTopUpScreen`, earnings panels
- **Calling / lesson** — `NativeMeetingScreen`, clip stage components

## Accessibility

- `useFontScale` / `useScaledTypography` for readable body text
- `accessibilityRole`, `accessibilityLabel` on icon-only `Pressable`
- Respect reduced motion: prefer opacity/translate over looping animations
- Contrast: use semantic text tokens (`text`, `textMuted`, `brandTextOn` on navy)

### Fixed brand palettes (not app-theme-scoped)

| Module | Use for |
|--------|---------|
| `meetingColors` / `meetingTheme` | In-call video UI, annotations |
| `immersiveMediaColors` | Fullscreen media viewers (always dark) |
| `splashColors` / `introOnboarding` | Boot splash, intro walkthrough accents |
| `paymentBrandColors` | Visa/Mastercard/etc. card chip colors |
| `socialBrandColors` | Facebook/Instagram link chips |

Hex literals belong **only** in `src/theme/*.ts` — never in features or components.

## Updating the skill

Upstream Anthropic skill (aesthetic principles): `.agents/skills/frontend-design/SKILL.md`

Refresh upstream:

```bash
npx skills add https://github.com/anthropics/skills --skill frontend-design
```

Lock file: `skills-lock.json`
