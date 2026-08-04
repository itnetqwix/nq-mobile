/**
 * Shared live-lesson journey IDs (match backend journeyCanon + web liveLessonJourney).
 * Extends device-only LIVE_LESSON_QA_MATRIX with pre-call → post-call funnel steps.
 */
export const LIVE_LESSON_JOURNEY_IDS = [
  "LL-PRES-01",
  "LL-PRES-02",
  "LL-PRES-03",
  "LL-SCH-01",
  "LL-SCH-02",
  "LL-SCH-03",
  "LL-SCH-04",
  "LL-SCH-05",
  "LL-SCH-06",
  "LL-SCH-07",
  "LL-SCH-08",
  "LL-SCH-09",
  "LL-SCH-10",
  "LL-IN-01",
  "LL-IN-02",
  "LL-IN-03",
  "LL-IN-04",
  "LL-IN-05",
  "LL-IN-06",
  "LL-IN-07",
  "LL-IN-08",
  "LL-JOIN-01",
  "LL-JOIN-02",
  "LL-JOIN-03",
  "LL-JOIN-04",
  "LL-JOIN-05",
  "LL-LIVE-01",
  "LL-LIVE-02",
  "LL-LIVE-03",
  "LL-LIVE-04",
  "LL-LIVE-05",
  "LL-LIVE-06",
  "LL-LIVE-07",
  "LL-LIVE-08",
  "LL-LIVE-09",
  "LL-LIVE-10",
  "LL-LIVE-11",
  "LL-LIVE-12",
  "LL-LIVE-13",
  "LL-POST-01",
  "LL-POST-02",
  "LL-POST-03",
  "LL-POST-04",
  "LL-POST-05",
  "LL-POST-06",
] as const;

export type LiveLessonJourneyId = (typeof LIVE_LESSON_JOURNEY_IDS)[number];

export type MobileJourneyWire = {
  id: LiveLessonJourneyId;
  title: string;
  files: string[];
  must: (string | RegExp)[];
};

/** Mobile structural wires for the full live-lesson journey. */
export const LIVE_LESSON_MOBILE_WIRES: MobileJourneyWire[] = [
  {
    id: "LL-PRES-01",
    title: "Online availability route",
    files: ["src/config/apiRoutes.ts"],
    must: ["onlineAvailability", "online-availability"],
  },
  {
    id: "LL-PRES-02",
    title: "Instant eligibility route",
    files: ["src/config/apiRoutes.ts"],
    must: ["instantLessonEligibility", "eligibility"],
  },
  {
    id: "LL-PRES-03",
    title: "API routes present for presence",
    files: ["src/config/apiRoutes.ts"],
    must: ["onlineAvailability"],
  },
  {
    id: "LL-SCH-01",
    title: "Slots / schedule routes",
    files: ["src/config/apiRoutes.ts"],
    must: [/slot|schedule|available/i],
  },
  {
    id: "LL-SCH-02",
    title: "Hold scheduled",
    files: ["src/config/apiRoutes.ts"],
    must: ["holdScheduledSlot", "hold-scheduled-slot"],
  },
  {
    id: "LL-SCH-03",
    title: "Book session",
    files: ["src/config/apiRoutes.ts"],
    must: ["bookSession", "book-session"],
  },
  {
    id: "LL-SCH-04",
    title: "Book triggers server email",
    files: ["src/config/apiRoutes.ts"],
    must: ["bookSession"],
  },
  {
    id: "LL-SCH-05",
    title: "Trainer book side",
    files: ["src/config/apiRoutes.ts"],
    must: ["bookSession"],
  },
  {
    id: "LL-SCH-06",
    title: "Scheduled meetings list",
    files: ["src/config/apiRoutes.ts"],
    must: ["scheduledMeetings", "scheduled-meetings"],
  },
  {
    id: "LL-SCH-07",
    title: "Meetings surface for reminders",
    files: ["src/config/apiRoutes.ts"],
    must: ["scheduledMeetings"],
  },
  {
    id: "LL-SCH-08",
    title: "Update booked session",
    files: ["src/config/apiRoutes.ts"],
    must: [/update-booked|updateBooked|cancel/i],
  },
  {
    id: "LL-SCH-09",
    title: "Join readiness",
    files: ["src/config/apiRoutes.ts", "src/features/calling/sessionLiveApi.ts"],
    must: [/join|readiness/i],
  },
  {
    id: "LL-SCH-10",
    title: "Sessions list",
    files: ["src/config/apiRoutes.ts"],
    must: ["scheduledMeetings"],
  },
  {
    id: "LL-IN-01",
    title: "Eligibility",
    files: ["src/config/apiRoutes.ts"],
    must: ["instantLessonEligibility"],
  },
  {
    id: "LL-IN-02",
    title: "Book instant + wizard",
    files: [
      "src/config/apiRoutes.ts",
      "src/features/instant-lesson/booking-wizard/useInstantLessonBookingWizard.ts",
    ],
    must: ["bookInstantMeeting", "instant"],
  },
  {
    id: "LL-IN-03",
    title: "Incoming instant call",
    files: [
      "src/features/instant-lesson/components/InstantLessonIncomingCallOverlay.tsx",
      "src/features/instant-lesson/instantLessonIncomingNotifications.ts",
    ],
    must: [/instant|incoming|accept|decline/i],
  },
  {
    id: "LL-IN-04",
    title: "Accept route",
    files: ["src/config/apiRoutes.ts"],
    must: ["instantLessonAccept", "instant-lesson/accept"],
  },
  {
    id: "LL-IN-05",
    title: "Decline route",
    files: ["src/config/apiRoutes.ts"],
    must: ["instantLessonDecline", "instant-lesson/decline"],
  },
  {
    id: "LL-IN-06",
    title: "Trainee modal expired/declined",
    files: ["src/features/instant-lesson/InstantLessonTraineeModal.tsx"],
    must: [/instant|expire|decline|accept/i],
  },
  {
    id: "LL-IN-07",
    title: "Cancel instant",
    files: ["src/config/apiRoutes.ts"],
    must: ["cancelInstantLesson", "cancel-instant"],
  },
  {
    id: "LL-IN-08",
    title: "Instant context",
    files: ["src/features/instant-lesson/InstantLessonContext.tsx"],
    must: [/instant|phase|socket/i],
  },
  {
    id: "LL-JOIN-01",
    title: "Session live API",
    files: ["src/features/calling/sessionLiveApi.ts"],
    must: [/join|session/i],
  },
  {
    id: "LL-JOIN-02",
    title: "ICE via join readiness",
    files: ["src/features/calling/sessionLiveApi.ts"],
    must: [/ice|join|readiness/i],
  },
  {
    id: "LL-JOIN-03",
    title: "Native meeting entry",
    files: ["src/features/calling/screens/NativeMeetingScreen.tsx"],
    must: [/Meeting|slot|call/i],
  },
  {
    id: "LL-JOIN-04",
    title: "Meeting surface present",
    files: ["src/features/calling/meeting/MeetingSurface.tsx"],
    must: [/Meeting|stage|clip/i],
  },
  {
    id: "LL-JOIN-05",
    title: "Timer instant vs scheduled",
    files: [
      "src/features/calling/useLessonTimer.ts",
      "src/features/calling/lessonTimerLogic.ts",
    ],
    must: [/timer|instant|scheduled|booked/i],
  },
  {
    id: "LL-LIVE-01",
    title: "Dual live stage",
    files: [
      "src/features/calling/meeting/MeetingSurface.tsx",
      "src/features/calling/components/DualLiveStage.tsx",
    ],
    must: [/Live|stage|Meeting/i],
  },
  {
    id: "LL-LIVE-02",
    title: "Clip stage",
    files: ["src/features/calling/meeting/useMeetingClipStage.tsx"],
    must: [/clip/i],
  },
  {
    id: "LL-LIVE-03",
    title: "Clip seek sync",
    files: [
      "src/features/calling/useClipSync.ts",
      "src/features/calling/__tests__/clipSeekSync.test.ts",
    ],
    must: [/scrub|seek|sync/i],
  },
  {
    id: "LL-LIVE-04",
    title: "Annotation",
    files: [
      "src/features/calling/components/MeetingAnnotationToolbar.tsx",
      "src/features/calling/__tests__/annotationGate.test.ts",
    ],
    must: [/annotat/i],
  },
  {
    id: "LL-LIVE-05",
    title: "Screenshot capture",
    files: [
      "src/features/calling/useMeetingScreenshot.ts",
      "src/features/calling/captureLiveVideoFrame.ts",
    ],
    must: [/screenshot|capture|frame/i],
  },
  {
    id: "LL-LIVE-06",
    title: "Live notes",
    files: [
      "src/features/calling/components/MeetingLiveNotesPanel.tsx",
      "src/features/calling/components/MeetingTraineeNotesPanel.tsx",
    ],
    must: [/note/i],
  },
  {
    id: "LL-LIVE-07",
    title: "Timer logic tests",
    files: [
      "src/features/calling/lessonTimerLogic.ts",
      "src/features/calling/__tests__/lessonTimerLogic.test.ts",
    ],
    must: [/timer/i],
  },
  {
    id: "LL-LIVE-08",
    title: "Network outage matrix",
    files: [
      "src/features/calling/liveLessonQaMatrix.ts",
      "src/features/calling/hooks/useLessonNetworkOutagePause.ts",
    ],
    must: [/network|offline|disconnect|pause/i],
  },
  {
    id: "LL-LIVE-09",
    title: "Departure stay/end",
    files: [
      "src/features/calling/components/SessionDepartureModal.tsx",
      "src/features/calling/useSessionDeparture.ts",
    ],
    must: [/depart|stay|end/i],
  },
  {
    id: "LL-LIVE-10",
    title: "Early end reasons",
    files: ["src/features/calling/__tests__/earlyEndReasons.test.ts"],
    must: [/early|reason|end/i],
  },
  {
    id: "LL-LIVE-11",
    title: "Extension flow",
    files: [
      "src/config/apiRoutes.ts",
      "src/features/calling/__tests__/sessionExtensionFlowLogic.test.ts",
    ],
    must: ["sessionExtension", /extension/i],
  },
  {
    id: "LL-LIVE-12",
    title: "Extension routes",
    files: ["src/config/apiRoutes.ts"],
    must: ["session-extension"],
  },
  {
    id: "LL-LIVE-13",
    title: "Instant recording capture",
    files: [
      "src/features/calling/useInstantLessonRecording.ts",
      "src/features/calling/instantLessonRecordingCapture.ts",
    ],
    must: [/record/i],
  },
  {
    id: "LL-POST-01",
    title: "Post-call / session ended",
    files: [
      "src/features/calling/liveLessonPostCallLogic.ts",
      "src/features/calling/components/SessionEndedNoticeSheet.tsx",
    ],
    must: [/post|end|session/i],
  },
  {
    id: "LL-POST-02",
    title: "Rating route",
    files: ["src/config/apiRoutes.ts"],
    must: [/rating/i],
  },
  {
    id: "LL-POST-03",
    title: "Meetings remain after post",
    files: ["src/config/apiRoutes.ts"],
    must: ["scheduledMeetings"],
  },
  {
    id: "LL-POST-04",
    title: "Game plan PDF strategy",
    files: ["src/features/calling/__tests__/gamePlanPdfStrategy.test.ts"],
    must: [/pdf|game.?plan|report/i],
  },
  {
    id: "LL-POST-05",
    title: "Trainer wrap-up",
    files: [
      "src/features/calling/components/TrainerLessonWrapUpSheet.tsx",
      "src/features/calling/__tests__/liveLessonPostCallLogic.test.ts",
    ],
    must: [/wrap|post|recap/i],
  },
  {
    id: "LL-POST-06",
    title: "Wallet/pay routes still present",
    files: ["src/config/apiRoutes.ts"],
    must: [/wallet|balance|payment/i],
  },
];
