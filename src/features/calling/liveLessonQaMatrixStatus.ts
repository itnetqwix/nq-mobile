/**
 * Coverage status for LIVE_LESSON_QA_MATRIX (26 scenarios).
 *
 * - code: mobile + backend wiring covered by automated smoke tests
 * - device: requires two physical devices (Android + iOS) — last phase checklist
 */
export type QaCoverageKind = "code" | "device";

export type QaMatrixStatusRow = {
  id: number;
  coverage: QaCoverageKind;
  mobile: string;
  backend: string;
};

export const LIVE_LESSON_QA_STATUS: QaMatrixStatusRow[] = [
  {
    id: 1,
    coverage: "device",
    mobile: "useCallForegroundRecovery, recoverConnection, useSessionPresence",
    backend: "LEAVE_CLOCK_HOLD_DELAY_MS 10s / LEAVE_CONFIRM_DELAY_MS 45s (90s native) — lessonDisconnectTimerPolicy.ts",
  },
  {
    id: 2,
    coverage: "device",
    mobile: "useSessionPresence coach-left banner; timer pause via socket",
    backend: "confirmTrainerLeaveAfterGrace → pauseLessonTimer",
  },
  {
    id: 3,
    coverage: "device",
    mobile: "trainee-disconnect banner (timer still running)",
    backend: "finalizeLessonParticipantDisconnect trainee → no pauseLessonTimer",
  },
  {
    id: 4,
    coverage: "code",
    mobile: "confirmExit → initiateSessionDeparture → SessionDepartureModal",
    backend: "initiateSessionDeparture + SESSION_DEPARTURE_PROMPT emit",
  },
  {
    id: 5,
    coverage: "code",
    mobile: "departure.respond(false) + asymmetric timer hints",
    backend: "respondSessionDeparture stay; pause only if trainer left",
  },
  {
    id: 6,
    coverage: "code",
    mobile: "onPartnerAcceptedEnd → openPostCallFlow",
    backend: "acceptEnd → endLessonEarly",
  },
  {
    id: 7,
    coverage: "device",
    mobile: "LiveLessonDashboardBanners + SessionRejoinReminderBanner; skip-lobby rejoin",
    backend: "clearDepartureOnRejoin in lessonCallJoinHandler",
  },
  {
    id: 8,
    coverage: "device",
    mobile: "SessionRejoinBlockedModal via join_code departure_rejoin_blocked",
    backend: "validateDepartedPartyRejoin + booking conflict checks",
  },
  {
    id: 9,
    coverage: "code",
    mobile: "departure.raiseConcern() when showConcernButton",
    backend: "canRaiseConcern after rejoinDeadline; raiseSessionDepartureConcern",
  },
  {
    id: 10,
    coverage: "device",
    mobile: "shouldDeferPostCallOnLessonEnd + useSessionDeparture booked-end poll",
    backend: "scheduleBookedWindowEndIfNeeded → completeSessionAtBookedWindowEnd",
  },
  {
    id: 11,
    coverage: "code",
    mobile: "ExtensionWaitingForCoachModal when trainer offline",
    backend: "extension pending while trainer disconnected (timer still running)",
  },
  {
    id: 12,
    coverage: "device",
    mobile: "pendingFromSync rehydrate + useCallForegroundRecovery",
    backend: "withIdempotency on all extension POSTs",
  },
  {
    id: 13,
    coverage: "device",
    mobile: "ReconnectFailedOverlay on socket reconnect_failed",
    backend: "socket.io reconnect_failed event (client-side threshold)",
  },
  {
    id: 14,
    coverage: "code",
    mobile: "CallSlotTakenOverModal + onSlotTakenOver",
    backend: "lessonCallSlotStore claim / takeover",
  },
  {
    id: 15,
    coverage: "device",
    mobile: "recoverConnection + NativeCallEngine.reconnectPeer",
    backend: "ON_CALL_JOIN relay + ICE refresh via join-readiness",
  },
  {
    id: 16,
    coverage: "code",
    mobile: "Leave lesson hangup + End lesson after partner confirm (lessonExitCopy)",
    backend: "initiateSessionDeparture symmetric by role",
  },
  {
    id: 17,
    coverage: "device",
    mobile: "TimeRemaining variant instant|scheduled; joinReadiness is_instant",
    backend: "computeJoinPolicy instant_phase + timer snapshot in join-readiness",
  },
  {
    id: 18,
    coverage: "device",
    mobile: "SessionExtensionModal rejection copy; useLessonTimer LESSON_TIME_RESUMED",
    backend: "respond reject → resumeLessonTimer(extension_rejected)",
  },
  {
    id: 19,
    coverage: "device",
    mobile: "CallContext suppresses peer-joined on reason=reconnect",
    backend: "ON_CALL_JOIN rejoin does not re-emit spurious room events",
  },
  {
    id: 20,
    coverage: "device",
    mobile: "unlockedAnnotPane + dualClip annotation toolbar",
    backend: "stroke relay on session room (webrtcRelayHandlers)",
  },
  {
    id: 21,
    coverage: "device",
    mobile: "clipSeekSync 80ms trainer / 100ms trainee debounce",
    backend: "clip scrub socket relay",
  },
  {
    id: 22,
    coverage: "device",
    mobile: "AnnotationBurnInHost + clip thumbnail screenshot sources",
    backend: "session screenshot upload APIs",
  },
  {
    id: 23,
    coverage: "device",
    mobile: "LiveVideoCaptureHost + captureLiveFrameForScreenshot",
    backend: "N/A (client capture)",
  },
  {
    id: 24,
    coverage: "device",
    mobile: "openPostCallFlow: trainee ratings + trainer wrap-up (game plan) → rating → Done → Game Plans for both",
    backend: "endLessonEarly for both participants",
  },
  {
    id: 25,
    coverage: "device",
    mobile: "timer-policy Stay banners + ratingAlreadyDone handoff shrink",
    backend: "trainer leave pauses timer; trainee leave keeps timer; stayed until booked end",
  },
  {
    id: 26,
    coverage: "code",
    mobile: "useSessionDeparture AppState + 4s poll → recoverPendingPrompt",
    backend: "GET session-departure-status returns pendingForUserId",
  },
];

export function qaRowsPendingDevicePass(): QaMatrixStatusRow[] {
  return LIVE_LESSON_QA_STATUS.filter((r) => r.coverage === "device");
}

export function qaRowsWithCodeCoverage(): QaMatrixStatusRow[] {
  return LIVE_LESSON_QA_STATUS.filter((r) => r.coverage === "code");
}
