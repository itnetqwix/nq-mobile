import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigation } from "@react-navigation/native";
import {
  activateKeepAwakeAsync,
  deactivateKeepAwake,
} from "expo-keep-awake";
import { useMeetingAnnotationStore } from "../../../stores/meetingAnnotationStore";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import {
  ACTION_BAR_HEIGHT,
  ANNOTATION_TOOLBAR_HEIGHT,
  useMeetingChromeInsets,
} from "../useMeetingChromeInsets";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "../../auth/context/AuthContext";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useSocket } from "../../socket/SocketContext";
import { queryKeys } from "../../../lib/queryKeys";
import { invalidateSessions } from "../../../lib/queryInvalidation";
import { MeetingJoinBanner } from "../components/MeetingJoinBanner";
import {
  navigateToMyLocker,
} from "../../../navigation/navigationRef";
import { openHomeStackScreen } from "../../../navigation/openShellSurface";
import { GamePlanStatusPill } from "../components/GamePlanStatusPill";
import { useLessonLiveState } from "../hooks/useLessonLiveState";
import { useLessonVideoReadiness } from "../hooks/useLessonVideoReadiness";
import {
  BOOKING_SOCKET_EVENTS,
  INSTANT_LESSON_SOCKET_EVENTS,
  LESSON_SESSION_PHASE,
} from "../../../lib/sessions/sessionContract";
import { buildClipStallBanner, buildReadinessBanner } from "../lib/meetingBanner";
import { clipsMayLagMessage } from "../lessonNetworkTier";
import {
  clampSeekToBufferedEnd,
  REMOTE_SEEK_BUFFER_HEADROOM_SECONDS,
  shouldMarkPaneBufferedReady,
} from "../lessonVideoReadyUtils";
import { computeTimerBufferElapsed } from "../lessonTimerLogic";
import {
  fetchSessionJoinReadiness,
} from "../sessionLiveApi";
import { getClipPlaybackUrl } from "../../../lib/clipMediaUrl";
import { prewarmBookingClipUrls } from "../clipScrubLocalCache";
import {
  clipIdOf,
  playableBookingClips,
  resolveClipPlayback,
} from "../clipSyncUtils";
import {
  useAnnotationSync,
  type AnnotationStroke,
} from "../annotation";

import { useCall } from "../CallContext";
import { CALL_EVENTS } from "../callEvents";
import { useSpeakingLevels } from "../useSpeakingLevels";
import {
  registerActiveCall,
  unregisterActiveCall,
} from "../activeCallRegistry";
import { useLessonTimer, type LessonTimerStatus } from "../useLessonTimer";
import { annotationUnlocked } from "../annotationGate";
import { useAudioRoute } from "../useAudioRoute";
import { useClipSync } from "../useClipSync";
import {
  resolveLockedTimelineProgress,
  shouldDebounceTraineeSeek,
  TRAINEE_SEEK_DEBOUNCE_MS,
} from "../clipSeekSync";
import {
  NOTIFICATION_TITLES,
  NOTIFICATION_TYPES,
  useNotifications,
} from "../../notifications/NotificationContext";

import {
  DraggableVideoPip,
} from "../components/DraggableVideoPip";
import { useVideoPipLayout } from "../useVideoPipLayout";
import { useMeetingLayout } from "../useMeetingLayout";
import { useNativeMeetingPip } from "../hooks/useNativeMeetingPip";
import { setLiveLessonCrashContext } from "../liveLessonCrashContext";
import { MeetingIosPipHost } from "../components/MeetingIosPipHost";
import { RemoteVideoStateContext } from "../components/RemoteVideoStateContext";
import { useCallForegroundRecovery } from "../hooks/useCallForegroundRecovery";
import { useCallDegradation } from "../hooks/useCallDegradation";
import { useCallQualityReporter } from "../hooks/useCallQualityReporter";
import { useCallQualitySocketReporter } from "../hooks/useCallQualitySocketReporter";
import { useAdaptiveLessonNetwork } from "../hooks/useAdaptiveLessonNetwork";
import { useLessonNetworkOutagePause } from "../hooks/useLessonNetworkOutagePause";
import { LESSON_NETWORK_TIER_CONFIG } from "../lessonNetworkTier";
import { streamOffHintForTile } from "../meetingStreamLabels";
import { useNetworkOnline } from "../../../lib/networkStatusStore";
import { useInCallPermissions } from "../hooks/useInCallPermissions";
import { ReconnectFailedOverlay } from "../components/ReconnectFailedOverlay";
import {
  confirmViewerRated,
  stashPendingSessionRating,
} from "../postSessionRatingStore";
import { stashDepartedStaySession } from "../departedStaySessionStore";
import { setLastInterruptedSession } from "../callRejoinStore";
import { ClipMiniPip } from "../components/ClipMiniPip";
import { MeetingPeerJoinedToast } from "../components/MeetingPeerJoinedToast";
import { NetworkLessonBanner } from "../components/NetworkLessonBanner";
import { SessionEndedNoticeSheet } from "../components/SessionEndedNoticeSheet";
import { RecordingUpgradeSheet } from "../components/RecordingUpgradeSheet";
import { AudioRouteSheet } from "../components/AudioRouteSheet";
import type { ContentRect } from "../annotationCoords";
import { DualVideoStrip } from "../components/DualVideoStrip";
import { useInstantLessonRecording } from "../useInstantLessonRecording";
import {
  isScreenCaptured,
  setLessonCaptureSecureDesired,
  subscribeScreenCaptureChanged,
} from "netqwix-meeting-native";
import { persistTraineeClipsOnBooking } from "../traineeMidLessonClips";
import type { ClipRow } from "../../instant-lesson/instantLessonClipsApi";
import { useSessionPresence } from "../useSessionPresence";
import { useLiveLessonUxState } from "../useLiveLessonUxState";
import { meetingTheme } from "../meetingTheme";
import { useSessionExtensionFlow } from "../useSessionExtensionFlow";
import {
  shouldDeferPostCallOnLessonEnd,
  shouldShowInMeetingRejoinBlocked,
  shouldSuppressReadinessBanner,
} from "../liveLessonPostCallLogic";
import {
  MeetingErrorBanner,
  MeetingInitiatorWaitingOverlay,
  MeetingPartnerStayedBanner,
  MeetingWaitingAfterDeclineBanner,
} from "./MeetingInlineBanners";
import { MeetingChrome } from "./MeetingChrome";
import { useMeetingScreenshotGlue } from "./useMeetingScreenshotGlue";
import { useMeetingScreenshotPresence } from "../hooks/useMeetingScreenshotPresence";
import type { TrainerOverflowAction } from "../components/MeetingTrainerOverflowMenu";
import { MeetingSessionModals } from "./MeetingSessionModals";
import { useMeetingMediaReplay } from "./useMeetingMediaReplay";
import { useMeetingClipSelection } from "./useMeetingClipSelection";
import { useMeetingMediaHydration } from "./useMeetingMediaHydration";
import { CLIP_EVENTS } from "../clipEvents";
import { useMeetingAnnotationController } from "./useMeetingAnnotationController";
import { MeetingStatusOverlays } from "./MeetingStatusOverlays";
import { MeetingVideoOverlays, MeetingCaptureVideoOverlays } from "./MeetingVideoOverlays";
import { MeetingEndOverlays } from "./MeetingEndOverlays";
import { meetingSurfaceStyles } from "./MeetingSurface.styles";
import { buildMeetingClipAnnotationStageProps } from "./meetingClipAnnotationStageProps";
import { MeetingClipAnnotationStage } from "./MeetingClipAnnotationStage";
import { useMeetingClipStage } from "./useMeetingClipStage";
import { useMeetingPipControllers } from "./useMeetingPipControllers";
import { useMeetingPostCallFlow } from "./useMeetingPostCallFlow";
import { runLeaveThenRecordingFinalize } from "../recordingFinalizeOnExit";
import { useMeetingTimeWarnings } from "./useMeetingTimeWarnings";
import { type SessionRow } from "./useSessionLookup";

/** Same threshold as web's recovery ladder give-up. */
const MEDIA_REJOIN_AFTER_MS = 45_000;

export function MeetingSurface({
  lessonId,
  session,
  isTrainer,
  accountType,
  onExit,
  onRejoinLesson,
  onPostCallFlowStart,
  onDepartureInitiated,
  peerEndedCall = false,
  myId,
  peerId,
  peerDisplayName,
}: {
  lessonId: string;
  session: SessionRow | null;
  isTrainer: boolean;
  accountType: string | null;
  onExit: () => void;
  onRejoinLesson: () => void;
  onPostCallFlowStart: () => void;
  /** Parent sets awaiting-departure ref so engine teardown does not navigate home. */
  onDepartureInitiated?: () => void;
  /**
   * Flips to `true` when the remote peer explicitly presses "End call".
   */
  peerEndedCall?: boolean;
  myId: string;
  peerId: string;
  peerDisplayName: string;
}) {
  const navigation = useNavigation<any>();
  const { user: authUser } = useAuth();
  const { t } = useAppTranslation();
  const audioRoute = useAudioRoute();

  const { data: joinReadiness } = useQuery({
    queryKey: queryKeys.sessions.joinReadiness(lessonId),
    queryFn: () => fetchSessionJoinReadiness(lessonId),
    staleTime: 60_000,
  });

  const sessionBookingClips = useMemo(
    () => playableBookingClips(session, joinReadiness?.clips),
    [session, joinReadiness?.clips]
  );

  // Do not wait for LESSON_STATE_SYNC — start disk cache as soon as clips are known.
  useEffect(() => {
    if (sessionBookingClips.length === 0) return;
    prewarmBookingClipUrls(
      sessionBookingClips.map((c) => getClipPlaybackUrl(c)),
      2
    );
  }, [sessionBookingClips]);

  const { width: winW, height: winH } = useWindowDimensions();
  const {
    localStream,
    remoteStream,
    bothJoined,
    peerJoined,
    partnerDisconnected,
    micEnabled,
    cameraEnabled,
    remoteMicMuted,
    remoteCameraOff,
    localCameraOffReason,
    remoteCameraOffReason,
    userCameraOffIntent,
    setCameraPausedForNetwork,
    setNetworkAdaptation,
    markPartnerCameraNetworkPaused,
    toggleCamera,
    ensureMicOn,
    status,
    endCall,
    recoverConnection,
    getNetworkStats,
    lastError,
    lastErrorCanRetry,
    clearLastError,
    retryEngine,
    joinDeniedCanTakeOver,
    requestCallTakeover,
    speakingLevels: engineSpeakingLevels,
  } = useCall();

  const speakingLevels = useSpeakingLevels({
    localStream,
    remoteStream,
    micEnabled,
    remoteMicMuted,
    engineLevels: engineSpeakingLevels,
  });

  useEffect(() => {
    registerActiveCall({ sessionId: lessonId, onForceEnd: endCall });
    setLastInterruptedSession(null);
    return () => unregisterActiveCall(lessonId);
  }, [lessonId, endCall]);

  // Keep the phone screen on for the whole live lesson (and post-call wrap-up).
  useEffect(() => {
    const tag = `live-lesson:${lessonId}`;
    void activateKeepAwakeAsync(tag);
    return () => {
      deactivateKeepAwake(tag);
    };
  }, [lessonId]);

  const { socket, reconnectFailed } = useSocket();

  const presence = useSessionPresence({
    socket,
    sessionId: lessonId,
    peerId,
    isTrainer,
    peerDisplayName,
    mediaPartnerJoined: bothJoined || !!peerJoined,
    lessonActive: bothJoined || !!peerJoined,
  });

  /** Socket presence when synced; otherwise fall back to WebRTC join signals. */
  const partnerInSession =
    presence.trainerConnected != null && presence.traineeConnected != null
      ? presence.partnerConnected || partnerDisconnected
      : bothJoined || !!peerJoined;
  const networkOnline = useNetworkOnline();
  const [mediaStuck, setMediaStuck] = useState(false);
  useEffect(() => {
    if (status !== "reconnecting") {
      setMediaStuck(false);
      return;
    }
    const timer = setTimeout(() => setMediaStuck(true), MEDIA_REJOIN_AFTER_MS);
    return () => clearTimeout(timer);
  }, [status]);
  // Only offer Rejoin when the partner is still here and we're online — otherwise it's their drop or ours to wait out.
  const showReconnectFailed = reconnectFailed || (mediaStuck && partnerInSession && networkOnline);
  const { pushLocalToast } = useNotifications();
  const [audioSheetOpen, setAudioSheetOpen] = useState(false);
  const openAudioOutputPicker = useCallback(() => setAudioSheetOpen(true), []);

  /** Small client-side unlock once backend marks the lesson LIVE (after
   *  VIDEO_READY + 10s countdown). Until then keep timerBufferElapsed false. */
  const [timerBufferElapsed, setTimerBufferElapsed] = useState(false);

  /** Web parity: timer only after both parties are present with media. */
  const bothInLesson = useMemo(() => {
    const mediaReady =
      bothJoined ||
      !!peerJoined ||
      (!!remoteStream && (status === "connected" || status === "connecting"));
    if (!mediaReady) return false;
    const hasPresenceSync =
      presence.trainerConnected != null && presence.traineeConnected != null;
    if (hasPresenceSync) {
      return (
        presence.trainerConnected === true &&
        presence.traineeConnected === true &&
        (presence.partnerConnected || partnerDisconnected)
      );
    }
    return !!bothJoined || !!peerJoined;
  }, [
    bothJoined,
    peerJoined,
    remoteStream,
    status,
    presence.trainerConnected,
    presence.traineeConnected,
    presence.partnerConnected,
    partnerDisconnected,
  ]);

  const bothUsersForTimer = bothInLesson;

  const timerSession = useMemo(
    () =>
      session
        ? {
            ...session,
            is_instant: session.is_instant ?? joinReadiness?.is_instant,
            duration_minutes:
              session.duration_minutes ??
              joinReadiness?.duration_minutes ??
              undefined,
          }
        : joinReadiness
          ? {
              is_instant: joinReadiness.is_instant,
              duration_minutes: joinReadiness.duration_minutes ?? undefined,
            }
          : null,
    [session, joinReadiness]
  );

  const initialTimerFromReadiness = useMemo(() => {
    const snap = joinReadiness?.timer;
    if (!snap || typeof snap.remainingSeconds !== "number") return null;
    const snapStatus = String(snap.status || "").toLowerCase();
    const status: LessonTimerStatus =
      snapStatus === "running" ||
      snapStatus === "paused" ||
      snapStatus === "ended" ||
      snapStatus === "waiting"
        ? snapStatus
        : "waiting";
    return {
      remainingSeconds: Math.max(0, Math.floor(snap.remainingSeconds)),
      status,
    };
  }, [joinReadiness?.timer]);

  /** Re-announce join + refresh presence when partner/video is slow to connect. */
  const bothJoinedRef = useRef(bothJoined);
  const remoteStreamRef = useRef(remoteStream);
  const statusRef = useRef(status);
  const lastMediaRecoverAtRef = useRef(0);
  bothJoinedRef.current = bothJoined;
  remoteStreamRef.current = remoteStream;
  statusRef.current = status;

  useEffect(() => {
    const delayMs = 20_000;
    const timer = setTimeout(() => {
      if (bothJoinedRef.current && remoteStreamRef.current) return;
      const st = statusRef.current;
      if (st === "failed" || st === "ended" || st === "idle" || st === "preparing") return;
      const now = Date.now();
      if (now - lastMediaRecoverAtRef.current < 25_000) return;
      lastMediaRecoverAtRef.current = now;
      recoverConnection();
      socket?.emit("LESSON_STATE_REQUEST", { sessionId: lessonId });
    }, delayMs);
    return () => clearTimeout(timer);
  }, [lessonId, partnerInSession, recoverConnection, socket]);

  const lessonTimer = useLessonTimer({
    socket,
    sessionId: lessonId,
    bothUsersJoined: bothInLesson,
    timerBufferElapsed,
    accountType,
    session: timerSession,
    initialTimer: initialTimerFromReadiness,
  });

  const lessonLive = useLessonLiveState(lessonId, isTrainer);

  const inCallPerms = useInCallPermissions(
    partnerInSession || bothJoined || !!peerJoined
  );

  /** Two-party paid extension flow. Single hook drives both the trainee
   *  picker/payment modal and the trainer accept/reject modal — the relevant
   *  modal opens itself based on `flow.state.phase`. */
  const extensionFlow = useSessionExtensionFlow({
    socket,
    sessionId: lessonId,
    isTrainer,
    myUserId: String(myId),
    pendingFromSync: lessonTimer.pendingExtensionRequest,
  });
  const extensionResetRef = useRef(extensionFlow.reset);
  extensionResetRef.current = extensionFlow.reset;

  const {
    traineeExtendOpen,
    setTraineeExtendOpen,
    activeWarning,
    setActiveWarning,
    setEscrowMilestone,
    extensionUiBlocking,
    timeWarningVisible,
    onTimerCrossThreshold,
  } = useMeetingTimeWarnings({
    isTrainer,
    extensionPhase: extensionFlow.state.phase,
    peerDisplayName,
    pushLocalToast,
    socket,
    lessonId,
  });

  const queryClient = useQueryClient();

  const refreshSessionsAfterLessonEnd = useCallback(() => {
    invalidateSessions(queryClient);
    void queryClient.invalidateQueries({ queryKey: queryKeys.sessions.lookup(lessonId) });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.sessions.joinReadiness(lessonId),
    });
  }, [queryClient, lessonId]);

  const {
    handoffOpen,
    setHandoffOpen,
    handoffSummary,
    handoffLoading,
    wrapUpOpen,
    setWrapUpOpen,
    ratingDoneThisSession,
    setRatingDoneThisSession,
    gamePlanOpenedFromWrapUpRef,
    postCallFlowStartedRef,
    postCallFlowStarted,
    ratingsOpen,
    setRatingsOpen,
    awaitingPartnerEnd,
    setAwaitingPartnerEnd,
    partnerStayedAfterDeparture,
    setPartnerStayedAfterDeparture,
    rejoinBlockedDismissed,
    setRejoinBlockedDismissed,
    endedNotice,
    dismissEndedNotice,
    leaveReasonOpen,
    setLeaveReasonOpen,
    endPartnerReasonOpen,
    setEndPartnerReasonOpen,
    leaveBusy,
    submitLeaveReason,
    openHandoff,
    continueAfterWrapUp,
    openPostCallFlow,
    skipWaitingAndEnd,
    departure,
    initiatorCanSkipWaiting,
    confirmExit,
  } = useMeetingPostCallFlow({
    socket,
    lessonId,
    myId,
    isTrainer,
    peerEndedCall,
    lessonTimerStatus: lessonTimer.status,
    endCall,
    onPostCallFlowStart,
    onDepartureInitiated,
    pushLocalToast,
    refreshSessionsAfterLessonEnd,
    extensionReset: () => extensionResetRef.current?.(),
    onPartnerAcceptedEndExtra: () => setTraineeExtendOpen(false),
  });

  const networkAdaptive = useAdaptiveLessonNetwork({
    enabled:
      partnerInSession &&
      bothJoined &&
      !leaveBusy &&
      !postCallFlowStarted &&
      !awaitingPartnerEnd &&
      !leaveReasonOpen,
    online: networkOnline,
    cameraEnabled,
    userCameraOffIntent,
    setCameraPausedForNetwork,
    getNetworkStats,
    onTierChange: setNetworkAdaptation,
  });

  const networkTierConfig =
    LESSON_NETWORK_TIER_CONFIG[networkAdaptive.mode];

  const handlePeerClipsShared = useCallback(() => {
    pushLocalToast({
      title: "Enthusiast shared videos",
      description: "Review the videos your Enthusiast sent during the lesson.",
      type: NOTIFICATION_TYPES.TRANSCATIONAL,
      bookingInfo: { kind: "trainee_shared_clips" },
    });
  }, [pushLocalToast]);

  const clipSync = useClipSync({
    socket,
    fromUserId: myId,
    toUserId: peerId,
    sessionId: lessonId,
    isTrainer,
    networkTier: networkAdaptive.mode,
    onPeerClipsShared: isTrainer ? handlePeerClipsShared : undefined,
  });

  const softResyncAfterStallRef = useRef(clipSync.softResyncAfterStall);
  softResyncAfterStallRef.current = clipSync.softResyncAfterStall;

  const videoReadiness = useLessonVideoReadiness({
    socket,
    sessionId: lessonId,
    selectedClips: clipSync.selectedClips,
    bothInLesson: bothUsersForTimer,
    timerStatus: lessonTimer.status,
    expectSharedClips: sessionBookingClips.length > 0,
    onStallRecovered: () => softResyncAfterStallRef.current?.(),
  });

  useEffect(() => {
    const hasClips =
      clipSync.selectedClips.length > 0 || sessionBookingClips.length > 0;
    setTimerBufferElapsed(
      computeTimerBufferElapsed({
        clipsInteractive: videoReadiness.clipsInteractive,
        sessionPhaseLive:
          videoReadiness.sessionPhase === LESSON_SESSION_PHASE.LIVE,
        hasSharedClips: hasClips,
      })
    );
  }, [
    videoReadiness.clipsInteractive,
    videoReadiness.sessionPhase,
    clipSync.selectedClips.length,
    sessionBookingClips.length,
  ]);

  const clipPaneUrisEarly = useMemo(
    () =>
      clipSync.selectedClips
        .slice(0, 2)
        .map((c) => resolveClipPlayback(c).url)
        .filter((u): u is string => !!u),
    [clipSync.selectedClips]
  );
  const annotationTool = useMeetingAnnotationStore((s) => s.tool);
  const annotationColor = useMeetingAnnotationStore((s) => s.color);
  const annotationArmed = useMeetingAnnotationStore((s) => s.armed);
  const annotationToolbarOpen = useMeetingAnnotationStore((s) => s.toolbarOpen);
  const setAnnotationTool = useMeetingAnnotationStore((s) => s.setTool);
  const setAnnotationColor = useMeetingAnnotationStore((s) => s.setColor);
  const setAnnotationArmed = useMeetingAnnotationStore((s) => s.setArmed);
  const setAnnotationToolbarOpen = useMeetingAnnotationStore((s) => s.setToolbarOpen);
  const resetMeetingAnnotation = useMeetingAnnotationStore((s) => s.reset);

  const [measuredActionBarHeight, setMeasuredActionBarHeight] =
    useState(ACTION_BAR_HEIGHT);
  const [measuredAnnotationToolbarHeight, setMeasuredAnnotationToolbarHeight] =
    useState(ANNOTATION_TOOLBAR_HEIGHT);

  const hasClipStage =
    clipPaneUrisEarly.length > 0 &&
    (clipSync.selectedClips.length > 0 || Boolean(clipSync.activeClipId));
  const dualClipEarly = clipPaneUrisEarly.length >= 2;
  const lockedDualClipEarly = dualClipEarly && clipSync.lockMode;
  const dualUnlockedSplit =
    hasClipStage &&
    dualClipEarly &&
    !lockedDualClipEarly &&
    clipSync.clipFocusIndex == null;
  const dualStackedSplit =
    hasClipStage && dualClipEarly && clipSync.clipFocusIndex == null;
  const chrome = useMeetingChromeInsets({
    inClipMode: hasClipStage,
    inlineClipControls: hasClipStage,
    annotationToolbarOpen: isTrainer && annotationToolbarOpen,
    annotationToolbarHeight: measuredAnnotationToolbarHeight,
    dualInlineClipControls: dualClipEarly && hasClipStage && !lockedDualClipEarly,
    actionBarHeight: measuredActionBarHeight,
  });

  const meetingLayout = useMeetingLayout({
    socket,
    sessionId: lessonId,
    myId,
    peerId,
    isTrainer,
  });

  // Clip buffering only blocks marks that land on a clip — the live cameras
  // stay annotatable so the pen is never dead on a peer's tile.
  const drawUnlocked = annotationUnlocked({
    hasClipStage,
    inLiveFocus: meetingLayout.focusedStreamId != null,
    clipsInteractive: videoReadiness.clipsInteractive,
  });

  useEffect(() => {
    if (drawUnlocked) return;
    if (!annotationArmed) return;
    setAnnotationArmed(false);
    setAnnotationToolbarOpen(false);
  }, [drawUnlocked, annotationArmed, setAnnotationArmed, setAnnotationToolbarOpen]);

  const { iosPipHostEnabled } = useNativeMeetingPip({
    enabled: partnerInSession && !!remoteStream,
    preferRemote: true,
  });

  useCallForegroundRecovery({
    enabled: partnerInSession,
    socket,
    status,
    partnerDisconnected,
    recoverConnection,
    sessionId: lessonId,
  });

  useCallDegradation({
    enabled: partnerInSession,
    sessionId: lessonId,
    getNetworkStats,
    recoverConnection,
  });

  useCallQualityReporter({
    enabled: partnerInSession && bothJoined,
    sessionId: lessonId,
    getNetworkStats,
  });

  const partnerQualityLabel = useMemo(() => {
    const q = isTrainer
      ? lessonLive.liveState.quality.trainee
      : lessonLive.liveState.quality.trainer;
    return q?.label ?? null;
  }, [isTrainer, lessonLive.liveState.quality]);

  useLessonNetworkOutagePause({
    enabled: partnerInSession && isTrainer,
    isTrainer,
    socket,
    sessionId: lessonId,
    networkOnline,
    partnerDisconnected,
    timerStatus: lessonTimer.status,
  });

  const partnerWeak =
    (partnerQualityLabel ?? "").toLowerCase().includes("weak") ||
    (partnerQualityLabel ?? "").toLowerCase().includes("poor");

  useEffect(() => {
    markPartnerCameraNetworkPaused(partnerWeak);
  }, [markPartnerCameraNetworkPaused, partnerWeak, remoteCameraOff]);

  useCallQualitySocketReporter({
    enabled: partnerInSession && bothJoined,
    socket,
    sessionId: lessonId,
    role: isTrainer ? "trainer" : "trainee",
    getNetworkStats,
  });

  const [meetingBounds, setMeetingBounds] = useState<{
    width: number;
    height: number;
  } | null>(null);

  const pipLayout = useVideoPipLayout({
    isTrainer,
    hiddenVideos: clipSync.hiddenVideos,
    setVideoHidden: clipSync.setVideoHidden,
    bounds: meetingBounds,
    safeTop: chrome.insets.top,
    safeBottom: chrome.insets.bottom,
    pipReservedBottom: chrome.pipSafeBottom,
  });

  const { applyRemoteTiles, hideTile, restoreTile, updatePosition, isTileHidden } =
    pipLayout;
  const pipPositionPatch = useCallback(
    (pos: { x: number; y: number }, size?: { w: number; h: number }) => {
      if (!meetingBounds) {
        return { x: pos.x, y: pos.y, ...(size ?? {}) };
      }
      const { width, height } = meetingBounds;
      return {
        x: pos.x,
        y: pos.y,
        nx: pos.x / width,
        ny: pos.y / height,
        ...(size?.w && size?.h
          ? {
              w: size.w,
              h: size.h,
              nw: size.w / width,
              nh: size.h / height,
            }
          : {}),
      };
    },
    [meetingBounds]
  );

  const remoteTilesSnapshotRef = useRef("");
  useEffect(() => {
    if (isTrainer) return;
    const snap = JSON.stringify(meetingLayout.tiles);
    if (snap === remoteTilesSnapshotRef.current) return;
    remoteTilesSnapshotRef.current = snap;

    applyRemoteTiles(meetingLayout.tiles);
  }, [isTrainer, meetingLayout.tiles, applyRemoteTiles]);

  const drawingSync = useAnnotationSync({
    socket,
    userInfo: { from_user: myId, to_user: peerId },
    sessionId: lessonId,
    isTrainer,
    drawingEmitMinMs: networkTierConfig.drawingEmitMinMs,
  });

  const emitAnnotationStrokeRef = useRef<
    (stroke: AnnotationStroke, size: { width: number; height: number }) => void
  >(() => {});
  const canDrawRef = useRef(false);
  const annotationTargetUserIdRef = useRef<string | null>(null);
  const annotationSourcePaneRef = useRef<0 | 1>(0);

  const replayRecordingRef = useRef<() => void>(() => {});

  useMeetingMediaReplay({
    socket,
    isTrainer,
    lessonId,
    myId,
    peerId,
    cameraEnabled,
    replayClipSocketState: clipSync.replayClipSocketState,
    replayLayoutState: meetingLayout.replayLayoutState,
    replayDrawingSocketState: drawingSync.replaySocketState,
    replayRecordingRef,
  });

  const { allowBookingPreload, restoredScreenshotKeys, restoreStatus } =
    useMeetingMediaHydration({
      socket,
      lessonId,
      applyMediaSnapshot: clipSync.applyMediaSnapshot,
      applyMediaStrokes: drawingSync.applyMediaStrokes,
      markBookingPreloaded: clipSync.markBookingPreloaded,
    });

  const peerUser = session
    ? isTrainer
      ? session.trainee_info
      : session.trainer_info
    : null;

  const isInstant = !!session?.is_instant;

  const [pickerOpen, setPickerOpen] = useState(false);
  const [gamePlanOpen, setGamePlanOpen] = useState(false);
  const [gamePlanBanner, setGamePlanBanner] = useState<{
    title: string;
    subtitle: string;
  } | null>(null);
  const paneReadyRef = useRef<[boolean, boolean]>([false, false]);
  const paneBufferedAheadRef = useRef<[number, number]>([0, 0]);
  const paneMidPlayStallRef = useRef<[boolean, boolean]>([false, false]);
  const reportPaneStates = videoReadiness.reportPaneStates;
  const [, setClipNaturalSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const clipFrameOffsetRef = useRef({ x: 0, y: 0 });
  const paneOffsetRef = useRef<Partial<Record<0 | 1, { x: number; y: number }>>>({});
  const paneLayoutReadyRef = useRef<Partial<Record<0 | 1, boolean>>>({});
  const clipLocalRectRef = useRef<Partial<Record<0 | 1, ContentRect>>>({});
  const [, setClipPaneVideoRects] = useState<
    Partial<Record<0 | 1, ContentRect>>
  >({});
  const clipNaturalSizeByPaneRef = useRef<
    Partial<Record<0 | 1, { width: number; height: number }>>
  >({});
  const [, setMeasuredAnnotationRect] = useState<ContentRect | null>(null);
  useEffect(() => () => resetMeetingAnnotation(), [resetMeetingAnnotation]);

  const [networkBannerDismissed, setNetworkBannerDismissed] = useState(false);
  const [statusBannerDismissed, setStatusBannerDismissed] = useState(false);
  const [errorBannerDismissed, setErrorBannerDismissed] = useState(false);
  const networkBannerEpisodeRef = useRef<{
    videoPaused: boolean;
    offline: boolean;
  }>({ videoPaused: false, offline: false });
  const clipEndedRef = useRef<[boolean, boolean]>([false, false]);
  const lessonStartedNotifiedRef = useRef(false);

  const {
    activeClipUri,
    setActiveClipUri,
    clipDurations,
    setClipDurations,
    clipProgresses,
    setClipProgresses,
    clipBufferedEnds,
    setClipBufferedEnds,
    clipProgressRefs,
    clipBufferedEndsRef,
    debouncedSeekHint,
    dualClip,
    clipScreenshotLabels,
    lockedDualClip,
    clipFocusIndex,
    lockedProgress,
    lockedDuration,
    activePaneIndex,
    handleClipsPicked,
    handleTraineeClipsPicked,
    clipPaneUris,
    exitClipMode,
  } = useMeetingClipSelection({
    lessonId,
    session,
    joinReadinessClips: joinReadiness?.clips,
    isTrainer,
    clipSync,
    meetingLayout,
    queryClient,
    pushLocalToast,
    hasClipStage,
    clipPaneUrisEarly,
    paneReadyRef,
    paneBufferedAheadRef,
    setClipPaneVideoRects,
    setMeasuredAnnotationRect,
    paneLayoutReadyRef,
    clipLocalRectRef,
    paneOffsetRef,
    allowBookingPreload,
  });

  useEffect(() => {
    const videoPaused = !!networkAdaptive.videoPausedForNetwork;
    const offline = networkAdaptive.mode === "offline";
    const prev = networkBannerEpisodeRef.current;
    const newEpisode =
      (videoPaused && !prev.videoPaused) || (offline && !prev.offline);
    networkBannerEpisodeRef.current = { videoPaused, offline };
    if (newEpisode) setNetworkBannerDismissed(false);
  }, [networkAdaptive.mode, networkAdaptive.videoPausedForNetwork]);

  useEffect(() => {
    setErrorBannerDismissed(false);
  }, [lastError]);

  // Persist big-frame clip focus for LiveKit egress (web already emits on expand).
  useEffect(() => {
    if (!isTrainer) return;
    const idx = clipSync.clipFocusIndex;
    if (idx !== 0 && idx !== 1) {
      lessonLive.setFocusedClip(null, null);
      return;
    }
    const clip = clipSync.selectedClips[idx] as
      | { _id?: string; id?: string; title?: string; file_name?: string }
      | undefined;
    const id = clip?._id != null ? String(clip._id) : clip?.id != null ? String(clip.id) : null;
    if (!id) {
      lessonLive.setFocusedClip(null, null);
      return;
    }
    lessonLive.setFocusedClip(id, clip?.title ?? clip?.file_name ?? null);
  }, [
    isTrainer,
    clipSync.clipFocusIndex,
    clipSync.selectedClips,
    lessonLive.setFocusedClip,
  ]);

  useEffect(() => {
    if (!bothUsersForTimer) {
      lessonStartedNotifiedRef.current = false;
      return;
    }
    if (lessonStartedNotifiedRef.current) return;
    lessonStartedNotifiedRef.current = true;
    if (peerJoined) return;
    pushLocalToast({
      title: NOTIFICATION_TITLES.sessionStarted,
      description: "Lesson started — you're both in the call.",
      type: NOTIFICATION_TYPES.TRANSCATIONAL,
    });
  }, [bothUsersForTimer, peerJoined, pushLocalToast]);

  const inLiveFocusForCapture = meetingLayout.focusedStreamId != null;

  const {
    burnInHostRef,
    liveCaptureRef,
    screenshotLiveStream,
    screenshot,
    captureRecordingFrame,
    handleTakeScreenshot,
    screenshotSheetOpen,
    setScreenshotSheetOpen,
    screenshotDetailsOpen,
    setScreenshotDetailsOpen,
    pendingScreenshotKey,
    setPendingScreenshotKey,
    pendingScreenshotPreviewUri,
    setPendingScreenshotPreviewUri,
    pendingScreenshotPreviewRef,
    onScreenshotCaptionQueuedChange,
  } = useMeetingScreenshotGlue({
    lessonId,
    myId,
    peerId,
    isTrainer,
    drawingSync,
    localStream,
    remoteStream,
    focusedStreamId: meetingLayout.focusedStreamId,
    hasClipStage,
    inLiveFocus: inLiveFocusForCapture,
    clipPaneUris: clipPaneUris.filter((u): u is string => !!u),
    clipProgresses,
    clipFocusIndex,
    clipZoomByPane: ([0, 1] as const).map((pane) => {
      const clip = clipSync.selectedClips[pane];
      const id = clip ? clipIdOf(clip) : null;
      const zp = id ? clipSync.zoomPanByVideoId[String(id)] : undefined;
      if (!zp || !(zp.zoom > 1.001)) return undefined;
      const box = id ? clipSync.clipFrameSizeOf(String(id)) : undefined;
      return {
        zoom: zp.zoom,
        panNx: zp.panNx ?? 0,
        panNy: zp.panNy ?? 0,
        boxW: box?.w,
        boxH: box?.h,
      };
    }),
    pushLocalToast,
  });

  useEffect(() => {
    if (!restoredScreenshotKeys?.length) return;
    screenshot.hydrateScreenshotKeys?.(restoredScreenshotKeys);
  }, [restoredScreenshotKeys, screenshot]);

  useEffect(() => {
    if (!isTrainer || !socket?.connected || !lessonId) return;
    if (!screenshot.screenshotKeys?.length) return;
    socket.emit(CLIP_EVENTS.MEETING_SCREENSHOT_STATE, {
      active: false,
      screenshotKeys: screenshot.screenshotKeys,
      sessionId: lessonId,
      userInfo: { from_user: myId, to_user: peerId },
    });
  }, [
    isTrainer,
    socket,
    lessonId,
    screenshot.screenshotKeys,
    myId,
    peerId,
  ]);

  useEffect(() => {
    if (!socket || !lessonId) return;
    const onClipsUpdated = (payload: {
      sessionId?: string;
      trainee_clips?: unknown[];
    }) => {
      if (
        payload?.sessionId != null &&
        String(payload.sessionId) !== String(lessonId)
      ) {
        return;
      }
      void queryClient.invalidateQueries({
        queryKey: queryKeys.sessions.lookup(lessonId),
      });
    };
    socket.on(CLIP_EVENTS.SESSION_CLIPS_UPDATED, onClipsUpdated);
    return () => {
      socket.off(CLIP_EVENTS.SESSION_CLIPS_UPDATED, onClipsUpdated);
    };
  }, [socket, lessonId, queryClient]);

  const { peerCapturing } = useMeetingScreenshotPresence({
    socket,
    sessionId: lessonId,
    fromUserId: myId,
    toUserId: peerId,
    isTrainer,
    active: isTrainer && (screenshot.capturing || screenshotDetailsOpen),
  });

  // Leave ends the take immediately, in parallel with the leave dialog. If the dialog is
  // dismissed without leaving ("Stay"), resume recording so the rest of the lesson is kept.
  const leaveDialogWasOpenRef = useRef(false);
  const instantRecording = useInstantLessonRecording({
    socket,
    sessionId: lessonId,
    myId,
    peerId,
    traineeId: isTrainer ? peerId : myId,
    isTrainer,
    isInstantLesson: isInstant,
    lessonTimerStatus: lessonTimer.status,
    bothInLesson: bothInLesson,
    captureStageFrame: captureRecordingFrame,
    ensureMicOn,
  });

  useEffect(() => {
    const wasOpen = leaveDialogWasOpenRef.current;
    leaveDialogWasOpenRef.current = leaveReasonOpen;
    // Submitting sets leaveBusy in the same update that closes the dialog; a plain close does not.
    if (wasOpen && !leaveReasonOpen && !leaveBusy && lessonTimer.status === "running") {
      void instantRecording.restartAfterLeaveCancelled?.();
    }
  }, [leaveReasonOpen, leaveBusy, lessonTimer.status, instantRecording]);

  useEffect(() => {
    setLiveLessonCrashContext({
      clipCount: clipSync.selectedClips.length,
      captureHostArmed: !!screenshot.capturing,
      iosPipArmed: !!iosPipHostEnabled,
      recordingLive: !!instantRecording.localRecordingLive,
    });
  }, [
    clipSync.selectedClips.length,
    screenshot.capturing,
    iosPipHostEnabled,
    instantRecording.localRecordingLive,
  ]);

  useEffect(() => {
    replayRecordingRef.current = () => {
      instantRecording.replayRecordingSocketState();
    };
  }, [instantRecording.replayRecordingSocketState]);

  useEffect(() => {
    if (!instantRecording.ignoreOsCaptureWarning) return;
    if (!instantRecording.screenCaptureWarning) return;
    instantRecording.dismissScreenCaptureWarning();
  }, [
    instantRecording.ignoreOsCaptureWarning,
    instantRecording.screenCaptureWarning,
    instantRecording.dismissScreenCaptureWarning,
  ]);

  useEffect(() => {
    if (!instantRecording.joinOptInOpen) return;
    const quality = instantRecording.qualityLabel
      ? ` (${instantRecording.qualityLabel})`
      : "";
    Alert.alert(
      t("meeting.recordingConsent.title"),
      t(
        instantRecording.serverEgress
          ? "meeting.recordingConsent.joinBodyServer"
          : "meeting.recordingConsent.joinBody",
        { quality }
      ),
      [
        {
          text: t("meeting.recordingConsent.notNow"),
          style: "cancel",
          onPress: () => instantRecording.declineJoinOptIn(),
        },
        {
          text: t(
            instantRecording.serverEgress
              ? "meeting.recordingConsent.agree"
              : "meeting.recordingConsent.yesRecord"
          ),
          onPress: () => instantRecording.acceptJoinOptIn(),
        },
      ]
    );
  }, [instantRecording.joinOptInOpen]);

  useEffect(() => {
    if (!instantRecording.consentOpen) return;
    const quality = instantRecording.qualityLabel
      ? ` (${instantRecording.qualityLabel})`
      : "";
    Alert.alert(
      t("meeting.recordingConsent.title"),
      t(
        instantRecording.serverEgress
          ? "meeting.recordingConsent.startBodyServer"
          : "meeting.recordingConsent.startBody",
        { quality }
      ),
      [
        {
          text: t("meeting.recordingConsent.cancel"),
          style: "cancel",
          onPress: () => instantRecording.declineConsent(),
        },
        {
          text: t(
            instantRecording.serverEgress
              ? "meeting.recordingConsent.agree"
              : "meeting.recordingConsent.startRecording"
          ),
          onPress: () => void instantRecording.acceptConsent(),
        },
      ]
    );
  }, [instantRecording.consentOpen]);

  useEffect(() => {
    if (!instantRecording.screenCaptureWarning) return;
    // Plus+ in-app Record / ReplayKit must not show the unauthorized OS alert.
    if (instantRecording.ignoreOsCaptureWarning) return;
    const body = instantRecording.peerCaptureNotice
      ? "Your partner’s device reported screen recording. Their lesson view is hidden until they stop."
      : "Screen recording isn’t allowed on NetQwix lessons. The lesson stays hidden until screen recording stops. In-app game-plan screenshots and Plus+ Record still work.";
    Alert.alert("Screen recording isn’t allowed", body, [
      {
        text: "OK",
        onPress: instantRecording.dismissScreenCaptureWarning,
      },
    ]);
  }, [
    instantRecording.screenCaptureWarning,
    instantRecording.peerCaptureNotice,
    instantRecording.dismissScreenCaptureWarning,
    instantRecording.ignoreOsCaptureWarning,
  ]);

  const {
    annotationLayerKey,
    setAnnotationLayerKey,
    lockedAnnotPane,
    annotationSourcePane,
    syncMeasuredAnnotationRect,
    handleAnnotationPaneLayout,
    lockedAnnotating,
    handleAnnotationToggle,
    handleAnnotationToolbarDrawingToggle,
    canDraw,
    emitAnnotationStroke,
    annotationStrokes,
    annotationTargetUserId,
    liveContentAspect,
  } = useMeetingAnnotationController({
    isTrainer,
    hasClipStage,
    inLiveFocus: inLiveFocusForCapture,
    dualClip,
    lockedDualClip,
    activePaneIndex,
    clipFocusIndex,
    clipSyncSelectedClips: clipSync.selectedClips,
    drawingSync,
    annotationTool,
    annotationColor,
    annotationArmed,
    annotationToolbarOpen,
    setAnnotationArmed,
    setAnnotationToolbarOpen,
    drawUnlocked,
    screenshotCapturing: screenshot.capturing,
    myId,
    peerId,
    focusedIsLocal:
      inLiveFocusForCapture && String(meetingLayout.focusedStreamId) === String(myId),
    localStream,
    remoteStream,
    clipFrameOffsetRef,
    paneOffsetRef,
    paneLayoutReadyRef,
    clipLocalRectRef,
    setMeasuredAnnotationRect,
    canDrawRef,
    annotationTargetUserIdRef,
    emitAnnotationStrokeRef,
    annotationSourcePaneRef,
  });

  const unlockedTimelineProgress = clipProgresses[activePaneIndex];
  const unlockedTimelineDuration = clipDurations[activePaneIndex];

  const {
    makeClipPlayerProps,
    handleClipSeek,
    handleLockedClipSeek,
    handleClipTogglePlay,
    handleLockedClipTogglePlay,
    handleSingleClipTogglePlay,
    handleToggleLock,
  } = useMeetingClipStage({
    clipSync,
    debouncedSeekHint,
    isTrainer,
    hasClipStage,
    inLiveFocus: meetingLayout.focusedStreamId != null,
    annotationTool,
    annotationColor,
    drawingSync,
    annotationSourcePane,
    clipDurations,
    clipProgresses,
    setClipDurations,
    setClipProgresses,
    setClipNaturalSize,
    setClipPaneVideoRects,
    setActiveClipUri,
    syncMeasuredAnnotationRect,
    clipEndedRef,
    clipProgressRefs,
    clipNaturalSizeByPaneRef,
    clipLocalRectRef,
    canDraw,
    annotationTargetUserIdRef,
    emitAnnotationStrokeRef,
    clipsInteractive: videoReadiness.clipsInteractive,
    localReady: videoReadiness.localReady,
    clipBufferedEndsRef,
    onPaneReady: (paneIndex) => {
      // readyToPlay alone must not mark VIDEO_READY — wait for buffer ahead
      // (same gate as onPaneBuffered / web isElementBufferReady).
      const ahead = paneBufferedAheadRef.current[paneIndex] ?? 0;
      if (
        shouldMarkPaneBufferedReady({
          bufferedAhead: ahead,
          timerRunningOrPaused:
            lessonTimer.status === "running" ||
            lessonTimer.status === "paused",
        })
      ) {
        paneReadyRef.current[paneIndex] = true;
      }
      reportPaneStates([
        {
          ready: paneReadyRef.current[0],
          bufferedAhead: paneBufferedAheadRef.current[0],
        },
        {
          ready: paneReadyRef.current[1],
          bufferedAhead: paneBufferedAheadRef.current[1],
        },
      ]);
    },
    onPaneBuffered: (paneIndex, bufferedSeconds, durationSeconds) => {
      const current = clipProgressRefs.current[paneIndex] || 0;
      const ahead = Math.max(0, bufferedSeconds - current);
      paneBufferedAheadRef.current[paneIndex] = ahead;
      setClipBufferedEnds((prev) => {
        if (Math.abs(prev[paneIndex] - bufferedSeconds) < 0.15) return prev;
        const next: [number, number] = [...prev];
        next[paneIndex] = bufferedSeconds;
        return next;
      });
      if (
        shouldMarkPaneBufferedReady({
          bufferedAhead: ahead,
          timerRunningOrPaused:
            lessonTimer.status === "running" ||
            lessonTimer.status === "paused",
        })
      ) {
        paneReadyRef.current[paneIndex] = true;
      }
      reportPaneStates([
        {
          ready: paneReadyRef.current[0],
          bufferedAhead: paneBufferedAheadRef.current[0],
        },
        {
          ready: paneReadyRef.current[1],
          bufferedAhead: paneBufferedAheadRef.current[1],
        },
      ]);
      void durationSeconds;
    },
    onPaneMidPlayBuffering: (paneIndex, stalling) => {
      paneMidPlayStallRef.current[paneIndex] = stalling;
      const anyStall =
        paneMidPlayStallRef.current[0] || paneMidPlayStallRef.current[1];
      videoReadiness.reportMidPlayBuffering(anyStall);
    },
  });

  // Clips picked mid-lesson were never warmed (only booking clips were): start the disk cache the
  // moment the selection arrives on either phone so scrubs and replays hit a local file.
  const selectedClipUrlsKey = clipSync.selectedClips
    .map((c) => getClipPlaybackUrl(c) ?? "")
    .join("|");
  useEffect(() => {
    if (!selectedClipUrlsKey) return;
    prewarmBookingClipUrls(selectedClipUrlsKey.split("|"), 2);
  }, [selectedClipUrlsKey]);

  const clipBufferedFractions: [number, number] = [
    clipDurations[0] > 0
      ? Math.min(1, Math.max(0, clipBufferedEnds[0] / clipDurations[0]))
      : 0,
    clipDurations[1] > 0
      ? Math.min(1, Math.max(0, clipBufferedEnds[1] / clipDurations[1]))
      : 0,
  ];

  const handleTrainerOverflow = useCallback(
    (action: TrainerOverflowAction) => {
      if (action === "audio") openAudioOutputPicker();
      else if (action === "screenshots") setScreenshotSheetOpen(true);
    },
    [openAudioOutputPicker, setScreenshotSheetOpen]
  );

  // Android FLAG_SECURE while live — blocks OS/third-party recorders (banking-style).
  useEffect(() => {
    if (postCallFlowStarted) {
      setLessonCaptureSecureDesired(false);
      return;
    }
    setLessonCaptureSecureDesired(true);
    return () => setLessonCaptureSecureDesired(false);
  }, [postCallFlowStarted]);

  useEffect(() => {
    if (postCallFlowStarted) {
      instantRecording.clearCaptureLock();
      return;
    }
    const unsub = subscribeScreenCaptureChanged((captured) => {
      if (captured) instantRecording.reportScreenCapture();
      else instantRecording.clearCaptureLock();
    });
    if (isScreenCaptured()) instantRecording.reportScreenCapture();
    return unsub;
  }, [
    postCallFlowStarted,
    instantRecording.clearCaptureLock,
    instantRecording.reportScreenCapture,
  ]);

  // Web parity: open leave UI / exit first; recording finalize is background-only.
  const confirmExitWithRecording = useCallback(() => {
    runLeaveThenRecordingFinalize({
      openLeaveOrExit: confirmExit,
      finalizeRecording: async () => {
        await instantRecording.finalizeAndUpload({ silent: true });
        await instantRecording.flushPendingUpload?.();
      },
    });
  }, [confirmExit, instantRecording]);

  const exitMeetingWithRecording = useCallback(() => {
    runLeaveThenRecordingFinalize({
      openLeaveOrExit: onExit,
      finalizeRecording: async () => {
        await instantRecording.finalizeAndUpload({ silent: true });
        await instantRecording.flushPendingUpload?.();
      },
    });
  }, [instantRecording, onExit]);

  const liveLessonUx = useLiveLessonUxState({
    cameraRevoked: inCallPerms.cameraRevoked,
    partnerReconnecting: presence.partnerReconnecting,
    partnerInSession,
    hasRemoteStream: !!remoteStream,
    remoteCameraOff,
    partnerDisconnected,
    peerDisplayName,
    isTrainer,
    presence,
    bothJoined,
    networkOnline,
    lessonTimer: {
      status: lessonTimer.status,
      pauseReason: lessonTimer.pauseReason,
      remainingSeconds: lessonTimer.remainingSeconds ?? 0,
      graceSecondsLeft: lessonTimer.graceSecondsLeft,
    },
    extensionPhase: extensionFlow.state.phase,
    departurePrompt: departure.prompt,
    departureWaitingAfterDecline: departure.waitingAfterDecline,
    departureRejoinSecondsLeft: departure.rejoinSecondsLeft,
    socketReconnectFailed: reconnectFailed,
    joinBlockReason: joinReadiness?.join_block_reason,
    joinCode: joinReadiness?.join_code,
    suppressRejoinBlockedModal: !shouldShowInMeetingRejoinBlocked({
      joinCode: joinReadiness?.join_code,
      postCallFlowStarted,
      awaitingPartnerEnd,
      timerStatus: lessonTimer.status,
    }),
  });

  const meetingStatusBanner = liveLessonUx.statusBanner;
  // Not while capture freezes the peer tile — a spinner must not end up in a screenshot/recording.
  const remoteVideoState = useMemo(
    () => ({
      peerId: String(peerId),
      connecting:
        liveLessonUx.remoteVideoConnecting && !instantRecording.freezeRemoteForCapture,
    }),
    [peerId, liveLessonUx.remoteVideoConnecting, instantRecording.freezeRemoteForCapture]
  );
  const timerStatusHint = liveLessonUx.timerHint;
  const hasSharedClips =
    clipSync.selectedClips.length > 0 || sessionBookingClips.length > 0;
  const readinessBanner = shouldSuppressReadinessBanner({
    timerStatus: lessonTimer.status,
    postCallFlowStarted,
    awaitingPartnerEnd,
    hasEndedNotice: !!endedNotice,
    ratingsOpen,
    wrapUpOpen,
    handoffOpen,
  })
    ? null
    : buildReadinessBanner({
        clipsInteractive: videoReadiness.clipsInteractive,
        bothInLesson: bothUsersForTimer,
        sessionPhase: videoReadiness.sessionPhase,
        countdownSecondsLeft: videoReadiness.countdownSecondsLeft,
        localReady: videoReadiness.localReady,
        hasClips: hasSharedClips,
      }) ||
      buildClipStallBanner({
        localBuffering: videoReadiness.localBuffering,
        peerBuffering: videoReadiness.peerBuffering,
      }) ||
      (videoReadiness.clipsInteractive
        ? clipsMayLagMessage(networkAdaptive.mode)
        : null);

  const {
    pipBounds,
    focusPipSize,
    focusPipPosition,
    inClipMode,
    inLiveFocus,
    defaultLiveLocalPipPosition,
    defaultLiveLocalPipSize,
    handleDefaultLivePipMove,
    handleDefaultLivePipHide,
    handleDefaultLivePipRestore,
    clipModeLocalPipPosition,
    clipModeRemotePipPosition,
    clipModeLocalPipSize,
    clipModeRemotePipSize,
    handleClipModePipMove,
    handleClipModePipHide,
    handleClipModePipRestore,
    pipAvoidBands,
  } = useMeetingPipControllers({
    isTrainer,
    winW,
    winH,
    meetingBounds,
    meetingLayout,
    chrome,
    hasClipStage,
    dualUnlockedSplit,
    dualStackedSplit,
    clipSync,
    activeClipUri,
    setClipNaturalSize,
    pipPositionPatch,
    updatePosition,
    hideTile,
    restoreTile,
  });

  const focusedIsLocal = inLiveFocus && String(meetingLayout.focusedStreamId) === String(myId);
  const focusedIsRemote = inLiveFocus && String(meetingLayout.focusedStreamId) === String(peerId);

  useEffect(() => {
    if (isTrainer) return;
    if (
      lessonTimer.status === "ended" ||
      awaitingPartnerEnd ||
      handoffOpen ||
      ratingsOpen ||
      peerEndedCall
    ) {
      setEscrowMilestone("early_end");
    }
  }, [
    isTrainer,
    lessonTimer.status,
    awaitingPartnerEnd,
    handoffOpen,
    ratingsOpen,
    peerEndedCall,
  ]);

  /** Close extension UI and surface ratings once when the lesson ends. */
  const endedNotifiedRef = useRef(false);
  const endedCleanupDoneRef = useRef(false);
  useEffect(() => {
    if (lessonTimer.status !== "ended") {
      endedNotifiedRef.current = false;
      endedCleanupDoneRef.current = false;
      return;
    }
    if (!endedCleanupDoneRef.current) {
      endedCleanupDoneRef.current = true;
      setTraineeExtendOpen(false);
      setActiveWarning(null);
      extensionResetRef.current();
    }
    if (endedNotifiedRef.current) return;
    if (
      shouldDeferPostCallOnLessonEnd({
        hasDeparturePrompt: !!departure.prompt,
        waitingAfterDecline: departure.waitingAfterDecline,
        timerStatus: lessonTimer.status,
        awaitingPartnerEnd,
        postCallAlreadyStarted: postCallFlowStartedRef.current,
      })
    ) {
      return;
    }
    endedNotifiedRef.current = true;
    void (async () => {
      const skipToast = postCallFlowStartedRef.current;
      if (!skipToast) {
        const already = (await confirmViewerRated(lessonId, isTrainer)) === true;
        pushLocalToast({
          title: NOTIFICATION_TITLES.sessionEnded,
          description: already
            ? "Your lesson has ended."
            : "Your lesson has ended. Tap to rate the session.",
          type: NOTIFICATION_TYPES.TRANSCATIONAL,
          bookingInfo: { lessonId },
          persistInInbox: true,
        });
      }
      const endedBy = lessonTimer.endedBy;
      const endedByPeer =
        !!myId && !!endedBy?.userId && endedBy.userId !== String(myId);
      void openPostCallFlow(endedByPeer ? endedBy : null);
    })();
  }, [
    lessonTimer.status,
    lessonTimer.endedBy,
    myId,
    pushLocalToast,
    lessonId,
    isTrainer,
    openPostCallFlow,
    departure.prompt,
    departure.waitingAfterDecline,
    awaitingPartnerEnd,
  ]);

  useEffect(() => {
    if (!socket || !lessonId) return;
    const onGamePlanShared = (payload: {
      sessionId?: string;
      title?: string;
      kind?: string;
    }) => {
      if (String(payload?.sessionId ?? "") !== String(lessonId)) return;
      if (isTrainer) return;
      const title =
        payload.kind === "game_plan_updated"
          ? "Game plan updated"
          : "New game plan";
      const subtitle =
        payload.title?.trim() ||
        "Your Expert shared a session plan. Open Game Plans in your locker.";
      setGamePlanBanner({ title, subtitle });
    };
    socket.on("GAME_PLAN_SHARED", onGamePlanShared);
    return () => {
      socket.off("GAME_PLAN_SHARED", onGamePlanShared);
    };
  }, [socket, lessonId, isTrainer]);

  useEffect(() => {
    if (!socket || !lessonId) return;
    let handled = false;
    const matches = (payload: Record<string, unknown> | undefined) => {
      const id = String(payload?.lessonId ?? payload?.bookingId ?? "");
      return !id || id === String(lessonId);
    };
    const cancelled = (payload: Record<string, unknown> | undefined) => {
      const phase = String(payload?.phase ?? "").toLowerCase();
      const status = String(payload?.status ?? "").toLowerCase();
      return (
        phase === "cancelled" ||
        status === "canceled" ||
        status === "cancelled" ||
        status === "cancel"
      );
    };
    const leaveUnstarted = (payload?: Record<string, unknown>) => {
      if (handled) return;
      if (!matches(payload)) return;
      if (bothJoined || partnerInSession) return;
      handled = true;
      const refund = String(
        payload?.refundReason ?? payload?.refund_reason ?? ""
      );
      const trainerMissed =
        !isTrainer &&
        (/join_expired|no_show|scheduled_trainer_no_show/i.test(refund) ||
          !refund);
      Alert.alert(
        "Session did not start",
        isTrainer
          ? "This session was cancelled because it never started."
          : trainerMissed
            ? "Your Expert didn't join in time. Your payment will be returned to your wallet."
            : "This session was cancelled. Your payment will be returned to your wallet.",
        [
          {
            text: "OK",
            onPress: () => {
              void endCall();
              onExit();
            },
          },
        ]
      );
    };
    const onPhase = (p: Record<string, unknown>) => {
      if (!cancelled(p)) return;
      leaveUnstarted(p);
    };
    const onExpire = (p: Record<string, unknown>) => leaveUnstarted(p);
    const onStatus = (p: Record<string, unknown>) => {
      if (!cancelled(p)) return;
      leaveUnstarted(p);
    };
    socket.on(INSTANT_LESSON_SOCKET_EVENTS.PHASE, onPhase);
    socket.on(INSTANT_LESSON_SOCKET_EVENTS.EXPIRE, onExpire);
    socket.on(BOOKING_SOCKET_EVENTS.STATUS_UPDATED, onStatus);
    return () => {
      socket.off(INSTANT_LESSON_SOCKET_EVENTS.PHASE, onPhase);
      socket.off(INSTANT_LESSON_SOCKET_EVENTS.EXPIRE, onExpire);
      socket.off(BOOKING_SOCKET_EVENTS.STATUS_UPDATED, onStatus);
    };
  }, [
    socket,
    lessonId,
    bothJoined,
    partnerInSession,
    isTrainer,
    endCall,
    onExit,
  ]);

  const handleReconnectFailedRejoin = useCallback(() => {
    void endCall();
    onRejoinLesson();
  }, [endCall, onRejoinLesson]);

  const handleReconnectFailedLeave = useCallback(() => {
    void endCall();
    exitMeetingWithRecording();
  }, [endCall, exitMeetingWithRecording]);

  useEffect(() => {
    setStatusBannerDismissed(false);
  }, [meetingStatusBanner?.message]);

  const networkHideLocalPip =
    networkTierConfig.hideLocalPipInClipMode && inClipMode && !inLiveFocus;

  const localStreamOffHint = streamOffHintForTile({
    isStreamOff: !cameraEnabled || !localStream,
    isLocal: true,
    localCameraOffReason,
    remoteCameraOffReason,
    videoPausedForNetwork: networkAdaptive.videoPausedForNetwork,
    partnerWeak,
  });

  const remoteStreamOffHint = streamOffHintForTile({
    isStreamOff: !remoteStream || remoteCameraOff,
    isLocal: false,
    localCameraOffReason,
    remoteCameraOffReason,
    videoPausedForNetwork: false,
    partnerWeak,
  });

  // Phil #2: hide floating cams while native_screen records the whole device.
  const hidePipsForNativeScreen =
    instantRecording.captureMode === "native_screen" &&
    (instantRecording.recordingUiState === "recording" ||
      instantRecording.recordingUiState === "paused");

  // Icon-only on the self PiP for both roles — no REC / 00:00 / "They're recording" copy.
  const showRecordingBadge =
    !!instantRecording.localRecordingLive || !!instantRecording.peerRecordingLive;

  const captureVideoOverlays =
    !hidePipsForNativeScreen &&
    (inLiveFocus || (inClipMode && !annotationToolbarOpen)) ? (
      <MeetingCaptureVideoOverlays
        inLiveFocus={inLiveFocus}
        inClipMode={inClipMode}
        annotationToolbarOpen={annotationToolbarOpen}
        focusedIsLocal={focusedIsLocal}
        peerUser={peerUser}
        localStream={localStream}
        remoteStream={remoteStream}
        cameraEnabled={cameraEnabled}
        remoteCameraOff={remoteCameraOff}
        localStreamOffHint={localStreamOffHint}
        remoteStreamOffHint={remoteStreamOffHint}
        peerDisplayName={peerDisplayName}
        isTrainer={isTrainer}
        myId={myId}
        peerId={peerId}
        pipBounds={pipBounds}
        chromeTop={chrome.topChrome}
        chromeBottom={chrome.insets.bottom}
        pipReservedBottom={chrome.pipSafeBottom}
        cameraStripCollapsedBottom={chrome.cameraStripCollapsedBottom}
        focusPipPosition={focusPipPosition}
        focusPipSize={focusPipSize}
        meetingLayout={meetingLayout as any}
        isTileHidden={isTileHidden as (id: string) => boolean}
        pipPositionPatch={pipPositionPatch}
        clipModeLocalPipPosition={clipModeLocalPipPosition}
        clipModeRemotePipPosition={clipModeRemotePipPosition}
        clipModeLocalPipSize={clipModeLocalPipSize}
        clipModeRemotePipSize={clipModeRemotePipSize}
        handleClipModePipMove={handleClipModePipMove}
        handleClipModePipHide={handleClipModePipHide}
        handleClipModePipRestore={handleClipModePipRestore}
        meetingBounds={meetingBounds}
        authUser={authUser}
        localSpeakingLevel={speakingLevels.local}
        remoteSpeakingLevel={speakingLevels.remote}
        showRecordingBadge={showRecordingBadge}
        networkHideLocalPip={networkHideLocalPip}
        freezePeerVisuals={instantRecording.freezeRemoteForCapture}
        pipAvoidBands={pipAvoidBands}
      />
    ) : null;

  const networkBannerTop =
    chrome.insets.top +
    (meetingStatusBanner || readinessBanner ? 138 : 86) +
    (meetingStatusBanner && readinessBanner ? 52 : 0) +
    8;

  return (
    <RemoteVideoStateContext.Provider value={remoteVideoState}>
    <View
      style={meetingSurfaceStyles.root}
      pointerEvents="box-none"
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setMeetingBounds({ width, height });
      }}
    >
      <StatusBar barStyle="dark-content" />

      <MeetingIosPipHost
        stream={remoteStream}
        enabled={
          iosPipHostEnabled &&
          partnerInSession &&
          !!remoteStream &&
          !instantRecording.freezeRemoteForCapture
        }
      />

      <MeetingStatusOverlays
        isTrainer={isTrainer}
        gamePlanBanner={gamePlanBanner}
        setGamePlanBanner={setGamePlanBanner}
        peerCapturing={peerCapturing}
        chromeTop={chrome.insets.top}
        meetingStatusBanner={meetingStatusBanner}
        statusBannerDismissed={statusBannerDismissed}
        setStatusBannerDismissed={setStatusBannerDismissed}
        readinessBanner={readinessBanner}
        partnerInSession={partnerInSession}
        bothJoined={bothJoined}
        networkBannerDismissed={networkBannerDismissed}
        networkAdaptive={networkAdaptive}
        partnerQualityLabel={partnerQualityLabel ?? undefined}
        networkBannerTop={networkBannerTop}
        setNetworkBannerDismissed={setNetworkBannerDismissed}
        cameraEnabled={cameraEnabled}
        toggleCamera={toggleCamera}
        meetingStatusBannerVisible={!!meetingStatusBanner || !!readinessBanner}
        suppressNetworkBanner={
          leaveReasonOpen ||
          endPartnerReasonOpen ||
          postCallFlowStarted ||
          awaitingPartnerEnd ||
          leaveBusy
        }
      />

      <MeetingClipAnnotationStage
        {...buildMeetingClipAnnotationStageProps(
          { isTrainer, myId, peerId, authUser, meetingBounds, safeTop: chrome.insets.top, pipReservedBottom: chrome.pipSafeBottom },
          { chromeMainPaneTop: chrome.mainPaneTop, chromeMainPaneBottom: chrome.mainPaneBottom },
          {
            hasClipStage,
            inLiveFocus,
            lockedDualClip,
            lockedDuration,
            lockedProgress,
            clipDurations,
            clipProgresses,
            clipsInteractive: videoReadiness.clipsInteractive,
            clipBufferedFractions,
            activePaneIndex,
            dualClip,
            clipPaneUris,
            activeClipUri,
            clipScreenshotLabels,
            selectedClips: clipSync.selectedClips,
            clipFocusIndex,
            setClipFocus: clipSync.setClipFocus,
            makeClipPlayerProps,
            isPlaying: clipSync.isPlaying,
            onLockedTogglePlay: handleLockedClipTogglePlay,
            onLockedSeek: handleLockedClipSeek,
            onClipTogglePlay: handleClipTogglePlay,
            onClipSeek: handleClipSeek,
            onSingleTogglePlay: handleSingleClipTogglePlay,
            isClipPlaying: clipSync.isClipPlaying,
            lockedAnnotating,
            lockedAnnotPane,
          },
          {
            annotationArmed,
            annotationToolbarOpen,
            annotationTool,
            annotationColor,
            annotationLayerKey,
            annotationStrokes,
            annotationTargetUserId,
            canDraw,
            emitAnnotationStroke,
            handleAnnotationPaneLayout,
            syncMeasuredAnnotationRect,
            annotationSourcePane,
            clipFrameOffsetRef,
            paneOffsetRef,
            paneLayoutReadyRef,
            liveContentAspect,
          },
          {
            localStream,
            remoteStream,
            cameraEnabled,
            remoteCameraOff,
            freezePeerVisuals: instantRecording.freezeRemoteForCapture,
            focusedIsLocal,
            focusedIsRemote,
            peerUser,
            peerDisplayName,
            clearFocus: () => meetingLayout.clearFocus(),
            focusStream: meetingLayout.focusStream,
            localStreamOffHint,
            defaultLiveLocalPipPosition,
            defaultLiveLocalPipSize,
            localPipHidden: meetingLayout.tiles.local.hidden || isTileHidden("local"),
            localPipHiddenEdge: meetingLayout.tiles.local.hiddenEdge ?? "right",
            onLocalPipPositionChange: handleDefaultLivePipMove,
            onLocalPipHide: handleDefaultLivePipHide,
            onLocalPipRestore: handleDefaultLivePipRestore,
            liveCameraStacked: meetingLayout.liveCameraStacked,
            localSpeakingLevel: speakingLevels.local,
            remoteSpeakingLevel: speakingLevels.remote,
            showRecordingBadge,
          },
          {
            // Capture mode hides the clip stage's controls and mounts a heavy 1080×720 live
            // view, so it is only for the view-shot recorder that actually reads that view.
            // Native screen recording, "starting" (waiting on the iOS consent prompt) and
            // "finalizing" (saving) must never change what the user can do mid-lesson.
            capturing:
              screenshot.capturing ||
              (instantRecording.captureMode === "view_shot" &&
                (instantRecording.recordingUiState === "recording" ||
                  instantRecording.recordingUiState === "paused")),
            hideCaptureChrome: screenshot.capturing,
            compositeFrameUris: screenshot.compositeFrameUris,
            compositeHostRef: screenshot.compositeHostRef,
            onCompositeFramesReady: screenshot.onCompositeFramesReady,
            burnInHostRef,
            screenshotLiveStream,
            liveCaptureRef,
            captureTargetRef: screenshot.captureTargetRef,
          }
        )}
        captureVideoOverlays={captureVideoOverlays}
      />

      <MeetingVideoOverlays
        inLiveFocus={inLiveFocus}
        inClipMode={inClipMode}
        annotationToolbarOpen={annotationToolbarOpen}
        focusedIsLocal={focusedIsLocal}
        peerUser={peerUser}
        localStream={localStream}
        remoteStream={remoteStream}
        cameraEnabled={cameraEnabled}
        remoteCameraOff={remoteCameraOff}
        localStreamOffHint={localStreamOffHint}
        remoteStreamOffHint={remoteStreamOffHint}
        peerDisplayName={peerDisplayName}
        isTrainer={isTrainer}
        myId={myId}
        peerId={peerId}
        pipBounds={pipBounds}
        chromeTop={chrome.topChrome}
        chromeBottom={chrome.insets.bottom}
        pipReservedBottom={chrome.pipSafeBottom}
        cameraStripCollapsedBottom={chrome.cameraStripCollapsedBottom}
        focusPipPosition={focusPipPosition}
        focusPipSize={focusPipSize}
        meetingLayout={meetingLayout as any}
        isTileHidden={isTileHidden as (id: string) => boolean}
        pipPositionPatch={pipPositionPatch}
        activeClipUri={activeClipUri}
        clipSyncIsPlaying={clipSync.isPlaying}
        clipModeLocalPipPosition={clipModeLocalPipPosition}
        clipModeRemotePipPosition={clipModeRemotePipPosition}
        clipModeLocalPipSize={clipModeLocalPipSize}
        clipModeRemotePipSize={clipModeRemotePipSize}
        handleClipModePipMove={handleClipModePipMove}
        handleClipModePipHide={handleClipModePipHide}
        handleClipModePipRestore={handleClipModePipRestore}
        meetingBounds={meetingBounds}
        authUser={authUser}
        localSpeakingLevel={speakingLevels.local}
        remoteSpeakingLevel={speakingLevels.remote}
        showRecordingBadge={showRecordingBadge}
        networkHideLocalPip={networkHideLocalPip}
        freezePeerVisuals={instantRecording.freezeRemoteForCapture}
      />

      <MeetingChrome
        isTrainer={isTrainer}
        isInstant={isInstant}
        partnerInSession={partnerInSession}
        reconnectFailed={showReconnectFailed}
        chrome={chrome}
        networkAdaptive={networkAdaptive}
        audioRoute={audioRoute}
        openAudioOutputPicker={openAudioOutputPicker}
        instantRecording={instantRecording}
        voice={
          partnerInSession
            ? {
                localMuted: !micEnabled,
                remoteMuted: !!remoteMicMuted,
                localLevel: speakingLevels.local,
                remoteLevel: speakingLevels.remote,
                peerLabel: peerDisplayName || "Partner",
              }
            : undefined
        }
        lessonTimer={lessonTimer}
        bothUsersForTimer={bothUsersForTimer}
        timerStatusHint={timerStatusHint}
        startingInSeconds={videoReadiness.countdownSecondsLeft}
        onTimerCrossThreshold={onTimerCrossThreshold}
        screenshotCapturing={screenshot.capturing}
        handleTrainerOverflow={handleTrainerOverflow}
        clipLockMode={clipSync.lockMode}
        joinReadinessExtensionAllowed={!!joinReadiness?.extension_preview?.allowed}
        extensionPhase={extensionFlow.state.phase}
        extensionRequestedMinutes={extensionFlow.state.request?.minutes ?? null}
        videoReadinessPhase={videoReadiness.sessionPhase}
        onResetExtensionFlow={() => extensionResetRef.current()}
        setTraineeExtendOpen={setTraineeExtendOpen}
        annotationToolbarOpen={annotationToolbarOpen}
        annotationTool={annotationTool}
        annotationColor={annotationColor}
        annotationArmed={annotationArmed}
        setAnnotationTool={setAnnotationTool}
        setAnnotationColor={setAnnotationColor}
        handleAnnotationToolbarDrawingToggle={handleAnnotationToolbarDrawingToggle}
        drawingSync={drawingSync}
        setMeasuredAnnotationToolbarHeight={setMeasuredAnnotationToolbarHeight}
        measuredActionBarHeight={measuredActionBarHeight}
        setMeasuredActionBarHeight={setMeasuredActionBarHeight}
        confirmExit={confirmExitWithRecording}
        inClipMode={inClipMode}
        dualClip={dualClip}
        handleToggleClipLock={handleToggleLock}
        exitClipMode={exitClipMode}
        handleAnnotationToggle={handleAnnotationToggle}
        handleTakeScreenshot={handleTakeScreenshot}
        setPickerOpen={setPickerOpen}
        cameraStripCollapsed={meetingLayout.cameraStripCollapsed}
        setCameraStripCollapsed={meetingLayout.setCameraStripCollapsed}
        liveCameraStacked={meetingLayout.liveCameraStacked}
        onToggleLiveCameraLayout={() =>
          meetingLayout.setLiveCameraStacked(!meetingLayout.liveCameraStacked)
        }
      />

      <MeetingEndOverlays
        reconnectFailed={showReconnectFailed}
        handleReconnectFailedRejoin={handleReconnectFailedRejoin}
        handleReconnectFailedLeave={handleReconnectFailedLeave}
        lastError={lastError}
        lastErrorCanRetry={lastErrorCanRetry}
        errorBannerDismissed={errorBannerDismissed}
        chromeTop={chrome.insets.top}
        joinDeniedCanTakeOver={!!joinDeniedCanTakeOver}
        requestCallTakeover={requestCallTakeover}
        setErrorBannerDismissed={setErrorBannerDismissed}
        clearLastError={clearLastError}
        retryEngine={retryEngine}
        endedNotice={endedNotice}
        lessonId={lessonId}
        isTrainer={isTrainer}
        myId={myId}
        peerId={peerId}
        peerDisplayName={peerDisplayName}
        dismissEndedNotice={dismissEndedNotice}
        partnerStayedAfterDeparture={partnerStayedAfterDeparture}
        departure={departure as any}
        awaitingPartnerEnd={awaitingPartnerEnd}
        postCallFlowStarted={postCallFlowStarted}
        onPartnerStayedLeave={() => {
          void stashPendingSessionRating(lessonId);
          void stashDepartedStaySession(lessonId);
          setLastInterruptedSession(null);
          exitMeetingWithRecording();
        }}
        initiatorCanSkipWaiting={initiatorCanSkipWaiting}
        skipWaitingAndEnd={skipWaitingAndEnd}
        onExit={onExit}
        accountType={accountType}
        authUser={authUser}
        session={session}
        pickerOpen={pickerOpen}
        setPickerOpen={setPickerOpen}
        sessionBookingClips={sessionBookingClips as ClipRow[]}
        selectedClips={clipSync.selectedClips}
        handleClipsPicked={handleClipsPicked}
        handleTraineeClipsPicked={handleTraineeClipsPicked}
        screenshotSheetOpen={screenshotSheetOpen}
        setScreenshotSheetOpen={setScreenshotSheetOpen}
        screenshotDetailsOpen={screenshotDetailsOpen}
        setScreenshotDetailsOpen={setScreenshotDetailsOpen}
        pendingScreenshotKey={pendingScreenshotKey}
        setPendingScreenshotKey={setPendingScreenshotKey}
        pendingScreenshotPreviewUri={pendingScreenshotPreviewUri}
        setPendingScreenshotPreviewUri={setPendingScreenshotPreviewUri}
        pendingScreenshotPreviewRef={pendingScreenshotPreviewRef}
        onScreenshotCaptionQueuedChange={onScreenshotCaptionQueuedChange}
        screenshot={screenshot}
        gamePlanOpen={gamePlanOpen}
        setGamePlanOpen={setGamePlanOpen}
        gamePlanOpenedFromWrapUpRef={gamePlanOpenedFromWrapUpRef}
        setWrapUpOpen={setWrapUpOpen}
        setRatingsOpen={setRatingsOpen}
        traineeExtendOpen={traineeExtendOpen}
        setTraineeExtendOpen={setTraineeExtendOpen}
        lessonTimerRemainingSeconds={lessonTimer.remainingSeconds}
        lessonTimerStatus={lessonTimer.status}
        extensionFlow={extensionFlow}
        setPartnerStayedAfterDeparture={setPartnerStayedAfterDeparture}
        leaveReasonOpen={leaveReasonOpen}
        setLeaveReasonOpen={setLeaveReasonOpen}
        endPartnerReasonOpen={endPartnerReasonOpen}
        setEndPartnerReasonOpen={setEndPartnerReasonOpen}
        leaveBusy={leaveBusy}
        submitLeaveReason={submitLeaveReason}
        liveLessonUx={liveLessonUx}
        rejoinBlockedDismissed={rejoinBlockedDismissed}
        setRejoinBlockedDismissed={setRejoinBlockedDismissed}
        timeWarningVisible={timeWarningVisible}
        activeWarning={activeWarning}
        setActiveWarning={setActiveWarning}
        joinReadinessExtensionPreview={joinReadiness?.extension_preview}
        ratingsOpen={ratingsOpen}
        openHandoff={openHandoff}
        setRatingDoneThisSession={setRatingDoneThisSession}
        endedNotifiedRef={endedNotifiedRef}
        wrapUpOpen={wrapUpOpen}
        continueAfterWrapUp={continueAfterWrapUp}
        handoffOpen={handoffOpen}
        setHandoffOpen={setHandoffOpen}
        handoffLoading={handoffLoading}
        handoffSummary={handoffSummary}
        ratingDoneThisSession={ratingDoneThisSession}
        recordingSaving={!!instantRecording.uploading}
        hadRecording={
          !!instantRecording.hadRecordingThisSession ||
          !!instantRecording.uploading ||
          !!instantRecording.localRecordingLive
        }
      />
      <AudioRouteSheet
        visible={audioSheetOpen}
        onClose={() => setAudioSheetOpen(false)}
        current={audioRoute.route}
        hasBluetooth={audioRoute.hasBluetooth}
        onSelect={audioRoute.setAudioRoute}
      />
      <RecordingUpgradeSheet
        visible={!!instantRecording.upgradePromptOpen}
        onClose={() => instantRecording.dismissUpgradePrompt()}
        onViewPlans={() => {
          instantRecording.dismissUpgradePrompt();
          openHomeStackScreen(navigation, "StoragePlan");
        }}
      />
      {restoreStatus === "restoring" ? (
        // Rejoin: block the stage (and silent dropped emits) until the server snapshot lands.
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              zIndex: 9000,
              elevation: 9000,
              backgroundColor: "rgba(0,0,0,0.6)",
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
            },
          ]}
          accessibilityRole="progressbar"
          accessibilityLiveRegion="polite"
        >
          <ActivityIndicator color="#fff" size="large" />
          <Text style={{ color: "#fff", fontSize: 15, fontWeight: "600" }}>
            {isTrainer
              ? t("meeting.restoringControls", { defaultValue: "Restoring your session controls…" })
              : t("meeting.syncingWithCoach", { defaultValue: "Syncing with your coach…" })}
          </Text>
        </View>
      ) : null}
      {instantRecording.captureLockActive ? (
        // iOS has no FLAG_SECURE: while UIScreen.isCaptured, paint the whole
        // lesson (clips, drawings, chat) black so recorders only see this.
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              zIndex: 9999,
              elevation: 9999,
              backgroundColor: "#000",
              alignItems: "center",
              justifyContent: "center",
              padding: 24,
            },
          ]}
          accessibilityViewIsModal
        >
          <Text
            style={{ color: "#fff", fontSize: 16, fontWeight: "700", textAlign: "center" }}
          >
            Lesson hidden — stop screen recording to continue
          </Text>
          <Pressable
            onPress={confirmExitWithRecording}
            accessibilityRole="button"
            style={{
              marginTop: 20,
              paddingHorizontal: 20,
              paddingVertical: 10,
              borderRadius: 12,
              backgroundColor: "rgba(255,255,255,0.15)",
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "600" }}>Leave lesson</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
    </RemoteVideoStateContext.Provider>
  );
}
