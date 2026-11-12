# nq-mobile decisions

## 2026-10 UX and structure overhaul

**Scope:** app only (`nq-mobile`). Live lessons (`src/features/calling/**`, `meeting/`) are out of scope for UI/structure work.

### Structure rules (enforced by lint / CI where noted)
- **Gates:** `npm run typecheck` (per-file baseline in `scripts/tsc-baseline.json`; update with `npm run typecheck:update-baseline` only after errors go *down*), `npm run lint`, `npm run test:app`. CI runs all three.
- **Components do not call `apiClient`.** Put the request in the feature's `api/` module and call it from a hook or query (`no-restricted-properties`, error).
- **Features do not import another feature's internals.** Shared booking logic lives in `features/booking-core/` (`useBookingPromo`, `useBookingClips`, `useBookingPayment`, wizard header/clips/payment/review chip). `scheduled-booking` may not import `instant-lesson` (lint error).
- **`lib/` must not import `features/`** (lint warning; existing imports are legacy).
- **Query keys** come from `lib/queryKeys.ts`; no inline `queryKey: [...]` tuples.
- **Large screens:** keep the `useXStyles` hook in a sibling `*Styles.ts`, pure helpers in `lib/`, small components in `components/`.
- **Typography/colour:** use `typography.*` and theme tokens. Literal `fontSize` and hex colours warn in lint. The app font is Poppins, and text styled only with a literal `fontSize`/`fontWeight` falls back to the system font. There is deliberately no global Text default, because it would also restyle live-lesson text.
- **Errors in lists:** use `ErrorState` (Retry) rather than showing an empty list after a failed load.
- **Alerts vs toasts:** toasts render beneath page-sheet modals, so inside wizards/modals use inline text or `Alert`.

### Navigation
- Tabs: Home, Sessions, Chats, Account. `BookNow` and `Capture` stay registered but hidden from the tab bar so existing `navigate("BookNow" | "Capture")` calls keep working. Account holds profile, wallet, videos, record a clip, friends, invite, notifications, support and settings.
- Avatar tap on Home opens Account.

### Scheduled booking
- Steps: Pick time (length, day, time) -> Review (promo, optional clips) -> Pay -> Confirm, then a "Booking confirmed" view inside the wizard. The primary action is pinned in a bottom bar (`ScheduleFooterSlotContext`).
- The expert profile hands off to the wizard from the profile Modal's `onDismiss` on iOS (a pageSheet presented while another is dismissing is dropped).

### Browse-first (guest) mode
- Off by default: `EXPO_PUBLIC_GUEST_BROWSE=1` shows the guest Home after the intro. Only `/trainer/top-trainers` is public on the API, so search, filters and availability still need sign-in. Enabling for everyone needs a backend change and a device test of the 401 path.

### Open items
Typography migration beyond the exact-match tokens; real navigator screens for the booking flow instead of modals; Sessions tab names; deep links to a specific booking; Home rail reduction.

## 2026-10 Phase 1 media + main tabs UX (Mobbin → UI kit)

**Scope:** Locker/media surfaces, capture stack, light meeting sheets (screenshot gallery, game plan modal), then Home · Sessions · Chats · Account tab roots. **Out:** dark `MeetingSurface` chrome, auth/onboarding, booking wizards, wallet depth, ChatRoom.

**Reference patterns (Mobbin / product):** video library grid + segmented Mine/Library; recording list with hero thumb + status pill; capture → label → upload with pinned primary CTA; 2-up media cards (~48% width) for screenshots/game-plan frames.

**Done criteria per surface:**
- Screen job clear (subtitle or section label via i18n).
- `useThemeColors()` / tokens; `layout.minTapTarget` 44px on icon controls.
- Loading: shape-matched skeletons; errors: `ErrorState` + retry on lists.
- Shared locker card anatomy where applicable: thumb → meta → title → notes.
- Gates: `npm run typecheck`, `npm run lint`, `npm run test:app`.

**Surfaces checklist**

| Surface | Primary file | Phase 1 |
|---------|--------------|---------|
| Videos | `ClipsScreen.tsx` | done |
| Session recordings | `GamePlansScreen` `mode=recordings` | done |
| Game plans | `GamePlansScreen` | done |
| Library submissions | `MyLibrarySubmissionsScreen.tsx` | done |
| Capture / library / upload | `CaptureNavigator` screens | done |
| Viewer / upload modals | `LockerViewerModal`, overlay sheet chrome | done |
| Screenshot details | `SessionScreenshotDetailsModal.tsx` | done |
| Screenshot gallery | `SessionScreenshotSheet.tsx` | done |
| In-call game plan | `SessionGamePlanModal.tsx` | done |
| Home / Sessions / Chats / Account | tab root screens | done |

## 2026-10 iOS TestFlight without paid EAS Build

**Default:** `npm run deploy:testflight:local` — `eas build --local` on a Mac with full Xcode, then `eas submit` with the existing `testflight` profile in `eas.json`. Does **not** consume EAS **cloud** iOS build quota.

**Cloud** `npm run deploy:testflight` only when under the Expo free monthly iOS build limit.

**Preflight:** `store:preflight` + `store:preflight:ios-local` (Xcode, patches, clean git, typecheck, lint). See `docs/STORE_RELEASE.md`.

## 2026-10 — Scroll, sticky and icon rules (mobile UI)

**Scroll.** A page has one scroll. Titles, banners, calendars and promo cards are list headers or rows and scroll away. Do not stack a fixed title + fixed tabs + fixed calendar above a short list (that left Sessions with a thin scroll area).

**Sticky.** Pin only the control that is used while scrolling: the tab/segment switcher or the search bar. Use `StickyBar` as row 0 of a FlashList with `stickyHeaderIndices={[0]}`. Never pin titles, banners, day headings or decorative content. Bottom action bars (`StickyCtaBar`) stay fixed only on booking/checkout screens.

**Loading / error / empty** states render as rows under the sticky control so the user can still switch tabs while loading.

**Icons.** Icons in a rounded tile use `IconTile` (sizes sm 30, md 40, lg 52, xl 56; tone from `SettingsTone`). Bare icons use `Icon` at 16 / 20 / 24. List and settings rows get their tile colour from the section tone (`SettingsAccordion tone`), destructive rows use the danger tone.

**Settings order.** Profile + quick jump, Invite, Expert, Storage, Security, Privacy, Friend sharing, Notifications, Appearance, Regional, Help & support, About & legal, Session, Danger zone. Help rows: FAQ, Chat with support, Contact us, Report a problem, Share feedback, Replay tour.

Applied to: Sessions, Friends (list tabs), Community (title scrolls, search pinned). Still to apply: Chats, Notifications, Clips, Game plans, Transactions and other long lists.

## 2026-10 — Page headers (nav owns the title)

`AppScreenHeader` / `Header` is the only page title. Do not add an in-page `titleLg` that repeats the nav string, and do not add a muted “what this page means” explainer under it.

Keep in-content copy that is not chrome: live stats, form-step hints, empty/error states, list-row subtitles, auth layouts with no nav bar, and feature promo cards (e.g. invite referral).

Applied across tab roots and stack screens. `SettingsPageHero` and `LockerScreenIntro` were removed.

## 2026-11-04 — Zizzy opens as stack screen; quieter FAB; live call panel

**Decision:** On tabs, the Zizzy FAB navigates to root stack `AIAssistant` (real push + back) instead of a full-height Sheet. The pre-join lobby remounts `ZizzyHost host="meeting"` with a shorter bottom call-panel (~34% height). The joined live lesson does not show Zizzy (`ZIZZY_PLACES["live-lesson"].show` is false; no meeting host on the call). FAB drops the looping pulse, uses a smaller softer button, and hides while the stack assistant is focused.

**Why:** Full-height sheet felt heavy; staying on the call requires an overlay, not a stack push.
**Affects:** `ZizzyHost`, `AIFloatingButton`, `RootNavigator`, `MeetingRouter`, `zizzyStore.stackOpen`.
