# Live lesson UX — phased rollout (mobile + backend)

Use this checklist when verifying releases. Network adaptation is tracked separately.

## Phase 0 — P0 (lesson blockers)

| Item | Status | Notes |
|------|--------|--------|
| Unified post-call (timer end = manual end) | Done | `openPostCallFlow()` on `lessonTimer.status === "ended"` |
| Recap send → game plan / ratings | Done | `onSent` → `continueAfterRecap()` |
| Call-slot / join-readiness headers | Done | `X-NQ-Auth-Session-Id` + `X-NQ-Device-Id` on REST; backend fallbacks |
| Instant recording | Done | Audio + stage MP4 mux upload; `INSTANT_RECORDING_CAPTURE_ENABLED` |
| Native app lesson notice (precall) | Done | `lesson_client_requirement` + lobby copy |

## Phase 1 — P1 (important UX)

| Item | Status | Notes |
|------|--------|--------|
| Trainee live notes (read-only) | Done | `MeetingTraineeNotesPanel` |
| Persistent extend CTA | Done | Timer toolbar when `extension_preview.allowed` |
| Time warnings (trainer vs trainee copy) | Done | `SessionTimeWarningModal.audience` |
| Instant trainer timer Start/Stop | Done | `showCoachControls={isTrainer}` |
| Game plan pill → locker | Done | `navigateToMyLocker()` |
| Slot taken over modal | Done | `CallSlotTakenOverModal` + `onSlotTakenOver` |
| Rejoin slot check | Done | `MeetingRouter` + `fetchLessonCallSlotStatus` |
| Handoff rebook / retry / trainer rows | Done | `navigateToBookTrainer`, game plan stat |
| Timer pause hints | Done | extension, disconnect, `network_outage` reason |
| Trainee mid-lesson clips | Done | See `CLIPS_PHASES.md` |

## Phase 2 — P2 (polish)

| Item | Status | Notes |
|------|--------|--------|
| Extension 60/120 min | Done | `SessionExtensionModal` chips |
| Session unavailable CTA | Done | Go home on `!peer` |
| Precall “background dim” label | Done | Already honest in lobby |
| Recording consent | Done | Trainer Alert + trainee notice modal |
| `MeetingClipToolbar` | Deferred | Unused; tools on `TimeRemaining` |
| Peer joined modal vs toast | Done | Toast kept (documented in `MeetingPeerJoinedToast`) |

## Phase 3 — Backend

| Item | Status | Notes |
|------|--------|--------|
| Join-readiness header fallbacks | Done | `userController.getSessionJoinReadiness` |
| `LESSON_TIME_PAUSED.reason` | Done | From `LESSON_TIMER_PAUSE_REQUEST` body |
| Handoff summary (trainer game plan) | Done | Existing fields surfaced in UI |
| Drop handled in two beats: clock holds at 10s, leave confirms at 45s (90s native) | Done | `lessonDisconnectTimerPolicy.ts` |
| Extension payment idempotency | Done | Stable keys; HTTP dedup on all extension POSTs |
| Session recording m4a presign | Done | `format: "m4a"` on `addSessionRecording` |

## Epic order (shipped)

1. Extension payment idempotency
2. Trainee mid-lesson clips
3. Instant recording upload (audio MVP on mobile; web has full video)

## Mobile ↔ mobile (supported)

See `docs/CROSS_CLIENT_ANNOTATION_AND_RECORDING.md`.

- **Annotations:** `videoUv` with contain (clips) / cover (live); backend relays full stroke payload on `session:{id}` rooms.
- **Recording:** Audio + stage-frame mux → M4A/MP4 upload; backend `add-session-recording` + session-room recording socket relay.

Precall may show `mixed_client_warning` only when the **peer is on web** — not for mobile↔mobile.

## Deferred (not in current mobile matrix)

| Epic | Status | Notes |
|------|--------|--------|
| Web client in same native lesson | Deferred | `mixed_client_warning` in precall only when peer is on web |
| OS-level screen recording | Partial | iOS ReplayKit in-app for Plus+ via `startNativeLessonRecord`; Android still view-shot until MediaProjection. Third-party OS record remains blocked. |
| PiP multi-tile composite | Deferred | Coach + trainee composite in PiP window |
| `MeetingClipToolbar` | Deferred | Tools live on `TimeRemaining` toolbar |

## Edge-case QA coverage (automated smoke)

| QA IDs | Area | Mobile wiring |
|--------|------|----------------|
| 4–6, 9, 16, 26 | Departure symmetry | `useSessionDeparture`, `SessionDepartureModal`, concern CTA, AppState poll |
| 7–8, 14 | Rejoin / slot | `MeetingRouter`, `CallRejoinBanner`, `LiveLessonDashboardBanners`, `CallSlotTakenOverModal` |
| 1–3, 13, 15, 19 | Network / media | `useLessonNetworkOutagePause`, `ReconnectFailedOverlay`, `CallContext` reconnect dedupe |
| 20–23 | Clips / screenshots | `clipSeekSync`, `LiveVideoCaptureHost`, `AnnotationBurnInHost` |
| 11–12 | Extension payments | `payAndConfirm` wallet/card/mixed + `pendingFromSync` rehydrate |

Run: `npm test -- liveLessonEdgeCoverage liveLessonArchitecture liveLessonPostCallLogic`

Manual device pass still required for WebRTC timing, Stripe sheet, and two-device departure flows.

## Full QA matrix (26 scenarios)

| ID | Coverage | Scenario | Mobile | Backend |
|----|----------|----------|--------|---------|
| 1 | **device** | Trainer network <10s | recoverConnection, foreground recovery | clock never held |
| 2 | **device** | Trainer offline >10s | presence banner | clock held; leave only at `LEAVE_CONFIRM_DELAY_MS` |
| 3 | **device** | Trainee offline >10s | presence banner | 30s grace from the hold, then clock runs |
| 4 | code | Trainer End call | `SessionDepartureModal` | `initiateSessionDeparture` |
| 5 | code | Partner Stay | `departure.respond(false)` | pause + `STAYED` |
| 6 | code | Partner End | `openPostCallFlow` | `endLessonEarly` |
| 7 | **device** | Rejoin after Stay | `LiveLessonDashboardBanners` | `clearDepartureOnRejoin` |
| 8 | **device** | Rejoin blocked | `SessionRejoinBlockedModal` | `validateDepartedPartyRejoin` |
| 9 | code | Rejoin window expires | `raiseConcern` | `canRaiseConcern` |
| 10 | **device** | Booked end while stayed | booked-end poll | `scheduleBookedWindowEndIfNeeded` |
| 11 | code | Extension coach offline | `ExtensionWaitingForCoachModal` | extension pending |
| 12 | **device** | Extension payment + disconnect | `pendingFromSync` | idempotency keys |
| 13 | **device** | Socket reconnect_failed | `ReconnectFailedOverlay` | client reconnect threshold |
| 14 | code | Call slot takeover | `CallSlotTakenOverModal` | `lessonCallSlotStore` |
| 15 | **device** | ICE/WebRTC drop | `recoverConnection` | ICE refresh in join-readiness |
| 16 | code | Trainee initiates departure | symmetric `confirmExit` | symmetric initiate |
| 17 | **device** | Instant vs scheduled | `TimeRemaining` variant | `computeJoinPolicy` |
| 18 | **device** | Extension rejected at 0 | rejection copy + `LESSON_TIME_RESUMED` | `resumeLessonTimer` |
| 19 | **device** | ICE reconnect in-call | reconnect dedupe in `CallContext` | join relay |
| 20 | **device** | Dual-clip annotate | `unlockedAnnotPane` | stroke relay |
| 21 | **device** | Locked scrub sync | `clipSeekSync` | scrub socket |
| 22 | **device** | Screenshot dual-clip | `AnnotationBurnInHost` | upload APIs |
| 23 | **device** | Screenshot live | `LiveVideoCaptureHost` | N/A |
| 24 | **device** | Initiator end → partner End | recap + ratings | `endLessonEarly` |
| 25 | **device** | Initiator end → partner Stay | skip-wait gate + dashboard | booked-end timer |
| 26 | code | Missed departure prompt | AppState poll | GET departure-status |

Print remaining checklist: `npx tsx scripts/run-live-lesson-qa-matrix.ts`

Backend departure tests: `npm test -- sessionDepartureService` (in nq-backend-main).

## Phil #3 — booking → save smoke (manual E2E)

Automated journey suites cover structural wires. **Device / mixed-client rows stay human.** Run this spine after webcam + center-only recording changes:

| # | Step | Pass criteria |
|---|------|----------------|
| 1 | Book instant (web or app) → both join | Join readiness OK; media LiveKit or P2P; timer/policy correct |
| 2 | Default live layout | Partner full + self PiP; speaking ring on the talker only |
| 3 | Focus each cam | Focused cam center; other stays in overlay PiP |
| 4 | Play clips → live focus again | Clips center with cam PiPs; re-focus returns webcam center |
| 5 | Record through lesson → end | LiveKit egress (or legacy take) lands in locker |
| 6 | Open locker take | Center-only: no dual-cam strip / side PiPs in the saved video |
| 7 | Mixed web + mobile (if devices) | Same layout sync + shared clock after both ready |

**Automations already green (Node 22 on this machine):**

- mobile: `liveLessonJourney`, `liveLessonQaMatrix`, `centerOnlyCapture`, `liveWebcamPipDefault`, `speakingLevels`, `recordingNeverBlocksLesson`
- web: `npm run test:qa:live-lesson`, LessonStageRecorder / compose / livePip / speaking selfchecks
- backend: `npm run test:live-lesson-contract`

Do **not** flip `coverage: "device"` matrix rows to `code` without a human pass.
