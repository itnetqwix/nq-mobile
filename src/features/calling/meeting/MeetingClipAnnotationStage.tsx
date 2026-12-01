import React from "react";
import {
  ActivityIndicator,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
  type ViewInstance,
} from "react-native";

import { AnnotationLayer } from "../annotation";
import type { ContentRect } from "../annotationCoords";
import { ClipMiniPip } from "../components/ClipMiniPip";
import { ClipPlaybackControls } from "../components/ClipPlaybackControls";
import { ClipPlayer } from "../components/ClipPlayer";
import { ClipZoomControls } from "../components/ClipZoomControls";
import { DualLiveStage } from "../components/DualLiveStage";
import { LockedDualClipStage } from "../components/LockedDualClipStage";
import { MeetingCoachChip } from "../components/MeetingCoachChip";
import { MeetingLiveStage } from "../components/MeetingLiveStage";
import { UnlockedDualClipStage } from "../components/UnlockedDualClipStage";
import { AnnotationBurnInHost, type AnnotationBurnInHostHandle } from "../components/AnnotationBurnInHost";
import { LiveVideoCaptureHost } from "../components/LiveVideoCaptureHost";
import { ScreenshotCompositeHost } from "../components/ScreenshotCompositeHost";
import { clipIdOf } from "../clipSyncUtils";
import { meetingTheme } from "../meetingTheme";
import { meetingClipAnnotationStageStyles as styles } from "./MeetingClipAnnotationStage.styles";
import type { MediaStream } from "react-native-webrtc";

export type MeetingClipAnnotationStageProps = {
  isTrainer: boolean;
  hasClipStage: boolean;
  inLiveFocus: boolean;
  capturing: boolean;
  /** Screenshot only — session recording keeps clip timeline/zoom usable. */
  hideCaptureChrome: boolean;
  compositeFrameUris: string[] | null | undefined;
  compositeHostRef: React.RefObject<ViewInstance | null> | any;
  onCompositeFramesReady: ((...args: any[]) => void) | undefined;
  burnInHostRef: React.RefObject<AnnotationBurnInHostHandle | null>;
  screenshotLiveStream: MediaStream | null;
  liveCaptureRef: React.RefObject<any>;
  chromeMainPaneTop: number;
  chromeMainPaneBottom: number;
  lockedDualClip: boolean;
  lockedDuration: number;
  lockedProgress: number;
  clipDurations: [number, number];
  clipProgresses: [number, number];
  clipsInteractive?: boolean;
  clipBufferedFractions?: [number, number];
  activePaneIndex: 0 | 1;
  annotationArmed: boolean;
  annotationToolbarOpen: boolean;
  captureTargetRef: React.RefObject<ViewInstance | null> | any;
  focusedIsRemote: boolean;
  focusedIsLocal: boolean;
  peerUser: any;
  localStream: MediaStream | null | undefined;
  remoteStream: MediaStream | null | undefined;
  cameraEnabled: boolean;
  remoteCameraOff: boolean;
  freezePeerVisuals?: boolean;
  peerDisplayName: string;
  clearFocus: () => void;
  dualClip: boolean;
  clipFrameOffsetRef: React.MutableRefObject<{ x: number; y: number }>;
  syncMeasuredAnnotationRect: (pane: 0 | 1) => void;
  annotationSourcePane: 0 | 1;
  clipPaneUris: (string | null | undefined)[];
  makeClipPlayerProps: (paneIndex: 0 | 1) => any;
  isPlaying: boolean;
  onLockedTogglePlay: () => void;
  onLockedSeek: (sec: number, commit?: boolean) => void;
  handleAnnotationPaneLayout: (pane: 0 | 1, e: any) => void;
  lockedAnnotating: boolean;
  lockedAnnotPane: 0 | 1 | null;
  clipScreenshotLabels: [string, string] | undefined;
  selectedClips: any[];
  isClipPlaying: (id: string | null) => boolean;
  onClipTogglePlay: (pane: 0 | 1) => void;
  onClipSeek: (pane: 0 | 1, sec: number, commit?: boolean) => void;
  clipFocusIndex: 0 | 1 | null;
  setClipFocus: (pane: 0 | 1 | null) => void;
  paneOffsetRef: any;
  paneLayoutReadyRef: any;
  activeClipUri: string | null;
  onSingleTogglePlay: () => void;
  authUser: any;
  myId: string;
  peerId: string;
  meetingBounds: { width: number; height: number } | null;
  safeTop: number;
  pipReservedBottom: number;
  defaultLiveLocalPipPosition: { x: number; y: number };
  defaultLiveLocalPipSize: { w: number; h: number };
  localPipHidden: boolean;
  localPipHiddenEdge: string;
  onLocalPipPositionChange: (pos: { x: number; y: number }) => void;
  onLocalPipHide: (edge: any, lastPos: { x: number; y: number }) => void;
  onLocalPipRestore: () => void;
  focusStream: (id: string) => void;
  /** Toolbar opt-in 50/50; default false = partner full + self PiP. */
  liveCameraStacked?: boolean;
  localSpeakingLevel?: number;
  remoteSpeakingLevel?: number;
  /** Pulsing recording icon on the self PiP (trainer + trainee). */
  showRecordingBadge?: boolean;
  localStreamOffHint: string | undefined;
  canDraw: boolean;
  annotationLayerKey: number;
  annotationTool: any;
  annotationColor: string;
  annotationStrokes: any;
  annotationTargetUserId: string | undefined;
  liveContentAspect?: { width: number; height: number };
  emitAnnotationStroke: (stroke: any, size: any) => void;
  captureVideoOverlays?: React.ReactNode;
};

export function MeetingClipAnnotationStage(p: MeetingClipAnnotationStageProps) {
  return (
    <>
      {p.hideCaptureChrome ? (
        <View style={styles.captureOverlay} pointerEvents="none">
          <ActivityIndicator size="small" color={meetingTheme.text} />
        </View>
      ) : null}

      <ScreenshotCompositeHost
        frameUris={p.compositeFrameUris as any}
        captureRef={p.compositeHostRef}
        onLayout={() => {}}
        onFramesReady={p.onCompositeFramesReady as any}
      />
      {p.isTrainer ? <AnnotationBurnInHost ref={p.burnInHostRef} /> : null}
      {/* Mount only while capturing — always-on 1080×720 RTCView jetsams mid-lesson (practice does the same). */}
      {/* Capture lock: detach RTCView so iOS ReplayKit cannot sample the ghost host. */}
      {p.capturing && (!p.hasClipStage || p.inLiveFocus) ? (
        <LiveVideoCaptureHost
          stream={p.screenshotLiveStream}
          captureRef={p.liveCaptureRef}
          detachStream={!!p.freezePeerVisuals}
        />
      ) : null}

      {/* Remote video / clip pane */}
      <View
        style={[
          styles.mainPane,
          {
            paddingTop: p.chromeMainPaneTop,
            paddingBottom: p.chromeMainPaneBottom,
          },
        ]}
      >
        {p.isTrainer && p.annotationArmed && !p.annotationToolbarOpen && !p.hasClipStage ? (
          <View style={[styles.coachChipRow, styles.coachChipRowDraw]} pointerEvents="none">
            <MeetingCoachChip icon="brush-outline" label="Drawing on" tone="danger" />
          </View>
        ) : null}
        <View
          ref={p.captureTargetRef}
          collapsable={false}
          style={styles.captureSurface}
        >
        {p.inLiveFocus ? (
          <View style={styles.liveStage}>
            <MeetingLiveStage
            user={p.focusedIsRemote ? p.peerUser : null}
            stream={p.focusedIsLocal ? (p.localStream ?? null) : (p.remoteStream ?? null)}
            isStreamOff={
              p.freezePeerVisuals ||
              (p.focusedIsLocal
                ? !p.cameraEnabled || !p.localStream
                : !p.remoteStream || p.remoteCameraOff)
            }
            muted={p.focusedIsLocal}
            label={p.focusedIsLocal ? "You" : p.peerDisplayName}
            isTrainer={p.isTrainer}
            onClearFocus={p.isTrainer ? p.clearFocus : undefined}
            speakingLevel={
              p.focusedIsLocal
                ? (p.localSpeakingLevel ?? 0)
                : (p.remoteSpeakingLevel ?? 0)
            }
          />
          </View>
        ) : p.hasClipStage ? (
          <View
            style={[
              styles.clipFrame,
              p.dualClip && styles.clipFrameDual,
            ]}
            onLayout={(e) => {
              const { x, y } = e.nativeEvent.layout;
              p.clipFrameOffsetRef.current = { x, y };
              p.syncMeasuredAnnotationRect(p.annotationSourcePane);
            }}
          >
            {p.lockedDualClip && p.clipPaneUris[0] && p.clipPaneUris[1] ? (
              <LockedDualClipStage
                uris={[p.clipPaneUris[0], p.clipPaneUris[1]]}
                makePaneProps={p.makeClipPlayerProps}
                isTrainer={p.isTrainer}
                isPlaying={p.isPlaying}
                progressSeconds={p.lockedProgress}
                durationSeconds={p.lockedDuration}
                onTogglePlay={p.onLockedTogglePlay}
                onSeek={p.onLockedSeek}
                seekEnabled={p.isTrainer}
                onPaneLayout={p.handleAnnotationPaneLayout}
                capturing={p.hideCaptureChrome}
                focusPaneIndex={p.clipFocusIndex}
                onToggleExpand={(paneIndex) =>
                  p.setClipFocus(
                    p.clipFocusIndex === paneIndex ? null : paneIndex
                  )
                }
                annotatingPaneIndex={p.lockedAnnotating ? p.lockedAnnotPane : null}
                paneLabels={p.clipScreenshotLabels}
                clipsInteractive={p.clipsInteractive !== false}
                bufferedFraction={
                  Math.max(
                    p.clipBufferedFractions?.[0] ?? 0,
                    p.clipBufferedFractions?.[1] ?? 0
                  )
                }
                playerRemountKey={p.annotationLayerKey}
              />
            ) : p.dualClip && p.clipPaneUris[0] && p.clipPaneUris[1] ? (
              <UnlockedDualClipStage
                uris={[p.clipPaneUris[0], p.clipPaneUris[1]]}
                makePaneProps={p.makeClipPlayerProps}
                isTrainer={p.isTrainer}
                isPlayingByPane={[
                  p.isClipPlaying(
                    p.selectedClips[0]
                      ? clipIdOf(p.selectedClips[0])
                      : null
                  ),
                  p.isClipPlaying(
                    p.selectedClips[1]
                      ? clipIdOf(p.selectedClips[1])
                      : null
                  ),
                ]}
                progressSecondsByPane={[
                  p.clipProgresses[0] ?? 0,
                  p.clipProgresses[1] ?? 0,
                ]}
                durationSecondsByPane={[
                  p.clipDurations[0] ?? 0,
                  p.clipDurations[1] ?? 0,
                ]}
                onTogglePlay={(paneIndex) => p.onClipTogglePlay(paneIndex)}
                onSeek={(paneIndex, sec, commit) => p.onClipSeek(paneIndex, sec, commit)}
                clipFocusIndex={p.clipFocusIndex}
                onToggleExpand={(paneIndex) =>
                  p.setClipFocus(
                    p.clipFocusIndex === paneIndex ? null : paneIndex
                  )
                }
                onPaneLayout={p.handleAnnotationPaneLayout}
                capturing={p.hideCaptureChrome}
                clipsInteractive={p.clipsInteractive !== false}
                bufferedFractions={p.clipBufferedFractions}
              />
            ) : (
              <View
                style={styles.singleClip}
                onLayout={(e) => {
                  const { x, y } = e.nativeEvent.layout;
                  p.paneOffsetRef.current[0] = { x, y };
                  p.paneLayoutReadyRef.current[0] = true;
                  p.syncMeasuredAnnotationRect(0);
                }}
              >
                {(() => {
                  const singlePane = p.makeClipPlayerProps(0);
                  return (
                    <>
                      <View style={styles.singleClipPlayer}>
                        <ClipPlayer uri={p.activeClipUri!} {...singlePane} />
                        {!p.hideCaptureChrome &&
                        singlePane.showZoomControls &&
                        singlePane.onZoomIn &&
                        singlePane.onZoomOut ? (
                          <ClipZoomControls
                            onZoomIn={singlePane.onZoomIn}
                            onZoomOut={singlePane.onZoomOut}
                          />
                        ) : null}
                      </View>
                      {!p.hideCaptureChrome ? (
                        <View style={styles.singleClipControlsDock}>
                          <ClipPlaybackControls
                            variant="inline"
                            size="slim"
                            readOnly={!p.isTrainer}
                            isPlaying={p.isClipPlaying(
                              p.selectedClips[0]
                                ? clipIdOf(p.selectedClips[0])
                                : null
                            )}
                            onTogglePlay={p.onSingleTogglePlay}
                            progressSeconds={p.clipProgresses[0]}
                            durationSeconds={p.clipDurations[0]}
                            onSeek={(sec, commit) => p.onClipSeek(0, sec, commit)}
                            seekEnabled={p.isTrainer && p.clipsInteractive !== false}
                            disabled={
                              p.isTrainer
                                ? !p.activeClipUri || p.clipsInteractive === false
                                : !p.activeClipUri
                            }
                            bufferedFraction={p.clipBufferedFractions?.[0]}
                          />
                        </View>
                      ) : null}
                    </>
                  );
                })()}
              </View>
            )}
            {p.freezePeerVisuals ? (
              <View pointerEvents="none" style={styles.captureBlackout} />
            ) : null}
          </View>
        ) : (
          <View style={styles.liveStage}>
            <DualLiveStage
              localUser={
                p.authUser
                  ? {
                      _id: String(p.authUser._id ?? p.myId),
                      fullname:
                        (p.authUser as { fullname?: string }).fullname ??
                        (p.authUser as { fullName?: string }).fullName,
                      profile_picture: (p.authUser as { profile_picture?: string })
                        .profile_picture,
                    }
                  : null
              }
              remoteUser={p.peerUser}
              localStream={(p.localStream ?? null) as any}
              remoteStream={(p.remoteStream ?? null) as any}
              localStreamOff={!p.cameraEnabled || !p.localStream}
              remoteStreamOff={
                p.freezePeerVisuals || !p.remoteStream || p.remoteCameraOff
              }
              freezePeerVisuals={!!p.freezePeerVisuals}
              isTrainer={p.isTrainer}
              localStreamOffHint={p.localStreamOffHint}
              localLabel="You"
              remoteLabel={p.peerDisplayName}
              bounds={p.meetingBounds}
              safeTop={p.safeTop}
              pipReservedBottom={p.pipReservedBottom}
              localPipPosition={p.defaultLiveLocalPipPosition}
              localPipSize={p.defaultLiveLocalPipSize}
              localPipHidden={p.localPipHidden}
              localPipHiddenEdge={p.localPipHiddenEdge as any}
              onLocalPipPositionChange={p.onLocalPipPositionChange}
              onLocalPipHide={p.onLocalPipHide}
              onLocalPipRestore={p.onLocalPipRestore}
              pipDragDisabled={false}
              stacked={!!p.liveCameraStacked}
              localSpeakingLevel={p.localSpeakingLevel}
              remoteSpeakingLevel={p.remoteSpeakingLevel}
              showRecordingBadge={!!p.showRecordingBadge}
              omitPipForCapture={!!p.capturing || !!p.hideCaptureChrome}
              onSelectLocal={
                p.isTrainer ? () => p.focusStream(p.myId) : undefined
              }
              onSelectRemote={
                p.isTrainer ? () => p.focusStream(p.peerId) : undefined
              }
            />
          </View>
        )}
        {(!p.hasClipStage || p.inLiveFocus) ? (
          <AnnotationLayer
            key={`live-annot-${p.annotationLayerKey}`}
            enabled={p.canDraw && (!p.hasClipStage || p.inLiveFocus)}
            showRemoteLayer
            commitToRemoteLayer={p.isTrainer}
            tool={p.annotationTool}
            color={p.annotationColor}
            remoteStrokes={p.annotationStrokes}
            stage="live"
            contentAspect={p.liveContentAspect}
            contentFit="cover"
            targetUserId={p.annotationTargetUserId}
            onStrokeComplete={p.emitAnnotationStroke}
          />
        ) : null}
        {/* Phil #2: PiPs stay outside captureTargetRef so view_shot is center-only. */}
        </View>
        {p.captureVideoOverlays ? (
          // PIP coords are meeting-root space; undo the stage padding so they line up.
          <View
            pointerEvents="box-none"
            style={[
              styles.captureVideoOverlayLayer,
              { top: -p.chromeMainPaneTop, bottom: -p.chromeMainPaneBottom },
            ]}
          >
            {p.captureVideoOverlays}
          </View>
        ) : null}
      </View>
    </>
  );
}
