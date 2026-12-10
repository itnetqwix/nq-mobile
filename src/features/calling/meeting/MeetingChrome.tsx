import React, { useEffect } from "react";
import { Image, View } from "react-native";
import Animated, { FadeInDown, FadeInUp } from "react-native-reanimated";

import {
  AnnotationToolbar,
} from "../annotation";
import { ActionButtons } from "../components/ActionButtons";
import { MeetingExtendChip } from "../components/MeetingExtendChip";
import { RecordingBar } from "../components/RecordingBar";
import { TimeRemaining } from "../components/TimeRemaining";
import {
  MeetingTrainerOverflowMenu,
  type TrainerOverflowAction,
} from "../components/MeetingTrainerOverflowMenu";
import { meetingTheme } from "../meetingTheme";
import { brandImages } from "../../../constants/images";
import { EXTEND_PROMPT_SECONDS } from "../sessionExtensionWindows";
import type { ExtensionPhase } from "../sessionExtensionFlowLogic";
import { LESSON_SESSION_PHASE } from "../../../lib/sessions/sessionContract";
import type { LessonSessionPhase } from "../../../lib/sessions/sessionContract";
import type { LessonTimerStatus } from "../useLessonTimer";
import type { RecordingUiState } from "../useInstantLessonRecording";
import {
  MeetingRecordingTraineeNotice,
  MeetingRecordingUploadErrorNotice,
} from "./MeetingInlineBanners";
import { RecordingUploadPill } from "../components/RecordingUploadPill";
import { MeetingTopToolButton } from "./MeetingTopToolButton";
import { durations } from "../../../theme/motion";
import { useReduceMotion } from "../../../lib/a11y";
import { Icon } from "@/components/ui";

type ChromeInsets = {
  top: number;
  bottom: number;
};

type InstantRecordingChrome = {
  /** LiveKit server recording confirmed live (webhook / readiness). */
  serverEgressLive?: boolean;
  showRecordingBar: boolean;
  stopTrainerRecording: () => void;
  stopRecording: () => void;
  toggleRecording: () => void;
  openStartFlow?: () => void;
  requestPause?: () => void;
  requestResume?: () => void;
  requestStop?: () => void;
  recordingUiState?: RecordingUiState;
  elapsedSeconds?: number;
  canPauseRecording?: boolean;
  /** LiveKit: server records; client has no pause/stop. */
  serverEgress?: boolean;
  serverEgressFailed?: boolean;
  traineeNoticeOpen: boolean;
  dismissTraineeNotice: () => void;
  uploading: boolean;
  uploadError?: string | null;
  retryUpload?: () => void;
  clearUploadError?: () => void;
  showRecordingOptIn: boolean;
  showTrainerRecordingOptIn: boolean;
  trainerRecordingEnabled: boolean;
  trainerRecordingLive: boolean;
  localRecordingLive: boolean;
  peerRecordingLive?: boolean;
  canRecord: boolean;
  recordButtonDisabled?: boolean;
  recordButtonTitle?: string;
  gateLoadError?: string | null;
  refreshGate?: () => void | Promise<unknown>;
  clearGateLoadError?: () => void;
};

type LessonTimerChrome = {
  remainingSeconds: number | null;
  isAuthoritative: boolean;
  status: LessonTimerStatus;
  requestStart: () => void;
  requestPause: () => void;
  requestResume: () => void;
};

type DrawingSyncChrome = {
  clearCanvas: () => void;
  undoLastStroke: () => void;
  canUndo: boolean;
};

/** Top/bottom meeting chrome: timer, overflow, annotation toolbar, action bar, recording. */
export function MeetingChrome(props: {
  isTrainer: boolean;
  isInstant: boolean;
  partnerInSession: boolean;
  reconnectFailed: boolean;
  chrome: {
    insets: ChromeInsets;
    topChrome: number;
    bottomChrome: number;
    annotationToolbarBottom: number;
  };
  networkAdaptive: { videoPausedForNetwork: boolean };
  audioRoute: { routeLabel: string; toggleAudioRoute: () => void };
  openAudioOutputPicker: () => void;
  instantRecording: InstantRecordingChrome;
  lessonTimer: LessonTimerChrome;
  bothUsersForTimer: boolean;
  timerStatusHint?: string | null;
  startingInSeconds?: number | null;
  onTimerCrossThreshold: (key: "five" | "two" | "one" | "thirty") => void;
  screenshotCapturing: boolean;
  handleTrainerOverflow: (action: TrainerOverflowAction) => void;
  clipLockMode: boolean;
  joinReadinessExtensionAllowed: boolean;
  extensionPhase: ExtensionPhase;
  /** Number of minutes in the current pending/accepted extension request. */
  extensionRequestedMinutes?: number | null;
  videoReadinessPhase?: LessonSessionPhase | null;
  onResetExtensionFlow?: () => void;
  setTraineeExtendOpen: (open: boolean) => void;
  annotationToolbarOpen: boolean;
  annotationTool: any;
  annotationColor: string;
  annotationArmed: boolean;
  setAnnotationTool: (tool: any) => void;
  setAnnotationColor: (color: string) => void;
  handleAnnotationToolbarDrawingToggle: () => void;
  drawingSync: DrawingSyncChrome;
  setMeasuredAnnotationToolbarHeight: (h: number) => void;
  measuredActionBarHeight: number;
  setMeasuredActionBarHeight: (h: number) => void;
  confirmExit: () => void;
  inClipMode: boolean;
  dualClip: boolean;
  handleToggleClipLock?: () => void;
  exitClipMode?: () => void;
  handleAnnotationToggle?: () => void;
  handleTakeScreenshot?: () => void;
  setPickerOpen: (open: boolean) => void;
  cameraStripCollapsed: boolean;
  setCameraStripCollapsed: (collapsed: boolean) => void;
  liveCameraStacked?: boolean;
  onToggleLiveCameraLayout?: () => void;
  /** Opens the Report / Block menu for the other person in the lesson. */
  onReportPeer?: () => void;
}) {
  const {
    isTrainer,
    isInstant,
    partnerInSession,
    reconnectFailed,
    chrome,
    audioRoute,
    openAudioOutputPicker,
    instantRecording,
    lessonTimer,
    bothUsersForTimer,
    timerStatusHint,
    startingInSeconds = null,
    onTimerCrossThreshold,
    screenshotCapturing,
    handleTrainerOverflow,
    clipLockMode,
    joinReadinessExtensionAllowed,
    extensionPhase,
    extensionRequestedMinutes = null,
    videoReadinessPhase = null,
    onResetExtensionFlow,
    setTraineeExtendOpen,
    annotationToolbarOpen,
    annotationTool,
    annotationColor,
    annotationArmed,
    setAnnotationTool,
    setAnnotationColor,
    handleAnnotationToolbarDrawingToggle,
    drawingSync,
    setMeasuredAnnotationToolbarHeight,
    measuredActionBarHeight,
    setMeasuredActionBarHeight,
    confirmExit,
    inClipMode,
    dualClip,
    handleToggleClipLock,
    exitClipMode,
    handleAnnotationToggle,
    handleTakeScreenshot,
    setPickerOpen,
    cameraStripCollapsed,
    setCameraStripCollapsed,
    liveCameraStacked,
    onToggleLiveCameraLayout,
    onReportPeer,
  } = props;

  const reduceMotion = useReduceMotion();
  const topEnter = reduceMotion ? undefined : FadeInDown.duration(durations.base);
  const bottomEnter = reduceMotion ? undefined : FadeInUp.duration(durations.base);

  const extensionInProgress =
    extensionPhase === "requesting" ||
    extensionPhase === "awaiting_trainer" ||
    extensionPhase === "awaiting_payment" ||
    extensionPhase === "paying";

  const withinExtendWindow =
    lessonTimer.remainingSeconds == null
      ? joinReadinessExtensionAllowed
      : lessonTimer.remainingSeconds <= EXTEND_PROMPT_SECONDS;

  const showTraineeExtendIdle =
    !isTrainer &&
    lessonTimer.status !== "ended" &&
    withinExtendWindow &&
    (extensionPhase === "idle" ||
      extensionPhase === "cancelled" ||
      extensionPhase === "rejected" ||
      extensionPhase === "expired" ||
      extensionPhase === "error" ||
      extensionPhase === "applied");

  const showTraineeExtend =
    !isTrainer &&
    lessonTimer.status !== "ended" &&
    (extensionInProgress || showTraineeExtendIdle);

  const recordingUiState =
    instantRecording.recordingUiState ??
    (instantRecording.localRecordingLive ? "recording" : "idle");

  const showRecordingOptIn =
    !!instantRecording.showRecordingOptIn ||
    !!instantRecording.showTrainerRecordingOptIn;

  const showRecordingActive =
    instantRecording.localRecordingLive ||
    recordingUiState === "starting" ||
    recordingUiState === "recording" ||
    recordingUiState === "paused" ||
    recordingUiState === "finalizing";

  const serverEgressFailed = !!instantRecording.serverEgressFailed;
  const serverEgressLive = !!instantRecording.serverEgressLive && !serverEgressFailed;
  const showRecordingControls =
    showRecordingOptIn || showRecordingActive || serverEgressFailed || serverEgressLive;

  const recordingBar = (
    <RecordingBar
      visible={showRecordingOptIn || showRecordingActive}
      uiState={recordingUiState}
      elapsedSeconds={instantRecording.elapsedSeconds ?? 0}
      disabled={
        !!instantRecording.recordButtonDisabled &&
        !instantRecording.localRecordingLive
      }
      onStart={() => {
        if (instantRecording.openStartFlow) {
          instantRecording.openStartFlow();
        } else {
          instantRecording.toggleRecording();
        }
      }}
      onPause={() => instantRecording.requestPause?.()}
      onResume={() => instantRecording.requestResume?.()}
      onStop={() => {
        if (instantRecording.requestStop) {
          instantRecording.requestStop();
        } else {
          instantRecording.stopRecording();
        }
      }}
      canPause={
        !instantRecording.serverEgress &&
        instantRecording.canPauseRecording !== false
      }
      canStop={!instantRecording.serverEgress}
      failed={serverEgressFailed}
      serverLive={serverEgressLive}
    />
  );

  const topToolbar = (
    <>
      {showRecordingControls ? recordingBar : null}
      {showTraineeExtend ? (
        <MeetingExtendChip
          phase={extensionPhase}
          requestedMinutes={extensionRequestedMinutes}
          onPress={() => setTraineeExtendOpen(true)}
          onResetFlow={onResetExtensionFlow}
        />
      ) : null}
      {!isTrainer ? (
        <MeetingTopToolButton
          onPress={openAudioOutputPicker}
          label={`Audio: ${audioRoute.routeLabel}`}
        >
          <Icon name="volume-high-outline" size={16} color={meetingTheme.chromeIcon} />
        </MeetingTopToolButton>
      ) : null}
      {onReportPeer && partnerInSession ? (
        <MeetingTopToolButton onPress={onReportPeer} label="Report or block">
          <Icon name="flag-outline" size={16} color={meetingTheme.chromeIcon} />
        </MeetingTopToolButton>
      ) : null}
      {isTrainer && partnerInSession ? (
        <MeetingTrainerOverflowMenu
          disabled={screenshotCapturing}
          onSelect={handleTrainerOverflow}
          items={[
            {
              id: "audio",
              label: `Audio · ${audioRoute.routeLabel}`,
              icon: "volume-high-outline",
            },
            {
              id: "screenshots",
              label: "Screenshot gallery",
              icon: "images-outline",
            },
          ]}
        />
      ) : null}
    </>
  );

  return (
    <>
      {/* Peer-recording copy removed — lasting cue is the self-PiP recording icon. */}
      {instantRecording.traineeNoticeOpen &&
      !(
        instantRecording.localRecordingLive || instantRecording.peerRecordingLive
      ) ? (
        <MeetingRecordingTraineeNotice
          top={chrome.insets.top + 100}
          onDismiss={instantRecording.dismissTraineeNotice}
        />
      ) : null}

      <RecordingUploadPill
        host="meeting"
        top={chrome.insets.top + 100}
        suppress={lessonTimer.status !== "ended"}
      />

      {instantRecording.uploadError ? (
        <MeetingRecordingUploadErrorNotice
          top={chrome.insets.top + 100}
          title="Recording not saved"
          message={instantRecording.uploadError}
          onDismiss={() => instantRecording.clearUploadError?.()}
        />
      ) : instantRecording.gateLoadError ? (
        <MeetingRecordingUploadErrorNotice
          top={chrome.insets.top + 100}
          title="Recording unavailable"
          message={instantRecording.gateLoadError}
          onRetry={() => void instantRecording.refreshGate?.()}
          onDismiss={() => instantRecording.clearGateLoadError?.()}
        />
      ) : null}

      {/* Top chrome mirrors web: tool cluster + timer on the top-right lane. */}
      <Animated.View
        entering={topEnter}
        pointerEvents="box-none"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 50,
          elevation: 10,
        }}
      >
      <TimeRemaining
        remainingSeconds={lessonTimer.remainingSeconds}
        isAuthoritative={lessonTimer.isAuthoritative}
        status={lessonTimer.status}
        bothUsersJoined={bothUsersForTimer}
        statusHint={timerStatusHint}
        startingInSeconds={startingInSeconds}
        showCoachControls={isTrainer && !isInstant}
        variant={isInstant ? "instant" : "scheduled"}
        timerLabel={isInstant ? "Lesson time" : "Time remaining"}
        topInset={chrome.topChrome - 2}
        alignRight
        onStart={
          !isInstant &&
          isTrainer &&
          lessonTimer.status === "waiting" &&
          bothUsersForTimer &&
          (videoReadinessPhase === LESSON_SESSION_PHASE.COUNTDOWN ||
            videoReadinessPhase === LESSON_SESSION_PHASE.BOTH_READY ||
            videoReadinessPhase === LESSON_SESSION_PHASE.LIVE)
            ? lessonTimer.requestStart
            : undefined
        }
        onPause={
          !isInstant && isTrainer && lessonTimer.status === "running"
            ? lessonTimer.requestPause
            : undefined
        }
        onResume={
          !isInstant && isTrainer && lessonTimer.status === "paused"
            ? lessonTimer.requestResume
            : undefined
        }
        onCrossThreshold={onTimerCrossThreshold}
        leadingTools={
          <Image
            source={brandImages.netqwixFullLogo}
            style={{ height: 36, width: 104 }}
            resizeMode="contain"
            accessibilityLabel="NetQwix"
          />
        }
        toolbarSlot={
          showRecordingControls || showTraineeExtend || partnerInSession
            ? topToolbar
            : undefined
        }
        stackToolbarBelowTimer={false}
      />
      </Animated.View>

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
          lockMode={clipLockMode}
          canLock={!!(inClipMode && dualClip)}
          onToggleLock={
            inClipMode && dualClip ? handleToggleClipLock : undefined
          }
          bottomOffset={chrome.annotationToolbarBottom}
          onLayoutHeight={setMeasuredAnnotationToolbarHeight}
        />
      ) : null}

      {/* Bottom chrome — opacity on inner view so layout entering doesn't fight style.opacity */}
      <Animated.View
        entering={bottomEnter}
        pointerEvents={reconnectFailed ? "none" : "auto"}
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          if (h > 0 && Math.abs(h - measuredActionBarHeight) > 2) {
            setMeasuredActionBarHeight(h);
          }
        }}
      >
        <View style={{ opacity: reconnectFailed ? 0.35 : 1 }}>
        <ActionButtons
          isTrainer={isTrainer}
          bottomInset={chrome.bottomChrome}
          audioRouteLabel={audioRoute.routeLabel}
          onToggleAudioRoute={isTrainer ? undefined : audioRoute.toggleAudioRoute}
          onEndCall={confirmExit}
          inClipMode={inClipMode}
          onToggleClipLock={
            isTrainer && inClipMode && dualClip ? handleToggleClipLock : undefined
          }
          clipLockActive={clipLockMode}
          onExitClipMode={isTrainer ? exitClipMode : undefined}
          annotationArmed={annotationArmed}
          onToggleDrawing={isTrainer ? handleAnnotationToggle : undefined}
          onScreenshot={isTrainer ? handleTakeScreenshot : undefined}
          screenshotCapturing={screenshotCapturing}
          onOpenClipPicker={isTrainer ? () => setPickerOpen(true) : undefined}
          cameraStripCollapsed={cameraStripCollapsed}
          onToggleCameraStrip={
            inClipMode
              ? () => setCameraStripCollapsed(!cameraStripCollapsed)
              : undefined
          }
          liveCameraStacked={liveCameraStacked}
          onToggleLiveCameraLayout={
            isTrainer && inClipMode
              ? onToggleLiveCameraLayout
              : undefined
          }
        />
        </View>
      </Animated.View>
    </>
  );
}
