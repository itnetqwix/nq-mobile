import React from "react";
import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeInDown, FadeInUp } from "react-native-reanimated";

import {
  AnnotationToolbar,
} from "../annotation";
import { ActionButtons } from "../components/ActionButtons";
import { ConnectionQualityPill } from "../components/ConnectionQualityPill";
import { RecordingBar } from "../components/RecordingBar";
import { TimeRemaining } from "../components/TimeRemaining";
import {
  MeetingTrainerOverflowMenu,
  type TrainerOverflowAction,
} from "../components/MeetingTrainerOverflowMenu";
import { meetingTheme } from "../meetingTheme";
import { EXTEND_PROMPT_SECONDS } from "../sessionExtensionWindows";
import type { LessonTimerStatus } from "../useLessonTimer";
import type { RecordingUiState } from "../useInstantLessonRecording";
import {
  MeetingRecordingTraineeNotice,
  MeetingRecordingUploadNotice,
} from "./MeetingInlineBanners";
import { MeetingTopToolButton } from "./MeetingTopToolButton";
import { durations } from "../../../theme/motion";
import { useReduceMotion } from "../../../lib/a11y";

type ChromeInsets = {
  top: number;
  bottom: number;
};

type InstantRecordingChrome = {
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
  traineeNoticeOpen: boolean;
  dismissTraineeNotice: () => void;
  uploading: boolean;
  showRecordingOptIn: boolean;
  showTrainerRecordingOptIn: boolean;
  trainerRecordingEnabled: boolean;
  trainerRecordingLive: boolean;
  localRecordingLive: boolean;
  peerRecordingLive?: boolean;
  canRecord: boolean;
  recordButtonDisabled?: boolean;
  recordButtonTitle?: string;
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
}) {
  const {
    isTrainer,
    isInstant,
    partnerInSession,
    reconnectFailed,
    chrome,
    networkAdaptive,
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
  } = props;

  const reduceMotion = useReduceMotion();
  const topEnter = reduceMotion ? undefined : FadeInDown.duration(durations.base);
  const bottomEnter = reduceMotion ? undefined : FadeInUp.duration(durations.base);

  return (
    <>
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
      <Animated.View
        entering={topEnter}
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
      </Animated.View>

      {/* Top chrome */}
      <Animated.View entering={topEnter}>
      <TimeRemaining
        remainingSeconds={lessonTimer.remainingSeconds}
        isAuthoritative={lessonTimer.isAuthoritative}
        status={lessonTimer.status}
        bothUsersJoined={bothUsersForTimer}
        statusHint={timerStatusHint}
        startingInSeconds={startingInSeconds}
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
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              {instantRecording.showTrainerRecordingOptIn ||
              instantRecording.showRecordingOptIn ? (
                <RecordingBar
                  visible
                  uiState={
                    instantRecording.recordingUiState ??
                    (instantRecording.localRecordingLive ? "recording" : "idle")
                  }
                  elapsedSeconds={instantRecording.elapsedSeconds ?? 0}
                  uploading={instantRecording.uploading}
                  disabled={
                    !!instantRecording.recordButtonDisabled &&
                    !instantRecording.localRecordingLive
                  }
                  peerRecording={
                    !!instantRecording.peerRecordingLive &&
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
                />
              ) : null}
              <MeetingTrainerOverflowMenu
                disabled={screenshotCapturing}
                onSelect={handleTrainerOverflow}
                items={[
                  {
                    id: "audio",
                    label: `Audio · ${audioRoute.routeLabel}`,
                    icon: "volume-high-outline",
                  },
                ]}
              />
            </View>
          ) : !isTrainer &&
            ((instantRecording.showRecordingOptIn ||
              instantRecording.showTrainerRecordingOptIn) ||
              (lessonTimer.status !== "ended" &&
                (lessonTimer.remainingSeconds == null
                  ? joinReadinessExtensionAllowed
                  : lessonTimer.remainingSeconds <= EXTEND_PROMPT_SECONDS))) ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              {instantRecording.showRecordingOptIn ||
              instantRecording.showTrainerRecordingOptIn ? (
                <RecordingBar
                  visible
                  uiState={
                    instantRecording.recordingUiState ??
                    (instantRecording.localRecordingLive ? "recording" : "idle")
                  }
                  elapsedSeconds={instantRecording.elapsedSeconds ?? 0}
                  uploading={instantRecording.uploading}
                  disabled={
                    !!instantRecording.recordButtonDisabled &&
                    !instantRecording.localRecordingLive
                  }
                  peerRecording={
                    !!instantRecording.peerRecordingLive &&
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
                />
              ) : null}
              {lessonTimer.status !== "ended" &&
              (lessonTimer.remainingSeconds == null
                ? joinReadinessExtensionAllowed
                : lessonTimer.remainingSeconds <= EXTEND_PROMPT_SECONDS) ? (
                <MeetingTopToolButton
                  onPress={() => setTraineeExtendOpen(true)}
                  label="Extend session"
                >
                  <Ionicons
                    name="add-circle-outline"
                    size={18}
                    color={meetingTheme.text}
                  />
                </MeetingTopToolButton>
              ) : null}
            </View>
          ) : undefined
        }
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
          onOpenClipPicker={() => setPickerOpen(true)}
          cameraStripCollapsed={cameraStripCollapsed}
          onToggleCameraStrip={
            inClipMode
              ? () => setCameraStripCollapsed(!cameraStripCollapsed)
              : undefined
          }
        />
        </View>
      </Animated.View>
    </>
  );
}
