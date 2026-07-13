import React from "react";
import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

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
import type { LessonTimerStatus } from "../useLessonTimer";
import {
  MeetingRecordingTraineeNotice,
  MeetingRecordingUploadNotice,
} from "./MeetingInlineBanners";
import { MeetingTopToolButton } from "./MeetingTopToolButton";

type ChromeInsets = {
  top: number;
  bottom: number;
};

type InstantRecordingChrome = {
  showRecordingBar: boolean;
  stopTrainerRecording: () => void;
  traineeNoticeOpen: boolean;
  dismissTraineeNotice: () => void;
  uploading: boolean;
  showTrainerRecordingOptIn: boolean;
  trainerRecordingEnabled: boolean;
  trainerRecordingLive: boolean;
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
  onTimerCrossThreshold: (key: "five" | "two" | "one" | "thirty") => void;
  screenshotCapturing: boolean;
  handleTrainerOverflow: (action: TrainerOverflowAction) => void;
  clipSelectedCount: number;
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
  clipFocusIndex: 0 | 1 | null;
  clipFullscreen: boolean;
  handleToggleBigVideo?: () => void;
  bigVideoActive: boolean;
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
    onTimerCrossThreshold,
    screenshotCapturing,
    handleTrainerOverflow,
    clipSelectedCount,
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
    clipFocusIndex,
    clipFullscreen,
    handleToggleBigVideo,
    bigVideoActive,
    exitClipMode,
    handleAnnotationToggle,
    handleTakeScreenshot,
    setPickerOpen,
    cameraStripCollapsed,
    setCameraStripCollapsed,
  } = props;

  return (
    <>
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
              disabled={screenshotCapturing}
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
                ...(clipSelectedCount === 2
                  ? [
                      {
                        id: "lock" as const,
                        label: clipLockMode ? "Unlock clips" : "Lock clips",
                        icon: (clipLockMode
                          ? "lock-closed"
                          : "lock-open-outline") as keyof typeof Ionicons.glyphMap,
                        active: clipLockMode,
                      },
                    ]
                  : []),
                {
                  id: "screenshot",
                  label: "Take screenshot",
                  icon: "camera-outline",
                  disabled: screenshotCapturing,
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
          ) : !isTrainer && joinReadinessExtensionAllowed ? (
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
            (!inClipMode || (dualClip && (clipFocusIndex != null || clipFullscreen)))
              ? handleToggleBigVideo
              : undefined
          }
          bigVideoActive={bigVideoActive}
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
    </>
  );
}
