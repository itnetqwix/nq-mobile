import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { Ionicons } from "@expo/vector-icons";
import {
  ACTION_BAR_HEIGHT,
  ANNOTATION_TOOLBAR_HEIGHT,
  useMeetingChromeInsets,
} from "../useMeetingChromeInsets";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { AccountType } from "../../../constants/accountType";
import { useAuth } from "../../auth/context/AuthContext";
import { useSocket } from "../../socket/SocketContext";
import { queryKeys } from "../../../lib/queryKeys";
import { invalidateSessions } from "../../../lib/queryInvalidation";
import { MeetingJoinBanner } from "../components/MeetingJoinBanner";
import {
  navigateToMyLocker,
} from "../../../navigation/navigationRef";
import { GamePlanStatusPill } from "../components/GamePlanStatusPill";
import { useLessonLiveState } from "../hooks/useLessonLiveState";
import {
  fetchSessionJoinReadiness,
} from "../sessionLiveApi";
import { getClipPlaybackUrl } from "../../../lib/clipMediaUrl";
import {
  clipIdOf,
  playableBookingClips,
  resolveClipPlayback,
} from "../clipSyncUtils";
import { useMeetingScreenshot } from "../useMeetingScreenshot";
import {
  AnnotationToolbar,
  annotationStrokeToAbsolute,
  useAnnotationSync,
  type AnnotationStroke,
} from "../annotation";

import { useCall } from "../CallContext";
import { CALL_EVENTS } from "../callEvents";
import {
  registerActiveCall,
  unregisterActiveCall,
} from "../activeCallRegistry";
import { useLessonTimer } from "../useLessonTimer";
import { useAudioRoute } from "../useAudioRoute";
import { useClipSync } from "../useClipSync";
import {
  shouldDebounceTraineeSeek,
  TRAINEE_SEEK_DEBOUNCE_MS,
} from "../clipSeekSync";
import type { CallParticipant, SessionRole } from "../types";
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
import { MeetingIosPipHost } from "../components/MeetingIosPipHost";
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
  hasShownSessionRating,
  stashPendingSessionRating,
} from "../postSessionRatingStore";
import { stashDepartedStaySession } from "../departedStaySessionStore";
import { setLastInterruptedSession } from "../callRejoinStore";
import { MeetingPaymentSummaryChip } from "../components/MeetingPaymentSummaryChip";
import { ClipMiniPip } from "../components/ClipMiniPip";
import { ActionButtons } from "../components/ActionButtons";
import { TimeRemaining } from "../components/TimeRemaining";
import { MeetingPeerJoinedToast } from "../components/MeetingPeerJoinedToast";
import { MeetingCoachChip } from "../components/MeetingCoachChip";
import { ConnectionQualityPill } from "../components/ConnectionQualityPill";
import { NetworkLessonBanner } from "../components/NetworkLessonBanner";
import {
  MeetingTrainerOverflowMenu,
  type TrainerOverflowAction,
} from "../components/MeetingTrainerOverflowMenu";
import type { ContentRect } from "../annotationCoords";
import {
  AnnotationBurnInHost,
  type AnnotationBurnInHostHandle,
} from "../components/AnnotationBurnInHost";
import { DualVideoStrip } from "../components/DualVideoStrip";
import {
  captureLiveVideoFrame,
  isMediaStreamVideoReady,
} from "../captureLiveVideoFrame";
import { composeAnnotationBurnInJpeg } from "../annotationBurnInCompose";
import { resolveScreenshotClipPanes } from "../screenshotLayout";
import { useScreenshotUploadRetry } from "../useScreenshotUploadRetry";
import {
  enqueueScreenshotUpload,
} from "../screenshotUploadQueue";
import type { MediaStream } from "react-native-webrtc";
import { RecordingBar } from "../components/RecordingBar";
import { useInstantLessonRecording } from "../useInstantLessonRecording";
import { persistTraineeClipsOnBooking } from "../traineeMidLessonClips";
import type { ClipRow } from "../../instant-lesson/instantLessonClipsApi";
import { useSessionPresence } from "../useSessionPresence";
import { useLiveLessonUxState } from "../useLiveLessonUxState";
import { reportOpsEvent } from "../../ops/opsEventsApi";
import { meetingTheme } from "../meetingTheme";
import { useSessionExtensionFlow } from "../useSessionExtensionFlow";
import { shouldDeferPostCallOnLessonEnd } from "../liveLessonPostCallLogic";
import {
  type EscrowMilestone,
} from "../escrowMilestone";
import {
  MeetingErrorBanner,
  MeetingInitiatorWaitingOverlay,
  MeetingPartnerStayedBanner,
  MeetingRecordingTraineeNotice,
  MeetingRecordingUploadNotice,
  MeetingWaitingAfterDeclineBanner,
} from "./MeetingInlineBanners";
import { MeetingTopToolButton } from "./MeetingTopToolButton";
import { MeetingSessionModals } from "./MeetingSessionModals";
import { MeetingClipAnnotationStage } from "./MeetingClipAnnotationStage";
import { useMeetingClipStage } from "./useMeetingClipStage";
import { useMeetingPipControllers } from "./useMeetingPipControllers";
import { useMeetingPostCallFlow } from "./useMeetingPostCallFlow";
import { useMeetingTimeWarnings } from "./useMeetingTimeWarnings";
import { type SessionRow } from "./useSessionLookup";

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
  const { user: authUser } = useAuth();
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
  const [activeClipUri, setActiveClipUri] = useState<string | null>(null);
  const { width: winW, height: winH } = useWindowDimensions();
  const {
    localStream,
    remoteStream,
    bothJoined,
    peerJoined,
    partnerDisconnected,
    cameraEnabled,
    remoteCameraOff,
    localCameraOffReason,
    remoteCameraOffReason,
    userCameraOffIntent,
    setCameraPausedForNetwork,
    setNetworkAdaptation,
    markPartnerCameraNetworkPaused,
    toggleCamera,
    status,
    endCall,
    recoverConnection,
    getNetworkStats,
    lastError,
    clearLastError,
    joinDeniedCanTakeOver,
    requestCallTakeover,
  } = useCall();

  useEffect(() => {
    registerActiveCall({ sessionId: lessonId, onForceEnd: endCall });
    return () => unregisterActiveCall(lessonId);
  }, [lessonId, endCall]);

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
  const { pushLocalToast } = useNotifications();
  const openAudioOutputPicker = useCallback(() => {
    const options: Array<{ text: string; onPress?: () => void; style?: "cancel" }> = [
      {
        text: `Speaker${audioRoute.route === "speaker" ? " (current)" : ""}`,
        onPress: () => audioRoute.setAudioRoute("speaker"),
      },
      {
        text: `Earpiece${audioRoute.route === "earpiece" ? " (current)" : ""}`,
        onPress: () => audioRoute.setAudioRoute("earpiece"),
      },
    ];
    if (audioRoute.hasBluetooth) {
      options.push({
        text: `Bluetooth${audioRoute.route === "bluetooth" ? " (current)" : ""}`,
        onPress: () => audioRoute.setAudioRoute("bluetooth"),
      });
    }
    options.push({
      text: "Auto",
      onPress: () => audioRoute.setAudioRoute("auto"),
    });
    options.push({ text: "Cancel", style: "cancel" });
    Alert.alert("Audio output", "Choose where call audio plays.", options);
  }, [audioRoute]);

  /** Small client-side buffer (5 s) before the trainer auto-starts the timer —
   *  same as the web. Lets both sides settle their connection. */
  const [timerBufferElapsed, setTimerBufferElapsed] = useState(false);
  useEffect(() => {
    if (!partnerInSession) return;
    const id = setTimeout(() => setTimerBufferElapsed(true), 5000);
    return () => clearTimeout(id);
  }, [partnerInSession]);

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

  const bothUsersForTimer =
    presence.trainerConnected != null && presence.traineeConnected != null
      ? presence.trainerConnected && presence.traineeConnected
      : !!bothJoined;

  const lessonTimer = useLessonTimer({
    socket,
    sessionId: lessonId,
    bothUsersJoined: bothUsersForTimer,
    timerBufferElapsed,
    accountType,
    session,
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
    escrowMilestone,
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

  const networkOnline = useNetworkOnline();

  const networkAdaptive = useAdaptiveLessonNetwork({
    enabled: partnerInSession && bothJoined,
    online: networkOnline,
    cameraEnabled,
    userCameraOffIntent,
    setCameraPausedForNetwork,
    getNetworkStats,
    onTierChange: setNetworkAdaptation,
  });

  const networkTierConfig =
    LESSON_NETWORK_TIER_CONFIG[networkAdaptive.mode];

  const queryClient = useQueryClient();

  const refreshSessionsAfterLessonEnd = useCallback(() => {
    invalidateSessions(queryClient);
    void queryClient.invalidateQueries({ queryKey: queryKeys.sessions.lookup(lessonId) });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.sessions.joinReadiness(lessonId),
    });
  }, [queryClient, lessonId]);

  const clipSync = useClipSync({
    socket,
    fromUserId: myId,
    toUserId: peerId,
    sessionId: lessonId,
    isTrainer,
    networkTier: networkAdaptive.mode,
    onPeerClipsShared: isTrainer
      ? () => {
          pushLocalToast({
            title: "Trainee shared clips",
            description: "Review the clips your trainee sent during the lesson.",
            type: NOTIFICATION_TYPES.TRANSCATIONAL,
          });
        }
      : undefined,
  });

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
  const [lockedAnnotPane, setLockedAnnotPane] = useState<0 | 1 | null>(null);
  const [unlockedAnnotPane, setUnlockedAnnotPane] = useState<0 | 1 | null>(null);

  const hasClipStage =
    clipPaneUrisEarly.length > 0 &&
    (clipSync.selectedClips.length > 0 || Boolean(clipSync.activeClipId));
  const dualClipEarly = clipPaneUrisEarly.length >= 2;
  const lockedDualClipEarly = dualClipEarly && clipSync.lockMode;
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

  useNativeMeetingPip({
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

  const burnInHostRef = useRef<AnnotationBurnInHostHandle>(null);
  const liveCaptureRef = useRef<View>(null);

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

  // Track latest camera state in a ref so the socket-replay closure stays current.
  const cameraEnabledRef = useRef(cameraEnabled);
  useEffect(() => { cameraEnabledRef.current = cameraEnabled; }, [cameraEnabled]);

  useEffect(() => {
    if (!socket) return;

    const replayTrainerState = () => {
      if (!isTrainer) return;
      clipSync.replayClipSocketState();
      meetingLayout.replayLayoutState();
      drawingSync.replaySocketState();
      // Re-broadcast camera state so the trainee doesn't see a stale
      // "camera on" tile after WebRTC ICE reconnect.
      socket.emit(CALL_EVENTS.STOP_FEED, {
        feedStatus: cameraEnabledRef.current,
        userInfo: { from_user: myId, to_user: peerId, sessionId: lessonId },
      });
    };

    const requestMediaReplay = () => {
      if (isTrainer) return;
      socket.emit("LESSON_MEDIA_REPLAY_REQUEST", { sessionId: lessonId });
    };

    const handleMediaReplayRequest = (payload: { sessionId?: string }) => {
      if (!isTrainer) return;
      if (String(payload?.sessionId) !== String(lessonId)) return;
      replayTrainerState();
    };

    socket.on("connect", replayTrainerState);
    socket.on("reconnect", replayTrainerState);
    socket.on("connect", requestMediaReplay);
    socket.on("reconnect", requestMediaReplay);
    socket.on("LESSON_MEDIA_REPLAY_REQUEST", handleMediaReplayRequest);
    return () => {
      socket.off("connect", replayTrainerState);
      socket.off("reconnect", replayTrainerState);
      socket.off("connect", requestMediaReplay);
      socket.off("reconnect", requestMediaReplay);
      socket.off("LESSON_MEDIA_REPLAY_REQUEST", handleMediaReplayRequest);
    };
  }, [
    socket,
    isTrainer,
    lessonId,
    clipSync.replayClipSocketState,
    meetingLayout.replayLayoutState,
    drawingSync.replaySocketState,
  ]);

  const annotationCaptureContextRef = useRef({ hasClipStage: false, inLiveFocus: false });

  const applyAnnotationBurnIn = useCallback(
    async (localUri: string) => {
      const strokes = drawingSync.getCaptureStrokes();
      if (!strokes.length) return null;
      const canvasSize = drawingSync.getLastCanvasSize();
      const exportSize = {
        width: 1080,
        height: Math.max(1, Math.round((1080 * canvasSize.height) / Math.max(1, canvasSize.width))),
      };
      // Layer UV → absolute px on export canvas (no object-fit / zoom projection).
      const absolute = strokes.map((s) => {
        const a = annotationStrokeToAbsolute(s, exportSize);
        return {
          points: a.points,
          color: a.color,
          width: a.width,
          kind: a.kind,
          text: a.text,
          shapeBounds: a.shapeBounds,
          coordSpace: "canvasPx" as const,
        };
      });
      const offscreen = await composeAnnotationBurnInJpeg({
        baseUri: localUri,
        strokes: absolute,
        canvasSize,
      });
      if (offscreen) return offscreen;
      return burnInHostRef.current?.composite(localUri, absolute, canvasSize) ?? null;
    },
    [drawingSync]
  );

  const pendingScreenshotPreviewRef = useRef<string | null>(null);
  const screenshotLiveStreamRef = useRef<MediaStream | null>(remoteStream);
  const [screenshotLiveStream, setScreenshotLiveStream] = useState<MediaStream | null>(
    remoteStream
  );

  const captureLiveFrameForScreenshot = useCallback(
    () => captureLiveVideoFrame(liveCaptureRef),
    []
  );

  const isLiveVideoReadyForScreenshot = useCallback(
    () => isMediaStreamVideoReady(screenshotLiveStreamRef.current),
    []
  );

  const screenshot = useMeetingScreenshot({
    sessionId: lessonId,
    trainerId: isTrainer ? myId : peerId,
    traineeId: isTrainer ? peerId : myId,
    isTrainer,
    applyAnnotationBurnIn,
    captureLiveFrame: captureLiveFrameForScreenshot,
    isLiveVideoReady: isLiveVideoReadyForScreenshot,
    onUploadRestart: () => setPendingScreenshotKey(null),
    onCaptured: ({ localUri }) => {
      pendingScreenshotPreviewRef.current = localUri;
      setPendingScreenshotPreviewUri(localUri);
      setPendingScreenshotKey(null);
      setScreenshotDetailsOpen(true);
      pushLocalToast({
        title: "Screenshot captured",
        description: "Add a description to save it to the game plan.",
        type: NOTIFICATION_TYPES.DEFAULT,
      });
    },
    onUploadReady: (imageKey) => {
      setPendingScreenshotKey(imageKey);
    },
    onUploadFailed: (message) => {
      const queuedUri = pendingScreenshotPreviewRef.current;
      if (queuedUri) {
        void enqueueScreenshotUpload({
          localUri: queuedUri,
          sessionId: lessonId,
          trainerId: myId,
          traineeId: peerId,
        });
      }
      pushLocalToast({
        title: "Upload queued",
        description: __DEV__
          ? `${message} — saved locally; we'll retry when you're back online.`
          : "Saved locally — we'll retry when you're back online.",
        type: NOTIFICATION_TYPES.DEFAULT,
      });
    },
  });

  useScreenshotUploadRetry(isTrainer, {
    sessionId: lessonId,
    onUploaded: (imageKey) => {
      setPendingScreenshotKey(imageKey);
      void screenshot.refreshScreenshots();
    },
  });

  const peerUser = session
    ? isTrainer
      ? session.trainee_info
      : session.trainer_info
    : null;

  const isInstant = !!session?.is_instant;

  const instantRecording = useInstantLessonRecording({
    socket,
    sessionId: lessonId,
    myId,
    peerId,
    traineeId: isTrainer ? peerId : myId,
    isTrainer,
    isInstantLesson: isInstant,
    lessonTimerStatus: lessonTimer.status,
    captureStageFrame: screenshot.captureStageFrame,
  });

  const [pickerOpen, setPickerOpen] = useState(false);
  const [traineeDroveClips, setTraineeDroveClips] = useState(false);
  const [gamePlanOpen, setGamePlanOpen] = useState(false);
  const [gamePlanBanner, setGamePlanBanner] = useState<{
    title: string;
    subtitle: string;
  } | null>(null);
  const [screenshotSheetOpen, setScreenshotSheetOpen] = useState(false);
  const [screenshotDetailsOpen, setScreenshotDetailsOpen] = useState(false);
  const [pendingScreenshotKey, setPendingScreenshotKey] = useState<string | null>(null);
  const [pendingScreenshotPreviewUri, setPendingScreenshotPreviewUri] = useState<
    string | null
  >(null);
  const [clipDurations, setClipDurations] = useState<[number, number]>([0, 0]);
  const [clipProgresses, setClipProgresses] = useState<[number, number]>([0, 0]);
  const [annotationLayerKey, setAnnotationLayerKey] = useState(0);
  const [clipNaturalSize, setClipNaturalSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const clipFrameOffsetRef = useRef({ x: 0, y: 0 });
  const paneOffsetRef = useRef<Partial<Record<0 | 1, { x: number; y: number }>>>({});
  const paneLayoutReadyRef = useRef<Partial<Record<0 | 1, boolean>>>({});
  const clipLocalRectRef = useRef<Partial<Record<0 | 1, ContentRect>>>({});
  const [clipPaneVideoRects, setClipPaneVideoRects] = useState<
    Partial<Record<0 | 1, ContentRect>>
  >({});
  const clipNaturalSizeByPaneRef = useRef<
    Partial<Record<0 | 1, { width: number; height: number }>>
  >({});
  const [measuredAnnotationRect, setMeasuredAnnotationRect] = useState<ContentRect | null>(
    null
  );
  const [localVideoAspect, setLocalVideoAspect] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [remoteVideoAspect, setRemoteVideoAspect] = useState<{
    width: number;
    height: number;
  } | null>(null);
  useEffect(() => () => resetMeetingAnnotation(), [resetMeetingAnnotation]);

  const [networkBannerDismissed, setNetworkBannerDismissed] = useState(false);
  const [statusBannerDismissed, setStatusBannerDismissed] = useState(false);
  const [errorBannerDismissed, setErrorBannerDismissed] = useState(false);
  const clipProgressRefs = useRef<[number, number]>([0, 0]);
  const clipEndedRef = useRef<[boolean, boolean]>([false, false]);
  const lessonStartedNotifiedRef = useRef(false);

  useEffect(() => {
    setNetworkBannerDismissed(false);
  }, [networkAdaptive.mode, networkAdaptive.videoPausedForNetwork]);

  useEffect(() => {
    setErrorBannerDismissed(false);
  }, [lastError]);

  const preloadBookingClips = clipSync.preloadBookingClips;
  useEffect(() => {
    if (!session) return;
    const bookingClips = playableBookingClips(session, joinReadiness?.clips);
    if (bookingClips.length > 0) {
      preloadBookingClips(bookingClips, { emitSocket: isTrainer });
    }
  }, [session, session?.trainee_clips, joinReadiness?.clips, preloadBookingClips, isTrainer]);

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

  /** When the trainer selects a clip we receive the clip metadata so we can
   *  compute the playback URL locally. The trainee receives only the id via
   *  socket and looks up the clip object through the same `getClipPlaybackUrl`
   *  helper used elsewhere. */
  const handleClipsPicked = useCallback(
    (clips: any[]) => {
      if (clips.length === 0) {
        setActiveClipUri(null);
        clipSync.emitSelectClips([]);
        meetingLayout.clearFocus();
        return;
      }
      const playable = clips.filter((c) => getClipPlaybackUrl(c));
      if (playable.length === 0) {
        Alert.alert("Clip unavailable", "Could not resolve playback URLs for the selected clips.");
        return;
      }
      const primary = playable[0];
      const uri = getClipPlaybackUrl(primary);
      if (uri) setActiveClipUri(uri);
      setTraineeDroveClips(false);
      clipSync.emitSelectClips(playable);
    },
    [clipSync, meetingLayout]
  );

  const handleTraineeClipsPicked = useCallback(
    async (clips: ClipRow[]) => {
      if (isTrainer) return;
      if (clips.length === 0) {
        handleClipsPicked([]);
        return;
      }
      const playable = clips.filter((c) => getClipPlaybackUrl(c));
      if (playable.length === 0) {
        Alert.alert(
          "Clip unavailable",
          "Could not resolve playback URLs for the selected clips."
        );
        return;
      }
      try {
        await persistTraineeClipsOnBooking(lessonId, session, clips);
        void queryClient.invalidateQueries({
          queryKey: queryKeys.sessions.lookup(lessonId),
        });
        const primary = playable[0];
        const uri = getClipPlaybackUrl(primary);
        if (uri) setActiveClipUri(uri);
        setTraineeDroveClips(true);
        clipSync.broadcastClipsMidLesson(playable);
        pushLocalToast({
          title: "Clips shared",
          description: "Your coach can now review these clips in the lesson.",
          type: NOTIFICATION_TYPES.TRANSCATIONAL,
        });
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : "Could not share clips.";
        Alert.alert("Share clips", msg);
      }
    },
    [
      clipSync,
      handleClipsPicked,
      isTrainer,
      lessonId,
      pushLocalToast,
      queryClient,
      session,
    ]
  );

  useEffect(() => {
    if (clipSync.activeClipUrl) {
      setActiveClipUri(clipSync.activeClipUrl);
    } else if (!clipSync.activeClipId) {
      setActiveClipUri(null);
      setClipDurations([0, 0]);
      setClipProgresses([0, 0]);
    }
  }, [clipSync.activeClipId, clipSync.activeClipUrl]);

  const clipPaneUris = clipPaneUrisEarly;

  useEffect(() => {
    if (!clipSync.lockMode || clipSync.selectedClips.length < 2) return;
    const [p0, p1] = clipSync.lockProgresses;
    clipProgressRefs.current = [p0, p1];
    setClipProgresses([p0, p1]);
  }, [clipSync.lockMode, clipSync.lockProgresses, clipSync.selectedClips.length]);

  useEffect(() => {
    if (!clipSync.seekHint || isTrainer) return;
    const { progress, videoId, lockProgresses } = clipSync.seekHint;
    if (!Number.isFinite(progress)) return;
    if (clipSync.lockMode && clipSync.selectedClips.length >= 2) {
      if (lockProgresses) {
        clipProgressRefs.current = [...lockProgresses];
        setClipProgresses([lockProgresses[0], lockProgresses[1]]);
        return;
      }
      if (!videoId) return;
    }
    if (!videoId) return;
    const paneIndex = clipSync.selectedClips.findIndex(
      (c) => clipIdOf(c) === String(videoId)
    );
    if (paneIndex !== 0 && paneIndex !== 1) return;
    clipProgressRefs.current[paneIndex] = progress;
    setClipProgresses((prev) => {
      const next: [number, number] = [...prev];
      next[paneIndex] = progress;
      return next;
    });
  }, [clipSync.seekHint, clipSync.lockMode, clipSync.selectedClips, isTrainer]);

  const [debouncedSeekHint, setDebouncedSeekHint] = useState(clipSync.seekHint);

  useEffect(() => {
    const hint = clipSync.seekHint;
    if (!hint || isTrainer) {
      setDebouncedSeekHint(hint);
      return;
    }
    if (!shouldDebounceTraineeSeek(hint)) {
      setDebouncedSeekHint(hint);
      return;
    }
    const id = setTimeout(() => {
      setDebouncedSeekHint(clipSync.seekHint);
    }, TRAINEE_SEEK_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [clipSync.seekHint, isTrainer]);

  const dualClip = clipPaneUris.length >= 2;

  const clipScreenshotLabels = useMemo((): [string, string] => {
    const labels = clipSync.selectedClips.slice(0, 2).map((c, i) => {
      const t = String(c?.title ?? c?.name ?? "").trim();
      return t || `Clip ${i + 1}`;
    });
    return [labels[0] ?? "Clip 1", labels[1] ?? "Clip 2"];
  }, [clipSync.selectedClips]);

  const lockedDualClip = dualClip && clipSync.lockMode;
  const clipFocusIndex = lockedDualClip ? null : clipSync.clipFocusIndex;

  const lockedProgress = useMemo(() => {
    const [p0, p1] = clipProgresses;
    const [d0, d1] = clipDurations;
    if (d0 > 0.5 && d1 > 0.5 && Math.abs(d0 - d1) > 0.5) {
      return Math.min(p0, p1);
    }
    return Math.max(p0, p1);
  }, [clipProgresses, clipDurations]);
  const lockedDuration = Math.max(clipDurations[0], clipDurations[1]);

  const handleTakeScreenshot = useCallback(() => {
    if (hasClipStage && clipPaneUris.length > 0) {
      const progressForPane = (paneIndex: 0 | 1) => clipProgresses[paneIndex] ?? 0;
      const paneIndexes = resolveScreenshotClipPanes({
        clipCount: clipPaneUris.length,
        clipFocusIndex: clipSync.clipFocusIndex,
      });
      const sources = paneIndexes
        .map((paneIndex) => {
          const uri = clipPaneUris[paneIndex];
          if (!uri) return null;
          return { uri, progressSeconds: progressForPane(paneIndex) };
        })
        .filter((s): s is { uri: string; progressSeconds: number } => !!s);
      if (sources.length > 0) {
        void screenshot.takeScreenshot(sources);
        return;
      }
    }
    void screenshot.takeScreenshot();
  }, [
    clipPaneUris,
    clipProgresses,
    clipSync.clipFocusIndex,
    hasClipStage,
    screenshot,
  ]);

  const activePaneIndex = useMemo((): 0 | 1 => {
    const idx = clipSync.selectedClips.findIndex(
      (c) => clipIdOf(c) === clipSync.activeClipId
    );
    return idx === 1 ? 1 : 0;
  }, [clipSync.activeClipId, clipSync.selectedClips]);

  /** Pane whose intrinsic size drives annotation UV mapping (focused or active clip). */
  const annotationSourcePane = useMemo((): 0 | 1 => {
    if (lockedDualClip && lockedAnnotPane != null) return lockedAnnotPane;
    if (
      dualClip &&
      !lockedDualClip &&
      annotationToolbarOpen &&
      unlockedAnnotPane != null
    ) {
      return unlockedAnnotPane;
    }
    if (clipFocusIndex === 0 || clipFocusIndex === 1) return clipFocusIndex;
    return activePaneIndex;
  }, [
    activePaneIndex,
    annotationToolbarOpen,
    clipFocusIndex,
    dualClip,
    lockedAnnotPane,
    lockedDualClip,
    unlockedAnnotPane,
  ]);

  const syncMeasuredAnnotationRect = useCallback((pane: 0 | 1) => {
    if (!paneLayoutReadyRef.current[pane]) return;
    const local = clipLocalRectRef.current[pane];
    if (!local || local.width <= 0 || local.height <= 0) return;
    const paneOff = paneOffsetRef.current[pane];
    const baseX = clipFrameOffsetRef.current.x + (paneOff?.x ?? 0);
    const baseY = clipFrameOffsetRef.current.y + (paneOff?.y ?? 0);
    setMeasuredAnnotationRect({
      x: baseX + local.x,
      y: baseY + local.y,
      width: local.width,
      height: local.height,
    });
  }, []);

  const handleAnnotationPaneLayout = useCallback(
    (paneIndex: 0 | 1, layout: { x: number; y: number; width: number; height: number }) => {
      paneOffsetRef.current[paneIndex] = { x: layout.x, y: layout.y };
      paneLayoutReadyRef.current[paneIndex] = true;
      if (paneIndex === annotationSourcePane) {
        syncMeasuredAnnotationRect(paneIndex);
      }
    },
    [annotationSourcePane, syncMeasuredAnnotationRect]
  );

  const clipSelectionKey = useMemo(
    () => clipSync.selectedClips.map((c) => clipIdOf(c)).join("|"),
    [clipSync.selectedClips]
  );

  useEffect(() => {
    paneLayoutReadyRef.current = {};
    clipLocalRectRef.current = {};
    paneOffsetRef.current = {};
    setClipPaneVideoRects({});
    setMeasuredAnnotationRect(null);
  }, [clipSelectionKey]);

  /** Single shared clip fills the stage (trainer pick or trainee share). */
  useEffect(() => {
    if (!hasClipStage || clipPaneUris.length !== 1) return;
    if (!clipSync.clipFullscreen && clipSync.clipFocusIndex == null) {
      clipSync.toggleClipFullscreen();
    }
  }, [clipSelectionKey, clipPaneUris.length, hasClipStage, clipSync]);

  /** Dual clips use split view — exit full-stage clip mode. */
  useEffect(() => {
    if (!hasClipStage || clipPaneUris.length < 2) return;
    if (clipSync.clipFocusIndex != null) return;
    if (clipSync.clipFullscreen) {
      clipSync.toggleClipFullscreen();
    }
  }, [clipPaneUris.length, hasClipStage, clipSync]);

  useEffect(() => {
    if (!isTrainer || !dualClip) {
      setLockedAnnotPane(null);
      setUnlockedAnnotPane(null);
      return;
    }
    if (annotationToolbarOpen) {
      if (lockedDualClip) {
        setLockedAnnotPane((prev) => prev ?? activePaneIndex);
      } else {
        setUnlockedAnnotPane((prev) => prev ?? activePaneIndex);
      }
      return;
    }
    setLockedAnnotPane(null);
    setUnlockedAnnotPane(null);
  }, [
    activePaneIndex,
    annotationToolbarOpen,
    dualClip,
    isTrainer,
    lockedDualClip,
  ]);

  const lockedAnnotating =
    isTrainer && lockedDualClip && annotationToolbarOpen && lockedAnnotPane != null;

  useEffect(() => {
    if (lockedAnnotPane == null) return;
    syncMeasuredAnnotationRect(lockedAnnotPane);
  }, [lockedAnnotPane, syncMeasuredAnnotationRect]);

  useEffect(() => {
    if (unlockedAnnotPane == null) return;
    syncMeasuredAnnotationRect(unlockedAnnotPane);
  }, [unlockedAnnotPane, syncMeasuredAnnotationRect]);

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
    canDrawRef,
    annotationTargetUserIdRef,
    emitAnnotationStrokeRef,
  });

  const handleTrainerOverflow = useCallback(
    (action: TrainerOverflowAction) => {
      switch (action) {
        case "screenshot":
          handleTakeScreenshot();
          break;
        case "gallery":
          void screenshot.refreshScreenshots();
          setScreenshotSheetOpen(true);
          break;
        case "lock":
          handleToggleLock();
          break;
        case "audio":
          openAudioOutputPicker();
          break;
        case "record":
          if (instantRecording.trainerRecordingLive) {
            instantRecording.stopTrainerRecording();
          } else {
            instantRecording.toggleTrainerRecording();
          }
          break;
        default:
          break;
      }
    },
    [handleTakeScreenshot, handleToggleLock, instantRecording, openAudioOutputPicker, screenshot]
  );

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
    openHandoff,
    continueAfterWrapUp,
    openPostCallFlow,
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

  const liveLessonUx = useLiveLessonUxState({
    cameraRevoked: inCallPerms.cameraRevoked,
    partnerReconnecting: presence.partnerReconnecting,
    partnerInSession,
    hasRemoteStream: !!remoteStream,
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
    },
    extensionPhase: extensionFlow.state.phase,
    departurePrompt: departure.prompt,
    departureWaitingAfterDecline: departure.waitingAfterDecline,
    departureRejoinSecondsLeft: departure.rejoinSecondsLeft,
    socketReconnectFailed: reconnectFailed,
    joinBlockReason: joinReadiness?.join_block_reason,
    joinCode: joinReadiness?.join_code,
  });

  const meetingStatusBanner = liveLessonUx.statusBanner;
  const timerStatusHint = liveLessonUx.timerHint;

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
  } = useMeetingPipControllers({
    isTrainer,
    winW,
    winH,
    meetingBounds,
    meetingLayout,
    chrome,
    hasClipStage,
    clipSync,
    activeClipUri,
    setClipNaturalSize,
    pipPositionPatch,
    updatePosition,
    hideTile,
    restoreTile,
  });

  const handleAnnotationToggle = useCallback(() => {
    if (annotationToolbarOpen) {
      setAnnotationToolbarOpen(false);
      return;
    }
    if (annotationArmed) {
      setAnnotationArmed(false);
      setAnnotationToolbarOpen(false);
      drawingSync.clearCanvas();
      setAnnotationLayerKey((k) => k + 1);
      drawingSync.setTrainerDrawingEnabled(false);
      return;
    }
    setAnnotationArmed(true);
    setAnnotationToolbarOpen(true);
    drawingSync.setTrainerDrawingEnabled(true);
  }, [annotationArmed, annotationToolbarOpen, drawingSync]);

  const handleAnnotationToolbarDrawingToggle = useCallback(() => {
    if (annotationArmed) {
      setAnnotationArmed(false);
      setAnnotationToolbarOpen(false);
      drawingSync.setTrainerDrawingEnabled(false);
      setAnnotationLayerKey((k) => k + 1);
      return;
    }
    setAnnotationArmed(true);
    drawingSync.setTrainerDrawingEnabled(true);
  }, [annotationArmed, drawingSync]);

  const canDraw =
    isTrainer && annotationArmed && !screenshot.capturing;
  canDrawRef.current = canDraw;
  const bigVideoActive =
    inClipMode
      ? clipSync.clipFullscreen || clipFocusIndex != null
      : inLiveFocus;
  const focusedIsLocal = inLiveFocus && String(meetingLayout.focusedStreamId) === String(myId);

  const handleToggleBigVideo = useCallback(() => {
    if (!isTrainer) return;
    if (inClipMode) {
      if (clipFocusIndex != null) {
        clipSync.setClipFocus(null);
        return;
      }
      clipSync.toggleClipFullscreen();
      return;
    }
    if (inLiveFocus) {
      meetingLayout.clearFocus();
      return;
    }
    meetingLayout.focusStream(peerId);
  }, [
    clipFocusIndex,
    clipSync,
    inClipMode,
    inLiveFocus,
    isTrainer,
    meetingLayout,
    peerId,
  ]);

  const emitAnnotationStroke = useCallback(
    (stroke: Parameters<typeof drawingSync.emitStroke>[0], size: { width: number; height: number }) => {
      const strokePane =
        stroke.paneIndex === 0 || stroke.paneIndex === 1 ? stroke.paneIndex : null;
      if (!inLiveFocus && hasClipStage && strokePane != null) {
        if (lockedDualClip) setLockedAnnotPane(strokePane);
        else setUnlockedAnnotPane(strokePane);
      }
      drawingSync.emitStroke(
        {
          ...stroke,
          color: stroke.color ?? annotationColor,
          width: stroke.width ?? 4,
          paneIndex: inLiveFocus
            ? undefined
            : strokePane ?? annotationSourcePane,
          stage: inLiveFocus ? "live" : hasClipStage ? "clip" : "live",
        },
        size
      );
    },
    [
      annotationColor,
      annotationSourcePane,
      drawingSync,
      hasClipStage,
      inLiveFocus,
      lockedDualClip,
    ]
  );
  emitAnnotationStrokeRef.current = emitAnnotationStroke;
  annotationSourcePaneRef.current = annotationSourcePane;
  const focusedIsRemote = inLiveFocus && String(meetingLayout.focusedStreamId) === String(peerId);

  const annotationStrokes = isTrainer
    ? drawingSync.trainerBufferStrokes
    : drawingSync.remoteStrokes;

  const annotationStage =
    inLiveFocus || !hasClipStage ? ("live" as const) : ("clip" as const);

  const annotationModeRef = useRef<string | null>(null);
  useEffect(() => {
    const mode = inLiveFocus ? "live" : hasClipStage ? "clip" : "default";
    const prev = annotationModeRef.current;
    if (
      prev != null &&
      prev !== mode &&
      (prev === "live" || prev === "clip") &&
      (mode === "live" || mode === "clip")
    ) {
      drawingSync.clearCanvas();
      setAnnotationLayerKey((k) => k + 1);
    }
    annotationModeRef.current = mode;
  }, [drawingSync, hasClipStage, inLiveFocus]);

  useEffect(() => {
    annotationCaptureContextRef.current = { hasClipStage, inLiveFocus };
  }, [hasClipStage, inLiveFocus]);

  useEffect(() => {
    syncMeasuredAnnotationRect(annotationSourcePane);
  }, [annotationSourcePane, annotationToolbarOpen, syncMeasuredAnnotationRect]);


  useEffect(() => {
    const track = localStream?.getVideoTracks?.()?.[0];
    if (!track) {
      setLocalVideoAspect(null);
      return;
    }
    const settings = track.getSettings?.() as { width?: number; height?: number } | undefined;
    if (settings?.width && settings?.height) {
      setLocalVideoAspect({ width: settings.width, height: settings.height });
    }
  }, [localStream]);

  useEffect(() => {
    const track = remoteStream?.getVideoTracks?.()?.[0];
    if (!track) {
      setRemoteVideoAspect(null);
      return;
    }
    const settings = track.getSettings?.() as { width?: number; height?: number } | undefined;
    if (settings?.width && settings?.height) {
      setRemoteVideoAspect({ width: settings.width, height: settings.height });
    }
  }, [remoteStream]);

  const annotationTargetUserId = useMemo(() => {
    if (inLiveFocus) {
      return focusedIsLocal ? myId : peerId;
    }
    return peerId;
  }, [focusedIsLocal, inLiveFocus, myId, peerId]);
  annotationTargetUserIdRef.current = annotationTargetUserId;

  useEffect(() => {
    const stream = inLiveFocus
      ? focusedIsLocal
        ? localStream
        : remoteStream
      : isTrainer
        ? remoteStream
        : localStream;
    screenshotLiveStreamRef.current = stream;
    setScreenshotLiveStream(stream);
  }, [inLiveFocus, focusedIsLocal, isTrainer, localStream, remoteStream]);

  const exitClipMode = useCallback(() => {
    setActiveClipUri(null);
    clipSync.selectClip(null);
    setClipDurations([0, 0]);
    setClipProgresses([0, 0]);
    meetingLayout.clearFocus();
    clipSync.setClipFocus(null);
  }, [clipSync, meetingLayout]);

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
        const already = await hasShownSessionRating(lessonId);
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
      void openPostCallFlow();
    })();
  }, [
    lessonTimer.status,
    pushLocalToast,
    lessonId,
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
        "Your coach shared a session plan. Open Game plans in your locker.";
      setGamePlanBanner({ title, subtitle });
    };
    socket.on("GAME_PLAN_SHARED", onGamePlanShared);
    return () => {
      socket.off("GAME_PLAN_SHARED", onGamePlanShared);
    };
  }, [socket, lessonId, isTrainer]);

  const handleReconnectFailedRejoin = useCallback(() => {
    void endCall();
    onRejoinLesson();
  }, [endCall, onRejoinLesson]);

  const handleReconnectFailedLeave = useCallback(() => {
    void endCall();
    onExit();
  }, [endCall, onExit]);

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

  const networkBannerVisible =
    networkAdaptive.mode !== "normal" ||
    networkAdaptive.videoPausedForNetwork ||
    !!partnerQualityLabel;

  const networkBannerTop =
    chrome.insets.top + (meetingStatusBanner ? 108 : 56) + 8;

  const stackedBannerExtra =
    networkBannerVisible && partnerInSession && bothJoined ? 52 : 0;

  return (
    <View
      style={styles.root}
      pointerEvents="box-none"
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setMeetingBounds({ width, height });
      }}
    >
      <StatusBar barStyle="light-content" />

      <MeetingIosPipHost
        stream={remoteStream}
        enabled={partnerInSession && !!remoteStream}
      />

      {gamePlanBanner && !isTrainer ? (
        <GamePlanStatusPill
          title={gamePlanBanner.title}
          subtitle={gamePlanBanner.subtitle}
          onPress={() => {
            setGamePlanBanner(null);
            navigateToMyLocker();
          }}
          onDismiss={() => setGamePlanBanner(null)}
        />
      ) : null}

      <MeetingClipAnnotationStage
        isTrainer={isTrainer}
        hasClipStage={hasClipStage}
        inLiveFocus={inLiveFocus}
        capturing={screenshot.capturing}
        compositeFrameUris={screenshot.compositeFrameUris}
        compositeHostRef={screenshot.compositeHostRef}
        onCompositeFramesReady={screenshot.onCompositeFramesReady}
        burnInHostRef={burnInHostRef}
        screenshotLiveStream={screenshotLiveStream}
        liveCaptureRef={liveCaptureRef}
        chromeMainPaneTop={chrome.mainPaneTop}
        chromeMainPaneBottom={chrome.mainPaneBottom}
        clipFullscreen={clipSync.clipFullscreen}
        lockedDualClip={lockedDualClip}
        lockedDuration={lockedDuration}
        lockedProgress={lockedProgress}
        clipDurations={clipDurations}
        clipProgresses={clipProgresses}
        activePaneIndex={activePaneIndex}
        annotationArmed={annotationArmed}
        annotationToolbarOpen={annotationToolbarOpen}
        captureTargetRef={screenshot.captureTargetRef}
        focusedIsRemote={focusedIsRemote}
        focusedIsLocal={focusedIsLocal}
        peerUser={peerUser}
        localStream={localStream}
        remoteStream={remoteStream}
        cameraEnabled={cameraEnabled}
        remoteCameraOff={remoteCameraOff}
        peerDisplayName={peerDisplayName}
        clearFocus={() => meetingLayout.clearFocus()}
        dualClip={dualClip}
        clipFrameOffsetRef={clipFrameOffsetRef}
        syncMeasuredAnnotationRect={syncMeasuredAnnotationRect}
        annotationSourcePane={annotationSourcePane}
        clipPaneUris={clipPaneUris}
        makeClipPlayerProps={makeClipPlayerProps}
        isPlaying={clipSync.isPlaying}
        onLockedTogglePlay={handleLockedClipTogglePlay}
        onLockedSeek={handleLockedClipSeek}
        handleAnnotationPaneLayout={handleAnnotationPaneLayout}
        lockedAnnotating={lockedAnnotating}
        lockedAnnotPane={lockedAnnotPane}
        clipScreenshotLabels={clipScreenshotLabels}
        selectedClips={clipSync.selectedClips}
        isClipPlaying={clipSync.isClipPlaying}
        onClipTogglePlay={handleClipTogglePlay}
        onClipSeek={handleClipSeek}
        clipFocusIndex={clipFocusIndex}
        setClipFocus={clipSync.setClipFocus}
        paneOffsetRef={paneOffsetRef}
        paneLayoutReadyRef={paneLayoutReadyRef}
        activeClipUri={activeClipUri}
        onSingleTogglePlay={handleSingleClipTogglePlay}
        authUser={authUser}
        myId={myId}
        peerId={peerId}
        meetingBounds={meetingBounds}
        safeTop={chrome.insets.top}
        pipReservedBottom={chrome.pipSafeBottom}
        defaultLiveLocalPipPosition={defaultLiveLocalPipPosition}
        defaultLiveLocalPipSize={defaultLiveLocalPipSize}
        localPipHidden={
          meetingLayout.tiles.local.hidden || isTileHidden("local")
        }
        localPipHiddenEdge={meetingLayout.tiles.local.hiddenEdge ?? "right"}
        onLocalPipPositionChange={handleDefaultLivePipMove}
        onLocalPipHide={handleDefaultLivePipHide}
        onLocalPipRestore={handleDefaultLivePipRestore}
        focusStream={meetingLayout.focusStream}
        localStreamOffHint={localStreamOffHint}
        canDraw={canDraw}
        annotationLayerKey={annotationLayerKey}
        annotationTool={annotationTool}
        annotationColor={annotationColor}
        annotationStrokes={annotationStrokes}
        annotationTargetUserId={annotationTargetUserId}
        emitAnnotationStroke={emitAnnotationStroke}
        styles={styles}
      />

      {meetingStatusBanner && !statusBannerDismissed ? (
        <MeetingJoinBanner
          message={meetingStatusBanner.message}
          variant={meetingStatusBanner.variant}
          topOffset={chrome.insets.top + 48}
          onDismiss={() => setStatusBannerDismissed(true)}
        />
      ) : null}

      {partnerInSession && bothJoined && !networkBannerDismissed ? (
        <NetworkLessonBanner
          mode={networkAdaptive.mode}
          videoPausedForNetwork={networkAdaptive.videoPausedForNetwork}
          partnerQualityLabel={partnerQualityLabel}
          usingRelay={networkAdaptive.usingRelay}
          topOffset={networkBannerTop}
          onDismiss={() => setNetworkBannerDismissed(true)}
          onTurnVideoBackOn={() => {
            networkAdaptive.markManualVideoRestore();
            if (!cameraEnabled) toggleCamera();
          }}
        />
      ) : null}

      {!isTrainer && partnerInSession ? (
        <MeetingPaymentSummaryChip
          sessionId={lessonId}
          enabled={partnerInSession}
          escrowMilestone={escrowMilestone}
          topOffset={
            chrome.insets.top +
            (meetingStatusBanner ? 108 : 56) +
            stackedBannerExtra +
            (!isTrainer ? 44 : 0)
          }
        />
      ) : null}

      <MeetingPeerJoinedToast topOffset={chrome.insets.top + (meetingStatusBanner ? 108 : 48)} />

      {inLiveFocus ? (
        <>
          <DraggableVideoPip
            tileId={focusedIsLocal ? "remote" : "local"}
            user={focusedIsLocal ? peerUser : null}
            stream={focusedIsLocal ? remoteStream : localStream}
            isStreamOff={
              focusedIsLocal
                ? !remoteStream || remoteCameraOff
                : !cameraEnabled || !localStream
            }
            streamOffHint={focusedIsLocal ? remoteStreamOffHint : localStreamOffHint}
            muted={!focusedIsLocal}
            fallbackLabel={focusedIsLocal ? peerDisplayName : "You"}
            tabLabel={focusedIsLocal ? peerDisplayName.split(" ")[0] || "Partner" : "You"}
            bounds={pipBounds}
            safeTop={chrome.insets.top}
            safeBottom={chrome.insets.bottom}
            pipReservedBottom={chrome.pipSafeBottom}
            position={focusPipPosition}
            isHidden={false}
            hiddenEdge={meetingLayout.focusPip.hiddenEdge ?? "right"}
            width={focusPipSize.w}
            height={focusPipSize.h}
            disabled={!isTrainer}
            onPositionChange={(pos) => {
              meetingLayout.updateFocusPip(pipPositionPatch(pos, focusPipSize));
            }}
            onHide={(_edge, _last) => {}}
            onRestore={() => {}}
            onExpand={
              isTrainer
                ? () => meetingLayout.focusStream(focusedIsLocal ? peerId : myId)
                : undefined
            }
            onSizeChange={(w, h) => {
              if (isTrainer) {
                meetingLayout.updateFocusPip(
                  pipPositionPatch(focusPipPosition, { w, h })
                );
              }
            }}
            zIndex={46}
          />
          {inClipMode && activeClipUri ? (
            <ClipMiniPip
              uri={activeClipUri}
              label="Clips"
              isPlaying={clipSync.isPlaying}
              bottomOffset={chrome.pipSafeBottom}
              onPress={() => {
                if (isTrainer) meetingLayout.clearFocus();
              }}
            />
          ) : null}
        </>
      ) : inClipMode && !annotationToolbarOpen ? (
        /* Bottom-docked video strip — both participants always visible above the action bar */
        <DualVideoStrip
          localUser={
            authUser
              ? {
                  _id: String((authUser as any)._id ?? myId),
                  fullname: (authUser as any).fullname ?? (authUser as any).fullName,
                  profile_picture: (authUser as any).profile_picture,
                }
              : null
          }
          remoteUser={peerUser}
          localStream={localStream}
          remoteStream={remoteStream}
          localStreamOff={!cameraEnabled || !localStream || networkHideLocalPip}
          remoteStreamOff={!remoteStream || remoteCameraOff}
          localStreamOffHint={localStreamOffHint}
          remoteStreamOffHint={remoteStreamOffHint}
          peerDisplayName={peerDisplayName}
          bounds={meetingBounds}
          safeTop={chrome.insets.top}
          pipReservedBottom={chrome.pipSafeBottom}
          collapsedBottom={chrome.cameraStripCollapsedBottom}
          collapsed={meetingLayout.cameraStripCollapsed}
          onCollapsedChange={meetingLayout.setCameraStripCollapsed}
          showCollapseControl={isTrainer}
          pipDragDisabled={!isTrainer}
          localPip={{
            position: clipModeLocalPipPosition,
            size: clipModeLocalPipSize,
            hidden:
              meetingLayout.tiles.local.hidden || isTileHidden("local"),
            hiddenEdge: meetingLayout.tiles.local.hiddenEdge ?? "right",
            onPositionChange: (pos) => handleClipModePipMove("local", pos),
            onHide: (edge, last) => handleClipModePipHide("local", edge, last),
            onRestore: () => handleClipModePipRestore("local"),
          }}
          remotePip={{
            position: clipModeRemotePipPosition,
            size: clipModeRemotePipSize,
            hidden:
              meetingLayout.tiles.remote.hidden || isTileHidden("remote"),
            hiddenEdge: meetingLayout.tiles.remote.hiddenEdge ?? "left",
            onPositionChange: (pos) => handleClipModePipMove("remote", pos),
            onHide: (edge, last) => handleClipModePipHide("remote", edge, last),
            onRestore: () => handleClipModePipRestore("remote"),
          }}
          onTapLocal={isTrainer ? () => meetingLayout.focusStream(myId) : undefined}
          onTapRemote={isTrainer ? () => meetingLayout.focusStream(peerId) : undefined}
          pipZIndex={46}
        />
      ) : null}

      {instantRecording.showRecordingBar ? (
        <RecordingBar
          active
          onStop={
            isTrainer ? instantRecording.stopTrainerRecording : undefined
          }
        />
      ) : null}

      {!isTrainer && instantRecording.traineeNoticeOpen ? (
        <MeetingRecordingTraineeNotice
          top={chrome.insets.top + 100}
          onDismiss={instantRecording.dismissTraineeNotice}
        />
      ) : null}

      {instantRecording.uploading ? (
        <MeetingRecordingUploadNotice top={chrome.insets.top + 100} />
      ) : null}

      {/* Connection quality pill - overlay above the timer in top-left */}
      <View
        pointerEvents="box-none"
        style={{
          position: "absolute",
          top: chrome.topChrome,
          left: 12,
          zIndex: 20,
        }}
      >
        <ConnectionQualityPill
          videoPausedForNetwork={networkAdaptive.videoPausedForNetwork}
        />
        {!isTrainer ? (
          <View style={{ marginTop: 8 }}>
            <MeetingTopToolButton
              onPress={openAudioOutputPicker}
              label={`Audio: ${audioRoute.routeLabel}`}
            >
              <Ionicons name="volume-high-outline" size={16} color={meetingTheme.text} />
            </MeetingTopToolButton>
          </View>
        ) : null}
      </View>

      {/* Top chrome */}
      <TimeRemaining
        remainingSeconds={lessonTimer.remainingSeconds}
        isAuthoritative={lessonTimer.isAuthoritative}
        status={lessonTimer.status}
        bothUsersJoined={bothUsersForTimer}
        statusHint={timerStatusHint}
        showCoachControls={isTrainer}
        variant={isInstant ? "instant" : "scheduled"}
        timerLabel="Timer"
        topInset={chrome.topChrome}
        alignRight
        onStart={lessonTimer.requestStart}
        onPause={lessonTimer.requestPause}
        onResume={lessonTimer.requestResume}
        onCrossThreshold={onTimerCrossThreshold}
        leadingTools={
          isTrainer && partnerInSession ? (
            <MeetingTrainerOverflowMenu
              disabled={screenshot.capturing}
              onSelect={handleTrainerOverflow}
              items={[
                ...(instantRecording.showTrainerRecordingOptIn && isInstant
                  ? [
                      {
                        id: "record" as const,
                        label:
                          lessonTimer.status === "waiting"
                            ? instantRecording.trainerRecordingEnabled
                              ? "Recording enabled"
                              : "Enable recording"
                            : instantRecording.trainerRecordingLive
                              ? "Stop recording"
                              : instantRecording.trainerRecordingEnabled
                                ? "Start recording"
                                : "Enable recording",
                        icon: "radio-button-on" as keyof typeof Ionicons.glyphMap,
                        active:
                          instantRecording.trainerRecordingLive ||
                          instantRecording.trainerRecordingEnabled,
                      },
                    ]
                  : []),
                ...(clipSync.selectedClips.length === 2
                  ? [
                      {
                        id: "lock" as const,
                        label: clipSync.lockMode ? "Unlock clips" : "Lock clips",
                        icon: (clipSync.lockMode
                          ? "lock-closed"
                          : "lock-open-outline") as keyof typeof Ionicons.glyphMap,
                        active: clipSync.lockMode,
                      },
                    ]
                  : []),
                {
                  id: "screenshot",
                  label: "Take screenshot",
                  icon: "camera-outline",
                  disabled: screenshot.capturing,
                },
                {
                  id: "gallery",
                  label: "View captures",
                  icon: "images-outline",
                },
                {
                  id: "audio",
                  label: `Audio · ${audioRoute.routeLabel}`,
                  icon: "volume-high-outline",
                },
              ]}
            />
          ) : !isTrainer && joinReadiness?.extension_preview?.allowed ? (
            <MeetingTopToolButton
              onPress={() => setTraineeExtendOpen(true)}
              label="Extend session"
            >
              <Ionicons name="add-circle-outline" size={18} color={meetingTheme.text} />
            </MeetingTopToolButton>
          ) : undefined
        }
      />

      {isTrainer && annotationToolbarOpen ? (
        <AnnotationToolbar
          tool={annotationTool}
          strokeColor={annotationColor}
          onToolChange={setAnnotationTool}
          onColorChange={setAnnotationColor}
          drawingEnabled={annotationArmed}
          onToggleDrawing={handleAnnotationToolbarDrawingToggle}
          onClear={() => {
            drawingSync.clearCanvas();
          }}
          onUndo={() => {
            drawingSync.undoLastStroke();
          }}
          canUndo={drawingSync.canUndo}
          bottomOffset={chrome.annotationToolbarBottom}
          onLayoutHeight={setMeasuredAnnotationToolbarHeight}
        />
      ) : null}

      {/* Bottom chrome */}
      <View
        pointerEvents={reconnectFailed ? "none" : "auto"}
        style={{ opacity: reconnectFailed ? 0.35 : 1 }}
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          if (h > 0 && Math.abs(h - measuredActionBarHeight) > 2) {
            setMeasuredActionBarHeight(h);
          }
        }}
      >
      <ActionButtons
        isTrainer={isTrainer}
        bottomInset={chrome.bottomChrome}
        audioRouteLabel={audioRoute.routeLabel}
        onToggleAudioRoute={isTrainer ? undefined : audioRoute.toggleAudioRoute}
        onEndCall={confirmExit}
        inClipMode={inClipMode}
        onToggleBigVideo={
          isTrainer &&
          (!inClipMode || (dualClip && (clipFocusIndex != null || clipSync.clipFullscreen)))
            ? handleToggleBigVideo
            : undefined
        }
        bigVideoActive={bigVideoActive}
        onExitClipMode={isTrainer ? exitClipMode : undefined}
        annotationArmed={annotationArmed}
        onToggleDrawing={isTrainer ? handleAnnotationToggle : undefined}
        onScreenshot={isTrainer ? handleTakeScreenshot : undefined}
        screenshotCapturing={screenshot.capturing}
        onOpenClipPicker={() => setPickerOpen(true)}
        cameraStripCollapsed={meetingLayout.cameraStripCollapsed}
        onToggleCameraStrip={
          inClipMode
            ? () =>
                meetingLayout.setCameraStripCollapsed(
                  !meetingLayout.cameraStripCollapsed
                )
            : undefined
        }
      />
      </View>

      {reconnectFailed ? (
        <ReconnectFailedOverlay
          onRejoin={handleReconnectFailedRejoin}
          onLeave={handleReconnectFailedLeave}
        />
      ) : null}

      {lastError && !errorBannerDismissed ? (
        <MeetingErrorBanner
          top={chrome.insets.top + (reconnectFailed ? 56 : 8)}
          lastError={lastError}
          joinDeniedCanTakeOver={!!joinDeniedCanTakeOver}
          onTakeOver={requestCallTakeover}
          onDismiss={() => {
            setErrorBannerDismissed(true);
            clearLastError();
          }}
        />
      ) : null}


      <MeetingSessionModals
        lessonId={lessonId}
        isTrainer={isTrainer}
        accountType={accountType}
        myId={myId}
        peerId={peerId}
        peerDisplayName={peerDisplayName}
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
        departure={departure}
        setPartnerStayedAfterDeparture={setPartnerStayedAfterDeparture}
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
        onExit={onExit}
      />

      {partnerStayedAfterDeparture && !departure.prompt && !awaitingPartnerEnd ? (
        <MeetingPartnerStayedBanner
          isTrainer={isTrainer}
          onLeave={() => {
            void stashPendingSessionRating(lessonId);
            void stashDepartedStaySession(lessonId);
            setLastInterruptedSession(null);
            onExit();
          }}
        />
      ) : null}

      {awaitingPartnerEnd && !departure.prompt && !postCallFlowStarted ? (
        <MeetingInitiatorWaitingOverlay
          isTrainer={isTrainer}
          canSkipWaiting={initiatorCanSkipWaiting}
          onContinue={() => {
            void openPostCallFlow();
          }}
        />
      ) : null}

      {departure.waitingAfterDecline ? (
        <MeetingWaitingAfterDeclineBanner
          isTrainer={isTrainer}
          rejoinSecondsLeft={departure.rejoinSecondsLeft}
          showConcernButton={!!departure.showConcernButton}
          raisingConcern={!!departure.raisingConcern}
          concernRaisedAt={departure.status?.concernRaisedAt}
          onRaiseConcern={() => void departure.raiseConcern()}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: meetingTheme.background,
  },
  mainPane: {
    flex: 1,
    paddingHorizontal: 12,
  },
  mainPaneFullscreen: {
    paddingHorizontal: 0,
  },
  clipFrame: {
    flex: 1,
    overflow: "hidden",
    borderRadius: 16,
    backgroundColor: meetingTheme.surface,
    borderWidth: 1,
    borderColor: meetingTheme.border,
  },
  captureSurface: {
    flex: 1,
    position: "relative",
    overflow: "hidden",
  },
  liveStage: {
    flex: 1,
  },
  livePlaceholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: meetingTheme.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: meetingTheme.border,
  },
  livePlaceholderTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: meetingTheme.text,
    textAlign: "center",
  },
  livePlaceholderSub: {
    marginTop: 8,
    fontSize: 14,
    color: meetingTheme.textMuted,
    textAlign: "center",
    lineHeight: 20,
  },
  clipFrameDual: {
    borderRadius: 12,
  },
  singleClip: {
    flex: 1,
    overflow: "hidden",
    flexDirection: "column",
  },
  singleClipPlayer: {
    flex: 1,
    position: "relative",
    minHeight: 200,
  },
  singleClipControlsDock: {
    flexShrink: 0,
    paddingHorizontal: 4,
    paddingTop: 4,
    paddingBottom: 4,
    backgroundColor: meetingTheme.clipStage,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: meetingTheme.clipStageBorder,
  },
  dualColumn: {
    flex: 1,
    flexDirection: "column",
    gap: 6,
  },
  dualPane: {
    flex: 1,
    overflow: "hidden",
    borderRadius: 12,
    backgroundColor: meetingTheme.surface,
    minHeight: 120,
  },
  dualPaneFocused: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: meetingTheme.background,
    padding: 24,
    gap: 12,
  },
  centerText: { color: meetingTheme.textMuted, textAlign: "center", fontSize: 14 },
  centerTitle: {
    color: meetingTheme.text,
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
  },
  permBtn: {
    marginTop: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: meetingTheme.navy,
  },
  permBtnSecondary: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: meetingTheme.controlBorderStrong,
  },
  permBtnText: { color: meetingTheme.text, fontWeight: "600", fontSize: 15 },
  permBtnTextSecondary: { color: meetingTheme.textMuted },
  errorBanner: {
    position: "absolute",
    left: 16,
    right: 16,
    backgroundColor: meetingTheme.errorBannerBg,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    gap: 8,
    zIndex: 30,
    flexDirection: "row",
    alignItems: "flex-start",
  },
  errorText: { color: meetingTheme.text, fontSize: 13 },
  errorBannerBody: { flex: 1, gap: 8 },
  errorDismissBtn: {
    padding: 2,
    marginLeft: 4,
  },
  takeoverBtn: {
    alignSelf: "flex-start",
    backgroundColor: meetingTheme.controlBgActive,
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  takeoverBtnText: { color: meetingTheme.text, fontSize: 13, fontWeight: "700" },
  coachChipRow: {
    position: "absolute",
    top: 8,
    alignSelf: "center",
    zIndex: 12,
  },
  coachChipRowDraw: {
    top: 40,
  },
  traineeClipSyncRow: {
    position: "absolute",
    top: 8,
    left: 16,
    right: 16,
    zIndex: 12,
  },
  traineeClipSyncTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: meetingTheme.syncTrackBg,
    overflow: "hidden",
  },
  traineeClipSyncFill: {
    height: 3,
    borderRadius: 2,
    backgroundColor: meetingTheme.syncTrackFill,
  },
  departureWaitOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 80,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: meetingTheme.pipShadow,
    padding: 24,
  },
  departureWaitCard: {
    backgroundColor: meetingTheme.modalSurface,
    borderRadius: 16,
    padding: 20,
    gap: 8,
    maxWidth: 320,
  },
  departureWaitTitle: {
    color: meetingTheme.text,
    fontSize: 18,
    fontWeight: "700",
  },
  departureWaitBody: {
    color: meetingTheme.textTertiary,
    fontSize: 14,
    lineHeight: 20,
  },
  captureOverlay: {
    position: "absolute",
    top: 12,
    right: 12,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: meetingTheme.scrim,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 20,
  },
  recordNotice: {
    position: "absolute",
    left: 16,
    right: 16,
    zIndex: 26,
    alignItems: "center",
  },
  recordNoticeCard: {
    maxWidth: 340,
    width: "100%",
    backgroundColor: meetingTheme.recordNoticeBg,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: meetingTheme.recordNoticeBorder,
  },
  recordNoticeTitle: {
    color: meetingTheme.text,
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 6,
  },
  recordNoticeBody: {
    color: meetingTheme.bannerBody,
    fontSize: 13,
    lineHeight: 18,
  },
  recordNoticeBtn: {
    marginTop: 12,
    alignSelf: "flex-end",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: meetingTheme.accent,
  },
  recordNoticeBtnText: {
    color: meetingTheme.onPrimary,
    fontSize: 13,
    fontWeight: "700",
  },
  departureWaitBanner: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 120,
    backgroundColor: meetingTheme.departureBannerBg,
    borderRadius: 12,
    padding: 14,
    zIndex: 40,
  },
  departureConcernBtn: {
    marginTop: 10,
    alignSelf: "flex-start",
    backgroundColor: meetingTheme.danger,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  departureConcernBtnMuted: {
    backgroundColor: meetingTheme.dangerMuted,
  },
  departureConcernBtnText: {
    color: meetingTheme.text,
    fontSize: 13,
    fontWeight: "700",
  },
});
