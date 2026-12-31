# NetQwix application system documentation

**Applies to:** `nq-mobile`, `nq-backend`, and `nq-frontend` (the available web/admin-facing repository).  
**Verified against source:** 2026-07-10.  
**Purpose:** a maintainable map of the implemented product, the responsibility of each repository, and the cross-system user journeys.

## 1. System boundary

NetQwix connects **trainees** with **trainers** for scheduled or immediate coaching lessons. The system has three deployed application surfaces:

| Repository | Runtime | Primary responsibility |
| --- | --- | --- |
| `nq-mobile` | Expo / React Native / TypeScript | Native trainee and trainer experience on iOS and Android. Handles native calling, push notifications, secure local session data, and mobile payment UI. |
| `nq-backend` | Express / TypeScript / MongoDB (Mongoose) | Source of truth for users, booking state, payments, notifications, uploads, administration, scheduled jobs, and Socket.IO real-time coordination. |
| `nq-frontend` | Next.js / React / Redux | Browser experience for landing pages, authentication, trainee/trainer dashboards, chat, booking, schedule, meetings, and notifications. It is not a distinct `nq-admin` repository; administration endpoints are implemented in `nq-backend`. |

```mermaid
flowchart LR
  M[Mobile app\nnq-mobile] -->|HTTPS + bearer token| B[Express API\nnq-backend]
  W[Web application\nnq-frontend] -->|HTTPS + bearer token| B
  M <-->|Socket.IO / signaling| B
  W <-->|Socket.IO / signaling| B
  B --> DB[(MongoDB)]
  B --> ST[Stripe]
  B --> EX[Expo push / email / object storage]
  M --> ST
  W --> ST
```

## 2. Roles and access model

| Role | Main capabilities |
| --- | --- |
| Visitor/guest | Browse public content and trainer discovery where the client allows it; authenticate before protected actions. |
| Trainee | Manage profile, discover trainers, book scheduled or instant lessons, pay, join meetings, chat, upload clips, manage wallet, rate a lesson, report concerns, and manage notifications/privacy. |
| Trainer | Complete profile/verification, create availability, accept instant lessons, manage bookings and trainees, deliver meetings, manage clips/reports, view earnings, and request withdrawals. |
| Administrator/support | Set global commission; review users, verification/KYC, booking/refund/contact/concern records, trainer status and commissions through backend administration/user endpoints. A dedicated admin UI repository was not present in the supplied workspace. |

Authorization is enforced in backend route middleware. A client-side role switch is only presentation logic and must never be treated as authorization.

## 3. Repository architecture

### Mobile (`nq-mobile`)

- Entry: `App.tsx` → `src/app/AppRoot.tsx`.
- Navigation: root stack chooses auth/main/system-state; dashboard drawer contains bottom tabs for Home, Schedule, Chats, Book Now (trainee), and Capture.
- State: Redux for app-wide auth/socket/UI state; TanStack Query for remote data; AsyncStorage/SecureStore/MMKV for persisted device state.
- Transport: `src/api/client.ts` attaches bearer/session headers, refreshes eligible 401 requests once, emits session-expiry events, and marks maintenance responses.
- Native services: Expo notifications, SecureStore, biometric authentication, Stripe React Native, WebRTC/CallKeep, media/camera/file APIs.

The detailed mobile module reference remains [PROJECT_DOCUMENTATION.md](../../PROJECT_DOCUMENTATION.md). It is intentionally retained as the screen-and-feature inventory; this document is the cross-repository system contract.

### Backend (`nq-backend`)

- Entry: `src/index.ts` creates `App`; `src/app.ts` configures Express, CORS, JSON/form limits, static uploads, localization, cron jobs, Socket.IO, and database initialization.
- Route composition: `routes.ts` mounts `/auth`, `/user`, `/master`, `/trainer`, `/trainee`, `/transaction`, `/common`, `/report`, `/admin`, `/notifications`, and `/chat`.
- Module convention: `*Routes` → controller → service → Mongoose models/helpers. Validation and role checks are attached at the route level.
- Real-time: `src/modules/socket/init.ts`, `chat.socket.ts`, and `instantLesson.socket.ts` authenticate and coordinate connected users, chat, and immediate-lesson events.

### Web/admin-facing app (`nq-frontend`)

- Next.js Pages Router. `_app.jsx` installs Redux, Google OAuth, auth guarding, socket context, web-push registration, notifications, analytics/session recording, and common styles.
- `/dashboard` switches between trainee and trainer dashboards and surfaces Home, Community, Students/Friends, Upcoming Session, About/Contact, Practice, Book Lesson, Meeting, Chats, and Schedule inventory.
- API client base URL comes from `NEXT_PUBLIC_API_BASE_URL`; it must point to the same backend API environment as the selected mobile build.

## 4. End-to-end functional flows

### 4.1 Authentication and startup

1. App/web shell restores local credential state.
2. Client sends a bearer token where present. Mobile also supplies a client session identifier.
3. Backend authentication middleware validates the request and role for protected routes.
4. Mobile retries an eligible 401 once through refresh-token logic. A failed retry ends the authenticated session unless it is a deliberate soft/no-sign-out path or within the auth grace period.
5. After authentication, the client loads profile/master data, connects Socket.IO, registers push capability, and routes by account type.

Failure cases: no token routes to auth; expired/revoked sessions sign out; maintenance responses route mobile to a system-state experience; device storage must not be considered proof of authentication.

### 4.2 Scheduled lesson booking

```mermaid
sequenceDiagram
  participant T as Trainee
  participant C as Mobile/Web client
  participant B as Backend
  participant P as Stripe
  participant R as Trainer
  T->>C: Select trainer, slot, clips, promotion
  C->>B: Fetch trainers/slots and pricing eligibility
  C->>B: POST /trainee/book-session (idempotent client flow)
  B->>P: Create/confirm payment when required
  P-->>B: Payment result
  B-->>C: Booking state and meeting metadata
  B-->>R: Notification/socket update
  C-->>T: Confirmed, pending, or actionable error
```

The client must show the backend booking state, not infer success from a locally closed payment sheet. Cancellation, rescheduling, slot conflict, price/promo changes, inadequate wallet funds, and payment failure remain server-authoritative outcomes.

### 4.3 Instant lesson

1. Trainee selects an available trainer and client checks instant-lesson eligibility.
2. Client creates the request with an idempotency key (`/trainee/book-instant-meeting` in the mobile implementation).
3. Backend persists/coordinates the request and emits an instant-lesson socket event.
4. Trainer receives a foreground socket event and, on mobile, native CallKeep/ringtone UI.
5. Trainer accepts, declines, or the request is cancelled/expires. Both clients receive the resulting state and only navigate to meeting on a valid accepted booking.
6. Mobile persists a pending action so it can resume the appropriate state after an app interruption.

### 4.4 Live lesson and post-lesson

- Both participants enter a pre-call lobby and grant camera/microphone permissions.
- Clients obtain booking-scoped signaling/ICE configuration and establish WebRTC media. Socket.IO is used for product-level coordination; it is not a substitute for media transport.
- In-call functionality includes timer/warnings, participant presence, reconnection UI, clips, drawing/annotation, screenshots, recording where enabled, and paid session-extension negotiation.
- A lesson ends through time expiry or participant action. The post-lesson experience can collect rating, game plan, recap, and concern/report actions.

### 4.5 Payments, wallet, and trainer earnings

1. Client requests a payment intent or wallet operation from the backend.
2. Stripe SDK confirms the payment where applicable.
3. Backend records and exposes the authoritative transaction/booking/wallet result.
4. Client invalidates/refetches wallet, booking, and earnings data and shows the returned state.

Do not credit a wallet, extend a session, or mark a booking paid solely from client-side Stripe completion. The backend’s transaction handling and webhooks/verification are the authority. Withdrawal requests and payout preference changes are trainer-only operations.

### 4.6 Chat, notifications, media, and support

- Chat provides conversations, messages, media, groups, reactions, scheduling, archival, and offline queueing in mobile. Mobile additionally implements NaCl-based per-user encryption helpers; backend stores/delivers the product message payloads and Socket.IO events.
- Notification delivery combines backend records, Socket.IO, web push/Expo push registration, and in-app notification preferences.
- Media paths use backend upload/signing endpoints (`/common`) and backend-managed metadata. File/video validation, access control, and cleanup must be enforced server-side.
- Contact-us and raised-concern workflows create backend-owned support tickets; support/admin users update their status via protected `/user` routes.

## 5. API ownership map

| Prefix | Owner | Typical responsibilities |
| --- | --- | --- |
| `/auth` | Auth module | registration, login, password and identity lifecycle |
| `/user` | User module | profile, social graph, ratings, trainers/users, KYC, bookings, support/concerns, notification settings |
| `/trainer` | Trainer module | trainer profile, slots, trainees, clips, money requests |
| `/trainee` | Trainee module | trainer discovery, booking, trainee profile, recent trainers |
| `/transaction` | Transaction module | payment intent lookup/creation and refunds |
| `/common` | Common module | uploads, signed upload URLs, clips, saved sessions, thumbnails, profile images |
| `/chat` | Chat module | conversations and messages |
| `/notifications` | Notifications module | notification list/status, browser subscription, push-token lifecycle |
| `/report` | Report module | trainer reports and report images |
| `/master` | Master module | client master data |
| `/admin` | Admin module | global commission configuration |

For every new endpoint, document: authenticated role(s), input schema, idempotency behavior, state transitions, response/error shape, socket side effects, and which client cache keys/screens it invalidates.

## 6. Operational guardrails

- Secrets and environment values stay outside repository documentation: mobile uses Expo public environment variables only for non-secret configuration; backend Stripe/database/push/email credentials remain server-only.
- Treat analytics/session recording and notification content as privacy-sensitive. The web app currently initializes OpenReplay and Clarity; confirm consent, masking, retention, and regional policy before production use.
- The backend currently configures permissive CORS in `src/app.ts`. Production deployment should use an explicit origin allowlist and an authenticated socket policy.
- Protect payment, withdrawal, KYC, refund, moderation, and support endpoints with server-side authorization and audit logs.
- Maintain a single environment matrix (local/staging/production) for mobile API URL, web API URL, Socket.IO host, Stripe keys, push credentials, and object-storage bucket.

## 7. Documentation maintenance checklist

When changing a feature, update the repository-specific document and this file if a cross-system contract changes. Verify:

1. API route, request/response, role, and errors are documented.
2. Mobile and web navigation/state transitions are documented.
3. Socket event producer, consumers, payload, and timeout/duplicate handling are documented.
4. Payment or booking state transition and idempotency behavior are documented.
5. New permissions, sensitive data, and background jobs are called out.
6. Happy path plus denial, offline, retry, cancellation, expiry, and recovery paths are covered.

## 8. CI, push prefs, and motion (NET-38 / NET-41)

| Command | When |
|---------|------|
| `npm run test:e2e:validate` | Every PR — Maestro critical-path map |
| `npm run test:phase4` | Every PR — payment unit regressions |
| `npm run store:preflight` | Every PR + before store builds |
| Maestro E2E workflow | Weekly / manual device smoke |

- Critical paths: `docs/qa-and-testing/MAESTRO_CRITICAL_PATHS.md`
- Store / EAS: `docs/store-and-release/STORE_RELEASE.md`, `eas.json` (`development` / `preview` / `production`)
- Push prefs parity: `docs/architecture-and-design/PUSH_PREFS_PARITY.md` (VAPID: backend `docs/VAPID_ROTATION.md`)
- Motion: `docs/ux-and-accessibility/UX_MOTION.md`

