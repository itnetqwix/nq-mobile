import type { MeetingClipAnnotationStageProps } from "./MeetingClipAnnotationStage";

/** Grouped prop domains for MeetingClipAnnotationStage (incremental refactor). */
export type MeetingStageClipProps = Pick<
  MeetingClipAnnotationStageProps,
  | "hasClipStage"
  | "inLiveFocus"
  | "lockedDualClip"
  | "lockedDuration"
  | "lockedProgress"
  | "clipDurations"
  | "clipProgresses"
  | "clipsInteractive"
  | "clipBufferedFractions"
  | "activePaneIndex"
  | "dualClip"
  | "clipPaneUris"
  | "activeClipUri"
  | "clipScreenshotLabels"
  | "selectedClips"
  | "clipFocusIndex"
  | "setClipFocus"
  | "makeClipPlayerProps"
  | "isPlaying"
  | "onLockedTogglePlay"
  | "onLockedSeek"
  | "onClipTogglePlay"
  | "onClipSeek"
  | "onSingleTogglePlay"
  | "isClipPlaying"
  | "lockedAnnotating"
  | "lockedAnnotPane"
>;

export type MeetingStageAnnotationProps = Pick<
  MeetingClipAnnotationStageProps,
  | "annotationArmed"
  | "annotationToolbarOpen"
  | "annotationTool"
  | "annotationColor"
  | "annotationLayerKey"
  | "annotationStrokes"
  | "annotationTargetUserId"
  | "canDraw"
  | "emitAnnotationStroke"
  | "handleAnnotationPaneLayout"
  | "syncMeasuredAnnotationRect"
  | "annotationSourcePane"
  | "clipFrameOffsetRef"
  | "paneOffsetRef"
  | "paneLayoutReadyRef"
  | "liveContentAspect"
>;

export type MeetingStageStreamProps = Pick<
  MeetingClipAnnotationStageProps,
  | "localStream"
  | "remoteStream"
  | "cameraEnabled"
  | "remoteCameraOff"
  | "freezePeerVisuals"
  | "focusedIsLocal"
  | "focusedIsRemote"
  | "peerUser"
  | "peerDisplayName"
  | "clearFocus"
  | "focusStream"
  | "localStreamOffHint"
  | "defaultLiveLocalPipPosition"
  | "defaultLiveLocalPipSize"
  | "localPipHidden"
  | "localPipHiddenEdge"
  | "onLocalPipPositionChange"
  | "onLocalPipHide"
  | "onLocalPipRestore"
  | "liveCameraStacked"
  | "localSpeakingLevel"
  | "remoteSpeakingLevel"
  | "showRecordingBadge"
>;

export type MeetingStageCaptureProps = Pick<
  MeetingClipAnnotationStageProps,
  | "capturing"
  | "hideCaptureChrome"
  | "compositeFrameUris"
  | "compositeHostRef"
  | "onCompositeFramesReady"
  | "burnInHostRef"
  | "screenshotLiveStream"
  | "liveCaptureRef"
  | "captureTargetRef"
>;

export function buildMeetingClipAnnotationStageProps(
  base: Pick<
    MeetingClipAnnotationStageProps,
    "isTrainer" | "myId" | "peerId" | "authUser" | "meetingBounds" | "safeTop" | "pipReservedBottom"
  >,
  chrome: Pick<
    MeetingClipAnnotationStageProps,
    "chromeMainPaneTop" | "chromeMainPaneBottom"
  >,
  clip: MeetingStageClipProps,
  annotation: MeetingStageAnnotationProps,
  streams: MeetingStageStreamProps,
  capture: MeetingStageCaptureProps
): MeetingClipAnnotationStageProps {
  return { ...base, ...chrome, ...clip, ...annotation, ...streams, ...capture };
}
