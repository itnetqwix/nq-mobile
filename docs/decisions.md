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
