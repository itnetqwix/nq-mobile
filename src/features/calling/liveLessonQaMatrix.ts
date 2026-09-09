/**
 * Live lesson QA matrix — manual device checklist (Android + iOS).
 * Automated smoke: src/features/calling/__tests__/liveLessonQaMatrix.test.ts
 * Print checklist: npx tsx scripts/run-live-lesson-qa-matrix.ts
 */
export const LIVE_LESSON_QA_MATRIX = [
  { id: 1, scenario: "Trainer loses network <10s, returns", expected: "Partner sees reconnecting banner at once; clock never held; no PARTICIPANT_LEFT; media recovers" },
  { id: 2, scenario: "Trainer offline >10s but back before 45s", expected: "Timer paused open-ended at 10s, trainee sees coach-left banner; rejoin resumes the clock and no leave is ever confirmed" },
  { id: 3, scenario: "Trainee offline >10s", expected: "Timer paused for 30s grace from the 10s mark; coach sees paused-while-rejoining banner" },
  { id: 4, scenario: "Either role taps Leave lesson", expected: "Partner gets Stay/End lesson modal with timer policy copy" },
  { id: 5, scenario: "Partner chooses Stay in lesson", expected: "Trainer leave pauses timer; trainee leave pauses for the 30s grace" },
  { id: 6, scenario: "Partner chooses End lesson", expected: "endLessonEarly for both; post-call flow" },
  { id: 7, scenario: "Trainer rejoins after Stay", expected: "clearDepartureOnRejoin; dashboard rejoin UX" },
  { id: 8, scenario: "Trainer rejoin blocked (overlap)", expected: "SessionRejoinBlockedModal" },
  { id: 9, scenario: "Rejoin window expires", expected: "Trainee can report concern" },
  { id: 10, scenario: "Booked window ends while partner stayed", expected: "Auto-end at booked end" },
  { id: 11, scenario: "Extension while coach disconnected", expected: "ExtensionWaitingForCoachModal" },
  { id: 12, scenario: "Extension payment + disconnect", expected: "Idempotent server state" },
  { id: 13, scenario: "Socket reconnect_failed", expected: "ReconnectFailedOverlay" },
  { id: 14, scenario: "Second device takes call slot", expected: "CallSlotTakenOverModal" },
  { id: 15, scenario: "ICE/WebRTC drop", expected: "recoverConnection / partner toast" },
  { id: 16, scenario: "Trainee initiates departure", expected: "Symmetric stay/end flow" },
  { id: 17, scenario: "Instant vs scheduled session", expected: "Join policy + timer source verified" },
  { id: 18, scenario: "Extension rejected at timer 0", expected: "Explicit rejection surfaced" },
  {
    id: 19,
    scenario: "Rejoin while partner is still in-call",
    expected:
      "Partner receives the relayed join and reconnects media within seconds; no duplicate peer-joined toast (client dedupes peerId)",
  },
  {
    id: 20,
    scenario: "Annotate on unlocked dual-clip",
    expected: "Both panes visible; pane switcher changes stroke target only",
  },
  {
    id: 21,
    scenario: "Trainer scrubs locked dual-clip",
    expected: "Trainee video + slim progress bar follow within ~100ms",
  },
  {
    id: 22,
    scenario: "Screenshot dual-clip with annotations",
    expected: "Full-brightness frame from clip thumbnails; annotations burned in",
  },
  {
    id: 23,
    scenario: "Screenshot live lesson (no clips)",
    expected: "RTC capture host used; frame not blank white",
  },
  {
    id: 24,
    scenario: "Initiator ends then partner End",
    expected: "Both reach post-call (trainer recap / trainee ratings)",
  },
  {
    id: 25,
    scenario: "Initiator ends then partner Stay",
    expected: "Initiator sees paused state; no post-call until booked end",
  },
  {
    id: 26,
    scenario: "Missed SESSION_DEPARTURE_PROMPT",
    expected: "Status poll on AppState active shows SessionDepartureModal",
  },
  {
    id: 27,
    scenario: "Timer vs clip buffer at lesson start",
    expected:
      "Clock stays waiting / shows countdown until both sides buffered; never running under Loading videos / Video Syncing at start; camera-only still starts after empty VIDEO_READY",
  },
  {
    id: 28,
    scenario: "Self + partner camera PIPs",
    expected:
      "Live: partner full-screen + self PIP; clip review: both PIPs visible on fair/slow; live-focus keeps the other camera in overlay PIP",
  },
] as const;
