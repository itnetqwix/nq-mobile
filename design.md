# NetQwix Mobile — Full App Redesign Brief (for Stitch)

> **Purpose of this file**  
> Upload this document to **Stitch** (or any AI UI generator) to produce a complete **mobile app redesign** for **NetQwix**.  
> Generate screens, component libraries, and flow frames for **every major surface** listed below. Prefer **iPhone 15 / 390×844** artboards unless noted. Provide **light mode** as primary; **dark mode** variants for app chrome; **always-dark** for live-lesson (in-call) surfaces.

---

## 0. How to use this brief in Stitch

1. Treat this as the **single source of truth** for product scope, IA, **role bifurcation**, **business logic**, and visual direction.
2. **Read §6 first** — every screen differs by Trainee / Trainer / Guest.
3. **Read §13** — business rules (booking, payment, early end, dual-clip, wallet).
4. **Read §14** — per-screen component trees and modals.
5. Generate in this order:
   1. **Design system** (tokens + core components)
   2. **Shell** (tab bar, drawer, headers) — **3 role variants**
   3. **Auth + onboarding gates**
   4. **Home** (trainee + trainer + guest)
   5. **Book / pay / sessions** (trainee-only wizards + trainer schedule)
   6. **Chats, capture, wallet, settings** (role splits per §14)
   7. **Live lesson (Meeting)** — separate dark theme; **trainer vs trainee chrome** (§14.6 — follow ASCII layouts + chrome matrix)
   8. **Practice session** — light landing + dark studio (§14.7 — share meeting chrome language, no peer)
6. For each screen: title, primary job, layout wireframe + polished UI, empty / loading / error states.
7. Label every frame: `Role · Section · Screen · State`  
   Example: `Trainee · Book · Instant Wizard Step 1 · Promo 100% applied`
8. Use **§15 frame checklist** for must-have variants (100% promo Free, dual-clip lock, early-end reasons, etc.).
9. Do **not** invent features outside this brief. Expand fidelity of listed screens instead.

---

## 1. Product

| Field | Value |
|--------|--------|
| **App name** | NetQwix |
| **Platform** | iOS + Android mobile app (Expo / React Native) |
| **Category** | Professional sports / skill **coaching marketplace** |
| **One-line** | Connect trainees with coaches for scheduled or instant live lessons, practice with clips, chat, pay, and leave game plans. |
| **Tone** | Confident, clear, athletic-professional — not social-feed, not fintech-startup neon. |
| **Primary audiences** | **Trainee** (learner / “enthusiast”) and **Trainer** (coach) |
| **Secondary** | Guest browse (limited Home / discover) |

### Brand promises (write UI that supports these)

- Fast path from “I want to train now” → booked → in-call.
- Coaches look credible (profiles, reviews, verification).
- Money is transparent (session + fees; 100% promo = **Free** total charged).
- Live lesson tools feel like a coaching studio (clips, draw, screenshots, game plan).

---

## 2. Visual design system (generate first)

### 2.1 Direction (one clear aesthetic)

**Direction name: “Studio Court”**

- **Subject world:** coaching studio / court / training facility — structured, high trust, crisp video-stage afterthoughts.
- **Signature:** a strong **navy wordmark + electric coaching blue CTA**; light airy surfaces outside call; **true-black stage** inside live lesson.
- **Avoid (AI-template looks):** cream+terracotta serif; purple gradients; acid-green on black; newspaper columns; generic Inter-only dashboards.

### 2.2 Color tokens

#### App chrome (light — primary for redesign)

| Token | Hex | Use |
|--------|------|-----|
| `brand.navy` | `#000080` | Logo, key nav accents, links |
| `brand.blue` | `#1976D2` | Primary CTAs, focus rings |
| `brand.navySubtle` | `#E3E8FF` | Soft chips, selected rows |
| `bg.app` | `#FFFFFF` | Screen background |
| `bg.surface` | `#F6F7FB` | Cards, sheets |
| `bg.splash` | `#E8F1FF` | Boot / splash wash |
| `text.primary` | `#0F2B5B` | Headings (splash/brand text family) |
| `text.body` | `#1A1A2E` | Body |
| `text.muted` | `#5C6370` | Secondary / captions |
| `border` | `#C5DDF0` | Hairlines, inputs |
| `tab.bar` | `#EEF6FC` | Floating tab bar fill |
| `success` | `#22C55E` | Confirmed / free / connected |
| `warning` | `#F59E0B` | Soft warnings |
| `danger` | `#EF4444` | End call, destructive |
| `info` | `#1E88E5` | Tips |

#### App chrome (dark)

| Token | Hex |
|--------|------|
| `bg.app` | `#0C0C10` |
| `bg.surface` | `#141419` |
| `brand.navy` → lifted | `#8BA4FF` |
| `brand.blue` → lifted | `#60A5FA` |
| `text.primary` | `#F5F5F5` |

#### Live lesson / Meeting (always dark — do not remix with light splash)

| Token | Hex / value | Use |
|--------|-------------|-----|
| `meet.bg` | `#0A0A0A` | Stage |
| `meet.surface` | `#141414` | Sheets over video |
| `meet.text` | `#F5F5F5` | Labels |
| `meet.bar` | `rgba(18,28,42,0.92)` | Top/bottom chrome |
| `meet.danger` | `#EF4444` | End |
| `meet.action` | `#0A84FF` | Secondary actions |
| `meet.clipAccent` | `#000080` | Clip timeline accents |
| Annotation swatches | `#FF3B30 #FF9800 #FFEB3B #4CAF50 #2196F3 #9C27B0 #FFFFFF` | Draw tools |

### 2.3 Typography

| Role | Spec |
|------|------|
| **Display / brand** | Poppins Bold–ExtraBold, tight tracking for logo-adjacent titles |
| **UI / body** | Poppins Regular–Semibold |
| **Data / timers / money** | Poppins SemiBold + tabular numbers (or monospaced numerals) |
| Scale | `display` 28–32 · `title` 20–22 · `body` 15–16 · `caption` 12–13 · `button` 15 bold |

### 2.4 Layout tokens

| Token | Value |
|--------|--------|
| Space | 2 / 4 / 8 / 12 / 16 / 24 / 32 / 48 |
| Radius | sm 8 · md 12 · lg 16 · xl 20 · pill 999 |
| Tap target | min 44×44 |
| Floating tab bar height | 58 |
| Side drawer width | ~300 |
| Content max padding | horizontal 16–20 |

### 2.5 Elevation & motion

- Cards: soft navy-tinted shadow (low elevation), not multi-layer glow.
- Sheets: slide-up pageSheet; modals: fade + centered card for critical call decisions.
- Motion: fast 120ms / base 200ms / slow 320ms; respect reduced motion.
- Signature motion: **brand mark breathing on load**; tab selection with light haptic scale.

### 2.6 Logo & brand assets

- Wordmark: **NetQwix** (capital N + Q styling as existing mark)
- Mark: square/app-icon capable navy + blue
- Splash: light wash `#E8F1FF` + navy mark + short tagline  
  Tagline options: *Train with the right coach.* / *Live coaching, anytime.*

---

## 3. Information architecture

### 3.1 Root structure

```
App
├── Splash / Boot
├── Intro onboarding (first launch)
├── Auth stack
├── Gates (rejected / pending review / trainer profile setup / KYC)
├── Main shell
│   ├── Drawer (dashboard / shell destinations)
│   └── Floating tabs
│       ├── Home
│       ├── Sessions (Schedule)
│       ├── Chats
│       ├── Book now          ← Trainee only
│       └── Capture
├── Meeting (fullscreen live lesson — outside tabs)
└── System state screens
```

### 3.2 Floating tab bar

| Tab | Trainee | Trainer | Content |
|-----|---------|---------|---------|
| Home | ✓ | ✓ | Role-specific dashboard |
| Sessions | ✓ | ✓ | Upcoming / schedule / availability |
| Chats | ✓ | ✓ | Conversations |
| Book now | ✓ | hidden | Discover & book coaches |
| Capture | ✓ | ✓ | Camera + captured clips library |

**Tab visual:** floating capsule above home indicator; icons + labels; active = navy/blue fill or underline; Book now may use a slightly elevated center style **without** looking like a social “create” button.

### 3.3 Drawer / shell destinations (both roles where relevant)

Generate polished list rows + destination previews for:

- Instant booking hub  
- Practice session  
- Book lesson  
- Upcoming sessions  
- Clips / clip submissions  
- Game plans / saved lessons  
- Friends / community  
- Students (trainer)  
- Wallet / transactions / earnings  
- Notifications / preferences  
- Settings / edit profile / professional profile  
- Invite / promo codes (trainer)  
- Reviews (trainer)  
- Support chat / contact / FAQ / about / blogs / legal  
- Delete account / hibernate  

---

## 4. Core component library (generate a component sheet)

Produce a **one-page (or multi-artboard) component library** with:

### Foundations

- Buttons: primary (blue), secondary, ghost, danger, disabled, loading  
- Inputs: text, password, search, multiline, error/success borders  
- Form field + label + helper  
- Cards / list rows / section headers  
- Pills / chips / segmented control  
- Avatar + verified badge  
- Empty state / skeleton / banner / toast  
- Sheet header + sticky footer CTAs  
- Pricing breakdown summary (session subtotal, promo, fees, **Total charged**, Free state)  
- Help info icon → charge explainer  

### Coaching-specific

- Trainer card (photo, name, rating, rate/hr, specialty, availability)  
- Session row (time, peer, status pill, Join / Details)  
- Clip thumbnail + duration  
- Wallet balance capsule  
- Notification row  

### Meeting-specific (dark)

- Call control circle buttons (mic / camera / switch / end)  
- Annotation toolbar + color wells  
- Clip dual-pane lock toggle  
- Timeline scrubber (thin track + thumb)  
- Early-end reason chips + Other field  
- Game-plan screenshot grid **2-up vertical** (image + title + notes)  

---

## 5. Screens & frames to generate

### A. Boot & intro

1. **Splash / brand boot** — logo centered, light wash  
2. **Intro slide 1 — Leap** — trainee ambition / first session  
3. **Intro slide 2 — Coaches** — trust / profiles  
4. **Intro slide 3 — Live** — in-call coaching moment → Get started  

### B. Auth

5. Login (email/phone + password, SSO row, magic link entry)  
6. Sign up (role picker: Trainee | Trainer, referral optional)  
7. Forgot password  
8. Magic link request / verify  
9. Wake up (hibernated account)  
10. Legal document viewer (Terms / Privacy)  

### C. Gates & onboarding

11. Account rejected  
12. Pending review (trainee)  
13. Trainer certificates / work / degrees setup (3 screens)  
14. KYC: Contact → Profile face → Pending  
15. Post-login walkthrough / coach-mark overlay sample on Home  

### D. Home — Trainee

16. Dashboard home — hero carousel, search, quick actions (Book instant, Practice, Sessions, Wallet)  
17. Guest discover home (gated CTAs → Sign up)  
18. Empty / error / offline banners  

### E. Home — Trainer

19. Trainer dashboard — incoming instant requests, today’s sessions, earnings snapshot, recent enthusiasts  
20. Instant request incoming overlay / banner  

### F. Book now & booking wizards

21. Book Expert browse — filters sheet, trainer cards grid/list  
22. Trainer profile modal — bio, reviews, rate, Book CTA  
23. Compare trainers modal  

**Instant lesson wizard (4 steps) — Trainee**

24. Step 1 Duration + promo — green final session price + pricing breakdown; **100% promo → Total charged = Free**  
25. Step 2 Clips picker  
26. Step 3 Payment (skip when Free / card / wallet / mixed)  
27. Step 4 Confirm  

**Scheduled booking wizard**

28. Duration → Date/time → Promo → Confirm  

### G. Sessions / schedule

29. Sessions tab — upcoming list + filters  
30. Session action / details modal — status, price, refund, **early-end reasons**  
31. Early end ack — reason picker (role options + Other)  
32. Trainer availability / schedule management  

### H. Live lesson (Meeting) — dark studio

> **Full structural spec + current-design reference:** §14.6  
> Always-dark monochrome chrome over video; clip stage inverts to **white**.

33. Pre-call lobby (app light chrome + dark preview)  
34. Live 1:1 — remote main · local PIP · quality · timer · bottom pill  
35. Dual clip **unlocked** — 2 stacked panes · per-pane scrub (trainer)  
36. Dual clip **locked** — shared timeline · lock ON  
37. Annotation mode — tray + strokes (trainer)  
38. Screenshot details → optional gallery (2-up) → game plan  
39. Leave / early-end reason · partner Stay|End  
40. Extension request · waiting · trainer approve · time warning  
41. Post-call: trainer wrap-up → ratings → handoff · trainee ratings → handoff  
42. Rejoin blocked · slot taken · reconnect failed  

### I. Practice (trainer-only solo studio)

> **Full structural spec + current-design reference:** §14.7  
> Landing = app light theme; active studio = **same dark meeting chrome**.

43. Practice landing — duration 15/30 · Start · Guide · Past practice  
44. Practice studio · live camera  
45. Practice · clips empty / single / dual unlocked / dual locked  
46. Practice PDF plan sheet (2-up) · PDF viewer · end/timer-up alerts 

### J. Capture & clips

47. Capture camera  
48. Captured library  
49. Clip upload / label / share  
50. Clips locker / submissions  

### K. Chats

51. Chat list  
52. Chat room (bubbles, media, composer)  
53. Archived chats  
54. Group members / media sheets  

### L. Social / CRM

55. Friends list + friend detail  
56. Students (trainer) + trainee profile + notes  

### M. Wallet & payments

57. Wallet home  
58. Top up  
59. Activity / transactions  
60. Payment methods / auto top-up / PIN security  
61. Trainer earnings + Stripe Connect + withdraw  
62. Points activity  

### N. Settings & account

63. Settings hub  
64. Edit profile / professional profile  
65. Notifications preferences  
66. Storage plan / blocked users / data export / 2FA  
67. Delete account (reason chips + Other) / hibernate  

### O. Content & support

68. Blogs list + post  
69. FAQ / About / Contact  
70. Support chat  
71. AI assistant (if in IA)  
72. System state / maintenance  

---

## 6. Role model & access control (read before generating any screen)

### 6.1 Roles

| Role | Code | Who |
|------|------|-----|
| **Trainee** | `TRAINEE` | Learner / enthusiast — books coaches, pays, joins lessons |
| **Trainer** | `TRAINER` | Coach — accepts bookings, teaches, earns |
| **Guest** | `signedOut` | Browse-only — discover coaches; auth required to book, chat, wallet |

**Stitch rule:** Every frame must be labeled with role: `Trainee · …`, `Trainer · …`, or `Guest · …`. When a surface is shared, still show **role-specific variants** (e.g. Wallet home, Meeting chrome, Settings).

### 6.2 Bottom tab bar (role matrix)

| Tab | Trainee | Trainer | Guest |
|-----|---------|---------|-------|
| **Home** | Marketplace dashboard | Trainer hub (online toggle, requests) | Discover browse + sign-up CTAs |
| **Sessions** | Upcoming session list | Segmented: **My Sessions** \| **Availability** | Gate screen (“Sign in to view”) |
| **Chats** | Full inbox | Full inbox | Gate screen |
| **Book now** | ✓ Trainer directory | **Hidden** | ✓ (auth to complete booking) |
| **Capture** | Camera + library | Camera + library | Tab visible; record/upload → auth |

### 6.3 Drawer / More menu (role matrix)

| Destination | Trainee | Trainer | Guest |
|-------------|---------|---------|-------|
| Home | ✓ | ✓ | ✓ |
| Book Expert | ✓ | — | ✓ |
| Instant Booking | ✓ (More) | — | auth |
| Practice Session | — | ✓ | — |
| Upcoming sessions | ✓ | ✓ | gate |
| Videos (locker clips) | ✓ | ✓ (+ trainee uploads panel) | gate |
| Library submissions | — | ✓ | — |
| Game Plans / Saved lessons | ✓ | ✓ | gate |
| Friends / NQ Community | ✓ | ✓ | — |
| Students (Enthusiasts) | — | ✓ | — |
| Wallet / Transactions | ✓ spend | ✓ earnings | — |
| Manage Availability | — | ✓ | — |
| Coach Promo Codes | — | ✓ | — |
| Notifications / Settings | ✓ full | ✓ full (+ 2FA) | Settings lite only |
| Support / About / FAQ / Blogs / Legal | ✓ | ✓ | ✓ subset |
| Delete account / Hibernate | ✓ | ✓ | — |

### 6.4 Post-login gate chain (generate as blocking full screens)

Order matters — user sees **one** gate until cleared:

1. **Account rejected** → full-screen rejection message  
2. **Trainee pending review** → waiting state  
3. **Trainer profile setup** → Certificates → Work experience → Degrees (3 screens)  
4. **Trainer KYC verification** → Contact → Profile face capture → Pending  
5. **Main app** → drawer + tabs (+ optional grace-period banner for trainers)

Also design: **Intro onboarding** (first launch), **App unlock / biometrics** overlay, **Coach-mark walkthrough** on Home.

### 6.5 Quick reference — role × capability

```
                    Trainee    Trainer    Guest
─────────────────────────────────────────────
Home marketplace    ✓          hub        browse
Book Now tab        ✓          ✗          ✓
Instant wizard      ✓          ✗          auth
Scheduled wizard    ✓          ✗          auth
Sessions tab        list       tabs       gate
Practice session    ✗          ✓          ✗
Students            ✗          ✓          ✗
Manage availability ✗          ✓          ✗
Online toggle       ✗          ✓          ✗
Wallet              spend      earnings   ✗
Stripe Connect      ✗          ✓          ✗
Trainer promos      ✗          ✓          ✗
Meeting trainer UI  ✗          ✓          ✗
Meeting extend      ✓          ✗          ✗
2FA settings        ✗          ✓          ✗
```

---

## 7. Critical flows (storyboard as multi-frame sequences)

### Flow A — Instant book → live lesson

Home → Book now → Trainer → Instant wizard (duration/promo→clips→pay→confirm) → Waiting / matched → Lobby → Meeting → Leave (reason) → Wrap-up / ratings → Game plan  

### Flow B — Leave lesson (asymmetric end)

Trainer or Trainee taps End → **Reason sheet** → Leave → Partner sees Stay | End → If End → **Reason sheet** → Both post-call  

### Flow C — Dual clip lock

Unlocked dual scrub independently → Scrub clip 1 mid-way → Lock → Clip 2 jumps to 0 → Play (clip1 from lock point, clip2 from start) → One ends, other continues → Both end  

### Flow D — Screenshot → game plan

Capture → Details (title/notes) → **No mid-session gallery interrupt** → Wrap-up → Game plan **2-column vertical grid**  

### Flow E — 100% promo

Duration step → Apply 100% code → Session final `$0.00` → Total charged **Free** (no phantom ~$1 fee line as payable)  

### Flow F — Practice session (trainer)

Landing (15/30) → Start → Live camera studio → Pick clips → Dual unlock scrub → Lock → Annotate → Screenshot → PDF plan sheet → End → Past practice history  

### Flow G — Live leave (trainer annotate path)

Live 1:1 → Clips dual unlocked → Lock → Annotate → Screenshot details → Continue lesson (no auto gallery) → Leave (reason) → Wrap-up → Game plan 2-up → Handoff  

---

## 8. Content & copy rules

- Sentence case; active verbs (“Leave lesson”, “End session”, “Book now”).
- Money: always show currency; Free when charge is `$0`.
- Errors: what happened + what to do next.
- Empty states: one invitation CTA.
- Don’t use jargon (“webhook”, “ObjectId”). Prefer “Session”, “Coach”, “Trainee”, “Clip”, “Game plan”.

---

## 9. Accessibility & quality bar

- Contrast AA+ on text / icons over surfaces.
- Focus / selected states for all interactive chips.
- Large hit areas on call controls.
- Timers and money use tabular figures.
- Annotation colors distinguishable; never rely on color alone for lock/play state.

---

## 10. Deliverables Stitch should produce

1. **Design system artboards** (colors, type, components light+dark).  
2. **App shell** (tabs + drawer) — **Trainee, Trainer, Guest** tab sets.  
3. **Complete screen set** for items §5 (at least default state; critical flows with variants).  
4. **Meeting pack** as a separate dark design system — **trainer chrome vs trainee chrome**, following §14.6 ASCII layouts.  
5. **Practice pack** — light landing + dark studio (§14.7); share meeting chrome language, omit peer/extend/recording.  
6. **Named frame exports** matching §5 numbering + **§15 checklist** (M-* and P-* required).  
7. **Business-logic states** from §13 (Free promo, early-end reasons, dual-clip lock, wallet shortfall).  
8. Optional: clickable prototype linking Flow A–E + practice end/timer-up.

---

## 11. Out of scope for this redesign pass

- Changing backend APIs or business rules (except reflecting already-shipped UX: Free on 100% promo, early-end reasons, 2-up game plan grid, dual-clip lock behavior).  
- Web desktop layouts (mobile-first only).  
- New product verticals not listed above.

---

## 13. Business logic reference (Stitch must reflect these rules in UI states)

### 13.1 Booking — instant lesson (trainee only)

| Rule | Value / behavior |
|------|------------------|
| Wizard steps | **Duration (+ promo)** → **Clips** → **Payment** → **Confirm** (4 steps) |
| Durations | 15 min, 30 min only |
| Price | `(hourly_rate ÷ 60) × minutes` |
| Clips | Max **2** clips attached |
| Eligibility | Per-trainer check before confirm |
| **100% promo / free session** | `payableAmount ≤ 0` → **skip Payment step**; **Total charged = Free** (no phantom ~$1 fee) |
| Wallet shortfall | Alert → redirect to **Top up** |
| Payment methods | Wallet (PIN), saved card (Stripe), mixed wallet+card, Platform Pay |
| Success | Waiting overlay → trainer accept → lobby → meeting |

**UI states to design:** duration default · promo applied (partial) · promo 100% (Free) · wallet insufficient · payment loading · confirm success · waiting for coach · coach declined · join now.

### 13.2 Booking — scheduled lesson (trainee only)

| Rule | Value / behavior |
|------|------------------|
| Wizard steps | **Date/time** → **Duration** → **Clips** → **Promo** → **Payment** → **Confirm** (6 steps) |
| Durations | 15–90 min in 15-min steps |
| Lead time | Min **2 hours** before session |
| Slot hold | **10 min** on payment step |
| Horizon | **60 days** ahead |
| Buffer | **15 min** between sessions |
| Smart schedule | AI slot suggestions on datetime step |
| Free / 100% promo | Skip payment → confirm directly |
| Failure after pay | Slot-unavailable recovery screen |
| Success | Calendar add prompt + session appears in Schedule tab |

### 13.3 Instant lesson — real-time match (both roles)

| Role | UI |
|------|-----|
| **Trainee** | Outgoing: waiting modal, status banner (minimized), clip attach, **Join** when accepted |
| **Trainer** | Incoming call overlay → accept/decline → confirmed modal → **Join** |

Trainer must be **online** (toggle on Home) to receive requests. Push permission prompted when going online.

### 13.4 Sessions list (trainee & trainer)

- Status filters: **Upcoming · Confirmed · Completed · Cancelled**
- Collapsible calendar
- Per row: peer avatar, time, status pill, **Join** (when live), instant deadline chips
- Session details modal: price, refund status, **early-end reasons** (if session ended early)
- Trainer schedule tab adds **Availability** segment → weekly preview → **Manage Availability** full editor

### 13.5 Early session end (both roles in live lesson + session history)

**Flow:** Tap End → **Reason sheet** (required) → leave → partner sees **Stay \| End** → if partner ends → **Reason sheet** → post-call.

| Reason code | Label | Who sees it |
|-------------|-------|-------------|
| `session_completed_early` | Session completed early | Both |
| `technical_issue` | Technical / connection issue | Both |
| `scheduling_conflict` | Scheduling conflict | Both |
| `enthusiasm_not_responsive` | Enthu. is not responsive | Trainer only |
| `trainee_left_unexpectedly` | Trainee left unexpectedly | Trainer only |
| `coach_not_responsive` | Coach is not responsive | Trainee only |
| `coach_left_unexpectedly` | Coach left unexpectedly | Trainee only |
| `other` | Other (+ required text field) | Both |

Display formatted reason on session detail, wrap-up, and admin surfaces.

### 13.6 Live lesson — session extension

- **Trainee** may request extension (top tool) when allowed by join readiness
- **Trainer** sees extension request modal → approve/deny
- Trainee sees **waiting for coach** modal while pending

### 13.7 Dual-clip mode (trainer controls; trainee views)

| State | Behavior |
|-------|----------|
| Unlocked | Each clip scrubs/plays independently |
| Lock ON | Shared timeline; clip 2 resets to 0; play from lock anchors |
| Playback | When one clip ends, the other continues until both finish |
| Screenshot | Trainer captures composite; **no auto-open gallery** mid-session |
| Game plan | Post-session; screenshots in **2-up vertical grid** (image + title + notes) |

### 13.8 Wallet & payments

| Role | Primary actions |
|------|-----------------|
| Trainee | Balance, top-up, PIN security, saved cards, auto top-up, transaction history, points |
| Trainer | Stripe Connect onboarding banner, earnings panel, withdraw, payout history, promo codes (discount from coach payout) |

Wallet PIN required for wallet/mixed booking checkout.

### 13.9 Practice session (trainer only)

- Solo studio: local camera strip + dual clips + draw + lock (same metaphors as live lesson, no peer)
- Durations: 15, 30 min
- Game plan sheet + trainer guide + clip picker

### 13.10 Capture vs cloud locker

| Surface | What it is |
|---------|------------|
| **Capture tab** | On-device camera + local captured library → upload/share |
| **Videos (locker)** | Cloud clips: Mine / Library; trainer sees **trainee-uploaded** panel |
| **Library submissions** | Trainer-only: submit clips to NetQwix master library |

Guest: Capture tab visible; record/upload triggers sign-in.

---

## 14. Per-screen specifications (components & states)

> For each screen: generate **default**, **empty**, **loading**, and **error** where applicable. Component names below are the logical blocks Stitch should place — not necessarily final engineering names.

### 14.1 Home — Trainee (`DashboardHomeScreen`)

**Job:** Discover coaches, resume bookings, join live sessions.

**Layout regions (top → bottom):**
1. Header — wordmark or greeting; **wallet capsule**; **notifications** bell  
2. `HomeHeroCarousel` — CMS promos  
3. `HomeOffersCarousel`  
4. Search + category chips + voice search affordance  
5. Quick actions row — Book instant · Practice · Sessions · Wallet  
6. `TopRatedExpertsSection` / `ForYouTrainersSection`  
7. `FavoriteCoachesSection` / `PastBookedTrainersSection` / `RecentlyViewedTrainersRow`  
8. `ContinueWhereYouLeftOffCard`  
9. `LockerHub` — Friends · Upload · Game Plans shortcuts  
10. Footer stack — friend requests · `TraineePendingRequestsBanner` · session rows · `LiveLessonDashboardBanners` · `ProfilePhotoRequiredBanner` · `PostLessonConcernBanner` · `ReferFriendsBanner`  
11. `StickyBottomPromoBar` (optional CMS)  
12. FAB — `AIFloatingButton` → `AIAssistantScreen`  
13. Sticky — `LockerLiveLessonBanner` (join active lesson)

**Modals / sheets:** `TrainerProfileModal` · `InstantLessonBookingWizardModal` · `ScheduledBookingWizardModal` · `TrainerBrowseFiltersSheet` · AI assistant full-screen

**Guest variant:** Same discover layout + explore banner + header **Sign up**; booking/favorites → auth gate; no wallet/sessions footer blocks.

### 14.2 Home — Trainer (`DashboardHomeScreen` trainer branch)

**Job:** Go online, accept instant requests, see today’s work.

**Layout regions:**
1. Header — wallet · notifications  
2. `DiscoverHomeChrome` — **`TrainerOnlineToggle`** · hourly rate (tap → edit profile) · reviews (tap → reviews)  
3. CMS carousels (trainer-specific content)  
4. `TrainerDashboardHub` — `PendingRequestsBanner` · `TrainerLockerSection` · `TrainerRecentTraineesSection`  
5. Friend requests · `DashboardClipsPreviewSection` · `ReferFriendsBanner`  
6. `LiveLessonDashboardBanners` · `ProfilePhotoRequiredBanner`  
7. Optional `GracePeriodBanner` (verification nudge)

**No:** Book Now tab, trainee marketplace infinite scroll.

**Modals:** Instant incoming overlays (see §14.6), trainer profile edit routes.

### 14.3 Book Expert (`BookExpertScreen`)

**Roles:** Trainee + Guest (Trainer: tab hidden; not primary flow).

**Components:** Search bar · filter chip row · `TrainerBrowseCard` list/grid · empty search state · online presence dot · rate/hr · rating

**Modals:** `TrainerProfileModal` (bio, reviews, specialties, **Book instant** / **Schedule**) · both wizards · filters sheet

### 14.4 Instant booking wizard (4 steps)

| Step | Components | Notes |
|------|------------|-------|
| **1 Duration** | Duration chips (15/30) · promo code field · `PricingBreakdownSummary` · help icon (fee explainer) | 100% promo → green **Free** total |
| **2 Clips** | Clip picker · max 2 · add from locker/capture | |
| **3 Payment** | Quote refresh · wallet balance · PIN entry · card selector · Platform Pay · mixed split UI | **Skip entire step** when Free |
| **4 Confirm** | Summary card · trainer avatar · terms · **Confirm booking** CTA | |

**Shell:** Full-screen or large pageSheet modal with step indicator + back.

### 14.5 Scheduled booking wizard (6 steps)

| Step | Components |
|------|------------|
| **Date/time** | Calendar · slot list · timezone hint · smart schedule suggestions |
| **Duration** | 15–90 min stepper/chips |
| **Clips** | Same as instant |
| **Promo** | Dedicated promo entry + validation |
| **Payment** | Same as instant |
| **Confirm** | Summary + calendar add toggle |

### 14.6 Live lesson — Meeting (reference the current product)

> **Stitch instruction:** Recreate fidelity to the **current** coaching-studio layout below. Improve polish & visual language (Studio Court), but **do not invent new chrome positions or role capabilities**. Generate every ASCII layout as a polished artboard.

**Entry path:** Root fullscreen `Meeting` → `MeetingRouter` → `PrecallLobbyScreen` → `NativeMeetingScreen` → `MeetingSurface`.  
**Theme:** Always-dark meeting tokens (`meetingColors` / §2.2) over video. Clip stack background = **white**; light pageSheets for gallery/game plan.

---

#### 14.6.1 Screen / modal inventory (current product)

| Surface | When | Presentation |
|---------|------|--------------|
| Precall lobby | First enter (unless skip) | Full screen — **app light** + dark camera preview |
| Live MeetingSurface | After join | Full black `#0A0A0A` |
| ClipPickerModal | Clip library tap | Modal |
| SessionScreenshotDetailsModal | Trainer capture completes | Centered card |
| SessionScreenshotSheet | ⋮ → View captures | Light `pageSheet` |
| SessionGamePlanModal | Wrap-up → Open game plan | Full sheet |
| TrainerLessonWrapUpSheet | Trainer post-call start | `pageSheet` |
| RatingsModal | Trainee first (or after wrap-up Continue) | Modal |
| SessionHandoffScreen | After ratings / skip | `pageSheet` |
| EarlyEndReasonModal | Hangup path / partner End | Light `pageSheet` |
| SessionDepartureModal | Partner left; local still in call | Dark centered card |
| SessionExtensionModal | Trainee extend / time warning | Modal |
| TrainerExtensionRequestModal | Trainee asked extend | Dark card |
| ExtensionWaitingForCoachModal | Coach offline for extend | Dark card |
| SessionTimeWarningModal | Timer 5m / 2m | Top toast, auto-dismiss ~5s |
| SessionRejoinBlockedModal / CallSlotTakenOver / ReconnectFailed | Edge failures | Modal / overlay |
| MeetingTrainerOverflowMenu | Trainer ⋮ | Fade menu top-right |
| Instant overlays (global) | Outside meeting | Incoming / waiting / status banner |

**Happy path:** Precall → Live 1:1 → (clips / annotate / screenshot) → Leave or timer end → Wrap-up *(trainer)* / Ratings *(trainee)* → Game plan *(trainer)* → Handoff → Home.

---

#### 14.6.2 Precall lobby — layout (current)

```
┌─────────────────────────────────────┐
│ [X]  Ready when you are             │  header (app theme)
│      Check camera, mic…             │
├─────────────────────────────────────┤
│         CAMERA PREVIEW (~40% h)     │  #0d0d10 rounded
│    [cam] [mic] [flip]  (bottom)     │  44px circles
├─────────────────────────────────────┤
│ Session brief card (peer, duration) │
│ [Mic test] [Network]   2-col stats  │
│ Audio device row + Switch           │
│ Join audio-only toggle              │
│ (join / slot blocked banners)       │
├─────────────────────────────────────┤ STICKY FOOTER
│ [Take over…] / [Join audio-only…]  │
│ [Join session] navy primary CTA     │
│ Session ID …                        │
└─────────────────────────────────────┘
```

**Both roles** share this lobby. Design states: healthy · mic denied · cam denied · weak network · slot blocked · take-over available.

---

#### 14.6.3 Live 1:1 stage — layout (current)

```
┌─────────────────────────────────────┐
│ [Quality]          [Timer][Start…]  │  top chrome
│ [Audio]*trainee    [⋮ / Extend]     │
│                                     │
│     REMOTE VIDEO (main pane)        │  radius 16, pad 12
│     name tag bottom-left            │
│                          ┌────┐     │
│                          │You │ PIP │  default bottom-right
│                          │88×124│   │  trainer can drag
│                          └────┘     │
│                                     │
│  ○ mic ○ cam ○ flip ○ clips …  ☎   │  bottom wrapping pill
└─────────────────────────────────────┘
```

| Zone | Placement | z (approx) |
|------|-----------|------------|
| Stage / clips | Center main pane | base |
| Video PIPs | Corners | ~46–52 |
| Annotation toolbar | Above action bar | 28 |
| Timer / tools | Top safe area | 32 |
| Quality / audio | Top-left | 20 |
| Action bar | Bottom safe + 8 | 38 |
| REC chip | Center top ~76 | 25 |
| Departure / reconnect | Full screen | 80+ |

**PIP default:** bottom-right (`88×124`). In clip mode with strip open: remote left + local right (`108×132`).

---

#### 14.6.4 Dual-clip unlocked — layout (current)

```
┌─────────────────────────────────────┐
│ quality / timer / tools             │
│ ┌─────────────────────────────────┐ │
│ │ Clip 0 · zoom +/- (trainer)     │ │  WHITE stage (#fff)
│ │ play |——●——| expand   (dock)    │ │  per-pane slim timeline
│ ├─────────────────────────────────┤ │  gap ~4, stacked
│ │ Clip 1 · own timeline + expand  │ │
│ └─────────────────────────────────┘ │
│  [remote PIP] [local PIP]           │  DualVideoStrip if open
│  ○…○ [lock] [X] [draw] [cam] ☎     │
└─────────────────────────────────────┘
```

- **Trainer:** scrub + play per pane; expand one pane to fill stack.  
- **Trainee:** **no** play/scrub — thin **sync progress bar** under top chrome only (follow coach).

---

#### 14.6.5 Dual-clip locked — layout (current)

```
┌─────────────────────────────────────┐
│ same top chrome                     │
│ ┌─────────────────────────────────┐ │
│ │ Clip 0                          │ │
│ ├─────────────────────────────────┤ │
│ │ Clip 1                          │ │
│ │  play |————●————| 0:12 / 1:40  │ │  ONE shared footer timeline
│ └─────────────────────────────────┘ │
│ PIPs + action bar (lock button ON)  │  filled control + lock-closed icon
└─────────────────────────────────────┘
```

**Lock behavior (must show in frames):** On lock → keep clip1 scrub position, **clip2 jumps to 0**, pause both. Play is synced; only pause both when **both** panes finished. Unlock → independent scrub again.

---

#### 14.6.6 Annotation mode — layout (current, trainer)

```
┌─────────────────────────────────────┐
│ timer / ⋮                           │
│  optional “Drawing on” chip         │
│  STAGE + stroke overlay             │
│ ┌ AnnotationToolbar ──────────────┐ │
│ │ [Draw on] tools · 7 colors · undo│ │  above action bar
│ │           · clear                │ │
│ └─────────────────────────────────┘ │
│  ○…○ gesture(ON) camera ☎           │
└─────────────────────────────────────┘
```

**Tools:** freehand · line · rect · circle · arrow · text.  
**Colors:** `#FF3B30 #FF9800 #FFEB3B #4CAF50 #2196F3 #9C27B0 #FFFFFF`.  
Locked + annotating: focus one pane full height; hide shared timeline; pane badge top-left.

---

#### 14.6.7 Chrome matrix — Trainer vs Trainee (current product truth)

**Top zone**

| Control | Trainer | Trainee |
|---------|---------|---------|
| ConnectionQualityPill | Top-left | Same |
| Audio route chip | Via ⋮ only | Top-left under quality |
| Timer pill | Top-right | Same |
| Timer coach controls | Instant: Start/**Stop**; Scheduled: Start/**Pause**/Resume | None |
| Leading tool | ⋮ overflow (partner in session) | **Extend** when allowed |
| Overflow items | Record* (instant) · Screenshot · View captures · Audio | — |
| RecordingBar | Top REC + stop | Trainee notice banner only |

**Bottom action pill** (wrapping row, translucent navy bar, red hangup larger)

| Control | Trainer | Trainee |
|---------|---------|---------|
| Mic / Cam / Flip | ✓ | ✓ |
| Audio route | ✗ (in ⋮) | ✓ |
| Show/hide camera strip | Clip mode | Clip mode |
| Lock clips | Dual-clip only | ✗ |
| Close / exit clip mode | Clip mode | ✗ |
| Clip library | When not in clips | ✓ (share with coach) |
| Annotate (gesture) | ✓ | ✗ |
| Screenshot | ✓ | ✗ |
| Hang up “Leave lesson” | ✓ | ✓ |

**Other asymmetries**

| Feature | Trainer | Trainee |
|---------|---------|---------|
| Drag / hide PIPs | Yes | Follow only |
| Clip scrub / play / zoom | Yes | Sync bar only |
| Screenshot / gallery / game plan | Yes | No |
| Focus camera tiles | Yes | No |
| Payment chip / game-plan status pill | No | Yes (when applicable) |
| Time-warning Extend CTA | Info only | Yes at 5m/2m |

---

#### 14.6.8 Screenshot → gallery → game plan (current UX)

1. Capture (bottom camera or ⋮) → spinner.  
2. **Details modal immediately:** preview · Crop · title · description · **Add**.  
   Closing after save does **not** auto-open gallery (defer to wrap-up).  
3. **Gallery sheet (optional mid-call):** light pageSheet · **2-up ~48% cards** · “Frame N” · Continue lesson.  
4. **Wrap-up → Game plan:** count + Open game plan.  
5. **Game plan modal:** plan title/topic/notes · screenshots 2-up with title/notes/crop/remove · Preview PDF · Save draft / Publish & notify.

---

#### 14.6.9 Post-call sequence (role-asymmetric)

| Role | Order |
|------|-------|
| **Trainer** | Wrap-up sheet (Recap \| Game plan) → Continue → Ratings (if needed) → Handoff → Done |
| **Trainee** | Ratings (or skip) → Handoff → Done / Rebook |

**Handoff content:** Session complete · duration · extended · clips · game-plan status · Rate · Rebook (trainee) · Done.

**Initiator hangup:** Confirm Leave → Early-end reason → wait while partner Stay/End.

---

#### 14.6.10 Extension / early end / departure (design all states)

| Modal | Trigger | Key UI |
|-------|---------|--------|
| SessionExtensionModal | Trainee + / warning | Chips 5/10/15/30 → Ask coach → await → pay |
| TrainerExtensionRequestModal | Pending request | Minutes + $ + countdown · Accept/Reject |
| ExtensionWaitingForCoachModal | Coach offline | Cancel / OK |
| SessionTimeWarningModal | 5m / 2m | Auto-dismiss; trainee Extend |
| EarlyEndReason (leave) | Local hangup | Role pills + Other → Leave lesson |
| SessionDepartureModal | Partner left | Stay in lesson / End lesson |
| EarlyEndReason (end) | Partner End | Why end → End lesson |

Reason codes: §13.5.

---

#### 14.6.11 Stitch fidelity rules (live lesson)

1. Chrome is **high-contrast monochrome** on video; clip stage = **white** + navy accents.  
2. Bottom controls = one **wrapping pill row** (not a rigid 5-icon dock).  
3. Trainee on clips = **follow-only** (sync bar); coach drives scrub/lock/annotate.  
4. Post-call is **role-asymmetric** — never show trainer wrap-up to trainee first.  
5. Do not invent: trainee annotate, trainee screenshot, trainee lock, or mid-session auto gallery after every capture.

---

### 14.7 Practice session — full current-product reference (trainer only)

> **Stitch instruction:** Practice is a **solo rehearsal** of live-lesson chrome. Same dark meeting tokens + timer + action pill + dual-clip lock + annotation. **No peer, no extend, no recording, no pinch-zoom.** Two moods: **landing = app light**; **studio = meeting dark**.

**Entry:** Drawer / More → “Practice Session” (`videocam-outline`) · **Trainer only** · `PracticeSessionScreen` → `PracticeStudio`.  
Non-trainer → goBack (optional empty “Trainer only” state).

---

#### 14.7.1 Landing screen (app light theme) — current layout

```
┌─────────────────────────────────────┐
│ [X]                                 │
│  ┌───────────────────────────────┐  │
│  │  (videocam)                   │  │  hero card
│  │  Live lesson practice         │  │
│  │  Solo camera / clips / draw   │  │
│  │  (pinch-zoom is live-only)    │  │
│  │  SESSION LENGTH               │  │
│  │  [ 15 min ]  [ 30 min ]       │  │  default 30 selected
│  │  ▶ Start live practice        │  │  primary navy CTA
│  └───────────────────────────────┘  │
│  PracticeTrainerGuide (controls)    │  9-row help card
│  Past practice (history list)       │  PDF badges · Open · Delete
└─────────────────────────────────────┘
```

**States:** empty history · history with PDFs · start loading.

**On Start:** local timer · `started=true` · stage=`video` · front camera · mic **starts muted**.

---

#### 14.7.2 Active studio — layout (meeting dark, current)

```
┌─────────────────────────────────────┐
│  [⋮ overflow]     TimeRemaining     │  floating top
│                                     │
│  ┌─────────────────────────────┐   │
│  │ MAIN PANE (pad 12)          │   │  video OR clips
│  │ + AnnotationLayer           │   │
│  └─────────────────────────────┘   │
│                        ┌────┐      │  clips only:
│                        │PIP │      │  local 96×128 right
│                        └────┘      │  if strip expanded
│  [AnnotationToolbar if open]       │
│     ○ mic ○ cam ○ flip ○ … ☎       │  ActionButtons pill
└─────────────────────────────────────┘
```

| Region | Content |
|--------|---------|
| Top | `TimeRemaining` label “Timer”, `variant="instant"`, coach Start/Stop · Resume · leading ⋮ |
| Overflow items | **Take screenshot** · **Screenshots / PDF plan (N)** only — no record / audio |
| Video stage | Full local `RTCView` cover, radius 16 · camera-off placeholder |
| Clips stage | `PracticeClipStage` — empty / 1 / dual unlocked / dual locked |
| PIP | Local only · right 14 · bottom above chrome · default strip **expanded** |
| Annotation | Same toolbar as meeting (local strokes, max 400, **no socket**) |
| End | Hangup → confirm alerts (see below); returns to **landing**, not out of feature |

---

#### 14.7.3 Practice clip modes (parity with meeting)

| Mode | UI | Playback |
|------|-----|----------|
| 0 clips | Empty card “Pick up to 2 clips…” + Choose clips | — |
| 1 clip | Rounded player + slim timeline under pane | Independent |
| 2 unlocked | Stacked halves · per-pane timelines · expand | Independent |
| 2 locked | Shared footer timeline · lock ON | Synced; lock anchors `[clip1Progress, 0]` |

**Practice deltas vs live:** no pinch-zoom; no peer sync; no trainee; screenshots → **device-local PDF** (Past practice), **not** locker Game Plans.

---

#### 14.7.4 Practice vs Live lesson (must respect)

| Live lesson | Practice |
|-------------|----------|
| Peer remote video | Solo local camera |
| Server lesson timer | Local countdown |
| Paid Extend / warnings | Timer up → “Keep practicing” or End — **no pay** |
| Recording overflow | Not offered |
| Audio route | Not offered |
| Pinch-zoom | Explicitly disabled |
| Session game plan → trainee / locker | Practice PDF → Past practice only |
| Early-end / ratings / departure / handoff | None |
| Mic often on | Mic **starts muted** |
| End leaves booking call | End → back to **landing** |

**Shared (reuse visual language):** dark `meetingTheme`, `TimeRemaining`, `ActionButtons`, annotation toolbar, clip picker, locked/unlocked dual stages, screenshot + burn-in, overflow menu pattern.

---

#### 14.7.5 Practice modals, sheets & alerts (design all)

| UI | Theme | When |
|----|-------|------|
| ClipPickerModal | Dark picker | Library / empty CTA · max 2 |
| PracticeGamePlanSheet | **Light** pageSheet | Overflow gallery / after shot / exit with shots |
| MeetingTrainerOverflowMenu | Dark | ⋮ (2 items) |
| LockerViewerModal | App | Open PDF from save or history |

**Alert patterns (as confirmation frames):** End with PDF saved · End with N screenshots (Stay / Create PDF / End without) · End discard drawings · Practice time is up · Clear drawings on stage switch · Screenshot saved (OK / Open PDF / Share) · camera permission / unavailable.

---

#### 14.7.6 Practice screens Stitch must produce

1. Landing — duration pick · Guide · empty Past practice  
2. Landing — Past practice with PDF rows  
3. Studio · Live video · default chrome  
4. Studio · Annotation toolbar open  
5. Studio · Clips empty  
6. Studio · Single clip + PIP  
7. Studio · Dual unlocked  
8. Studio · Dual locked  
9. Clip picker  
10. Overflow menu (2 items)  
11. Practice PDF plan sheet — 0 frames / N frames 2-up  
12. PDF viewer  
13. Timer-up + End-practice confirm patterns  

---

### 14.8 Capture tab

**Navigator flow:** `CapturedLibrary` (default) → `CaptureCamera` → `CapturedClipUpload`

#### Captured library
- Grid of local clips · duration badge · multi-select mode  
- Actions: Record new · Import from gallery · Share · Upload to locker · Label  
- Guest: actions → sign-in prompt

**Modals:** `CapturedShareSheet` · `CaptureQuickLabelModal` · `LockerViewerModal`

#### Capture camera
- Full-screen viewfinder · record stop/start · flip cam · torch · aspect guide  
- Post-record → trim/label → save to library or upload flow

### 14.9 Videos / Clips locker (`ClipsScreen`)

- Segmented **Mine** \| **Library**  
- Category folders · clip cards · upload CTA  
- **Trainer panel:** trainee-submitted clips per enthusiast  
- **Trainer:** `LibrarySubmissionSheet` for master library  
- Guest: shell gate screen

### 14.10 Sessions tab

**Trainee:** `UpcomingSessionsScreen` — tabs · calendar · session cards · join CTAs · `InstantLessonDeadlineChip`

**Trainer:** `TrainerScheduleTabs` — **My Sessions** (same list) \| **Availability** (week grid + manage CTA)

### 14.11 Chats

**List (`ChatsScreen`):** Search · conversation rows · unread badges · new group · archived entry

**Room (`ChatRoomScreen`):** Message bubbles · media · read receipts · composer · scheduled messages sheet

**Guest:** Tab gate screen.

### 14.12 Friends & Students

**Friends (`FriendsScreen`):** Tabs — Friends · Requests · Sent · Share Clips · Invite · `FriendDetailScreen`

**Students (`StudentsScreen`, trainer only):** Session-history enthusiasts · notes sheet · nudge · open chat · `TraineeProfileModal`

### 14.13 Wallet

**Hub (`WalletHomeScreen`):**
- Trainee → `TraineeWalletHome`: balance hero · Add funds · PIN banner · benefits · points teaser · menu rows  
- Trainer → `TrainerWalletHome`: Stripe Connect status banner · `TrainerEarningsPanel` · withdraw CTA · menu rows

**Sub-screens (generate each):**

| Screen | Trainee | Trainer |
|--------|---------|---------|
| Top up | ✓ | — |
| Activity | ✓ | ✓ |
| Transactions | ✓ | ✓ |
| Payment methods | ✓ | — |
| Auto top-up | ✓ | — |
| Wallet security (PIN) | ✓ | — |
| Points activity | ✓ | ✓ |
| Earnings detail | — | ✓ |
| Stripe Connect | — | ✓ |
| Promo codes | — | ✓ |

### 14.14 Settings — full sub-page inventory

#### Signed-in settings hub (`SettingsScreen`)

**Hero row:** Avatar profile card → Edit profile · **Wallet balance card** · **Points card**

**Accordion sections:**

| Section | Rows | Trainee | Trainer |
|---------|------|---------|---------|
| **Account** | Edit profile · Professional profile · Replay tour | ✓ | ✓ + **My Schedule** · **Coach Promo Codes** |
| **Appearance** | Theme (system/light/dark) · Haptics | ✓ | ✓ |
| **Storage** | → Storage plan screen | ✓ | ✓ |
| **Regional** | Timezone (search modal) | ✓ | ✓ |
| **Security** | Active sessions · Keep other devices signed in · App unlock/biometrics · Wallet security | ✓ | ✓ |
| **Privacy** | Private account · Read receipts · Profile visibility toggles · Blocked users · Data export · Friend content sharing (global + per-friend) | ✓ | ✓ + **Two-factor auth** |
| **Notifications** | Legacy toggles · → Notification preferences | ✓ | ✓ |
| **Support** | Contact · FAQ · About · Legal · Invite · Blogs · Report issue · Support chat | ✓ | ✓ + billing link → wallet |
| **Danger zone** | Pause account (hibernate) · Delete account (reason chips + Other) | ✓ | ✓ |

**Nested screens (linked from settings):** `ActiveSessions` · `StoragePlan` · `BlockedUsers` · `DataExport` · `TwoFactor` · `NotificationPreferences` · `LegalDocument` · `Blogs` · `EditProfile` · `ProfessionalProfile`

#### Guest settings (`GuestSettingsScreen`)
- Sign-in / sign-up banner only  
- Appearance + haptics  
- Support / legal / blogs · replay intro  
- **No** wallet, privacy, security, account lifecycle

### 14.15 Onboarding & gates (screen list)

| # | Screen | Who |
|---|--------|-----|
| 1 | Brand boot splash | All |
| 2–4 | Intro slides (Leap · Coaches · Live) | First launch |
| 5–10 | Auth (login · signup + role picker · forgot · magic link · wake · legal viewer) | All |
| 11 | Account rejected | Blocked users |
| 12 | Pending review | Trainee |
| 13–15 | Trainer profile setup (certificates · work · degrees) | Trainer |
| 16–18 | KYC (contact · face · pending) | Trainer |
| 19 | Coach-mark overlay sample | Returning opt-in |

---

## 15. Stitch frame checklist (minimum variants)

For **highest-fidelity** output, generate these **named variants** in addition to §5 base screens:

### Home / book / wallet / settings

| ID | Frame name |
|----|------------|
| H-T1 | Trainee · Home · Default · Signed in |
| H-T2 | Trainee · Home · Live lesson banner visible |
| H-G1 | Guest · Home · Discover · Sign-up CTAs |
| H-C1 | Trainer · Home · Online ON · Pending request |
| B-I1 | Trainee · Instant Wizard · Step 1 · No promo |
| B-I2 | Trainee · Instant Wizard · Step 1 · 100% promo Free |
| B-I3 | Trainee · Instant Wizard · Payment skipped → Confirm |
| B-S1 | Trainee · Scheduled Wizard · Date/time · Slots |
| W-T1 | Trainee · Wallet · Low balance |
| W-C1 | Trainer · Wallet · Stripe not connected |
| S-T1 | Trainer · Settings · Privacy + 2FA |
| S-G1 | Guest · Settings · Lite |

### Live lesson (required — use §14.6 wireframes)

| ID | Frame name |
|----|------------|
| M-L1 | Both · Precall lobby · Ready |
| M-L2 | Both · Precall · Cam/mic denied |
| M-T1 | Trainer · Live 1:1 · Default chrome + PIP |
| M-E1 | Trainee · Live 1:1 · Extend + audio chip |
| M-T2 | Trainer · Dual clip · Unlocked · per-pane scrub |
| M-E2 | Trainee · Dual clip · Follow-only sync bar |
| M-T3 | Trainer · Dual clip · Locked · shared timeline |
| M-T4 | Trainer · Annotation toolbar open |
| M-T5 | Trainer · Overflow menu open |
| M-S1 | Trainer · Screenshot details modal |
| M-S2 | Trainer · Screenshot gallery · 2-up |
| M-G1 | Trainer · Game plan modal · 2-up frames |
| M-X1 | Both · Early end · Reason sheet |
| M-X2 | Both · Partner departure · Stay/End |
| M-X3 | Trainee · Extension request flow |
| M-X4 | Trainer · Extension approve/reject |
| M-W1 | Both · Time warning 5m / 2m |
| M-P1 | Trainer · Wrap-up sheet |
| M-P2 | Trainee · Ratings modal |
| M-P3 | Both · Handoff · Session complete |

### Practice session (required — use §14.7 wireframes)

| ID | Frame name |
|----|------------|
| P-L1 | Trainer · Practice landing · Duration pick · empty history |
| P-L2 | Trainer · Practice landing · Past practice with PDFs |
| P-V1 | Trainer · Practice studio · Live camera |
| P-A1 | Trainer · Practice · Annotation open |
| P-C0 | Trainer · Practice · Clips empty |
| P-C1 | Trainer · Practice · Single clip + PIP |
| P-C2 | Trainer · Practice · Dual unlocked |
| P-C3 | Trainer · Practice · Dual locked |
| P-G1 | Trainer · Practice PDF plan sheet · 2-up |
| P-X1 | Trainer · Practice · Timer up alert |
| P-X2 | Trainer · Practice · End with screenshots confirm |

---

## 16. Engineering map (post-Stitch)

| Redesign area | Codebase path |
|---------------|----------------|
| Role gating / nav matrix | `src/navigation/navMatrix.ts`, `dashboardRoutes.ts`, `shellSurfaces.ts` |
| Tabs | `src/navigation/MainTabs.tsx`, `FloatingTabBar.tsx` |
| Root gates | `src/navigation/RootNavigator.tsx` |
| Home | `src/features/dashboard/screens/DashboardHomeScreen.tsx`, `GuestDiscoverHomeScreen.tsx` |
| Booking | `src/features/instant-lesson/`, `scheduled-booking/`, `bookexpert/` |
| Meeting surface | `src/features/calling/meeting/MeetingSurface.tsx`, `MeetingChrome.tsx`, `MeetingClipAnnotationStage.tsx`, `MeetingSessionModals.tsx` |
| Meeting screens | `screens/MeetingRouter.tsx`, `PrecallLobbyScreen.tsx`, `NativeMeetingScreen.tsx` |
| Meeting controls | `components/ActionButtons.tsx`, `TimeRemaining.tsx`, `MeetingTrainerOverflowMenu.tsx`, `RecordingBar.tsx` |
| Dual clips | `UnlockedDualClipStage.tsx`, `LockedDualClipStage.tsx`, `ClipPlayer.tsx`, `ClipPlaybackControls.tsx`, `DualVideoStrip.tsx` |
| Annotation | `annotation/AnnotationLayer.tsx`, `MeetingAnnotationToolbar.tsx` |
| Screenshots / game plan | `SessionScreenshotDetailsModal.tsx`, `SessionScreenshotSheet.tsx`, `SessionGamePlanModal.tsx` |
| Post-call | `TrainerLessonWrapUpSheet.tsx`, `RatingsModal.tsx`, `SessionHandoffScreen.tsx`, `useMeetingPostCallFlow.ts` |
| Early end | `earlyEndReasons.ts`, `EarlyEndReasonModal.tsx`, `SessionDepartureModal.tsx` |
| Meeting theme | `src/theme/meetingColors.ts`, `meetingTheme.ts` |
| Practice | `src/features/practice-session/PracticeStudio.tsx`, `PracticeClipStage.tsx`, `PracticeGamePlanSheet.tsx`, `PracticeTrainerGuide.tsx`, `PracticeHistoryList.tsx` |
| Practice entry | `dashboard/screens/PracticeSessionScreen.tsx` |
| Capture | `src/navigation/CaptureNavigator.tsx`, `src/features/capture/` |
| Wallet | `src/features/wallet/` |
| Settings | `src/features/dashboard/screens/SettingsScreen.tsx`, `GuestSettingsScreen.tsx` |

---

## 17. Success criteria

A complete Stitch output that lets a designer/engineer open frames and rebuild NetQwix mobile UI **screen-by-screen** without guessing:

- **IA** — every tab, drawer destination, and gate screen  
- **Role bifurcation** — trainee vs trainer vs guest layouts and hidden CTAs  
- **Business logic** — booking steps, Free promo, early-end reasons, dual-clip lock, extension flow  
- **Live lesson fidelity** — §14.6 layouts matched: precall, 1:1, dual unlocked/locked, annotation, screenshot→game plan, post-call role split, trainer vs trainee chrome matrix  
- **Practice fidelity** — §14.7 landing (light) + studio (dark meeting chrome), shared clip lock metaphors, no peer/extend/recording  
- **Component placement** — settings accordions, wallet splits, wrapping pill action bar  
- **Visual language** — consistent Studio Court tokens; always-dark meeting pack; white clip stage
