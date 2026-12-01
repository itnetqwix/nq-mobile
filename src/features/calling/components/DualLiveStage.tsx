/**
 * Live WebRTC layout.
 * Default (`stacked=false`): partner fills the stage, self is a floating PiP
 * (web MeetingLiveStage liveLayout=`pip` parity).
 * Opt-in stack (`stacked=true`): half-screen trainer / trainee strip.
 */

import React, { useMemo } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutRectangle,
} from "react-native";
import type { MediaStream } from "react-native-webrtc";

import { meetingTheme } from "../meetingTheme";
import type { CallParticipant } from "../types";
import { UserBox } from "./UserBox";
import { RecordingPipBadge } from "./RecordingPipBadge";
import {
  DraggableVideoPip,
  midStagePipY,
  PIP_HEIGHT,
  PIP_WIDTH,
  type PipEdge,
} from "./DraggableVideoPip";

type Props = {
  localUser: CallParticipant | null;
  remoteUser: CallParticipant | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  localStreamOff?: boolean;
  remoteStreamOff?: boolean;
  localStreamOffHint?: string;
  localLabel?: string;
  remoteLabel?: string;
  onSelectLocal?: () => void;
  onSelectRemote?: () => void;
  bounds: Pick<LayoutRectangle, "width" | "height"> | null;
  safeTop: number;
  pipReservedBottom: number;
  localPipPosition: { x: number; y: number };
  localPipSize?: { w: number; h: number };
  localPipHidden?: boolean;
  localPipHiddenEdge?: PipEdge;
  onLocalPipPositionChange?: (pos: { x: number; y: number }) => void;
  onLocalPipHide?: (edge: PipEdge, lastPosition: { x: number; y: number }) => void;
  onLocalPipRestore?: () => void;
  /** When true, disables drag. Live stage keeps this false for both roles. */
  pipDragDisabled?: boolean;
  freezePeerVisuals?: boolean;
  /** Trainer's tile sits on top half; trainee's on the bottom half (stacked only). */
  isTrainer?: boolean;
  /**
   * `false` (default) = partner full + self PiP.
   * `true` = 50/50 stacked strip (toolbar opt-in).
   */
  stacked?: boolean;
  /** 0–1 speaking level for Meet-style ring on tiles. */
  localSpeakingLevel?: number;
  remoteSpeakingLevel?: number;
  /**
   * Phil #2: while the stage is being view-shot / screen-captured, omit the
   * self PiP so the take is partner-only (center).
   */
  omitPipForCapture?: boolean;
  /** Pulsing recording icon on the self PiP (both roles). */
  showRecordingBadge?: boolean;
};

export function DualLiveStage({
  localUser,
  remoteUser,
  localStream,
  remoteStream,
  localStreamOff,
  remoteStreamOff,
  localStreamOffHint,
  localLabel = "You",
  remoteLabel = "Partner",
  onSelectLocal,
  onSelectRemote,
  bounds,
  safeTop,
  pipReservedBottom,
  localPipPosition,
  localPipSize,
  localPipHidden = false,
  localPipHiddenEdge = "right",
  onLocalPipPositionChange,
  onLocalPipHide,
  onLocalPipRestore,
  pipDragDisabled = false,
  freezePeerVisuals = false,
  isTrainer = false,
  stacked = false,
  localSpeakingLevel = 0,
  remoteSpeakingLevel = 0,
  omitPipForCapture = false,
  showRecordingBadge = false,
}: Props) {
  const { width: winW, height: winH } = useWindowDimensions();
  // Never skip self PIP — layout may not have measured meetingBounds yet.
  const pipBounds = useMemo(
    () => bounds ?? { width: winW, height: winH },
    [bounds, winW, winH]
  );
  const pipW = localPipSize?.w ?? PIP_WIDTH;
  const pipH = localPipSize?.h ?? PIP_HEIGHT;
  const pipPosition =
    localPipPosition.x === 0 && localPipPosition.y === 0
      ? {
          x: Math.max(12, pipBounds.width - pipW - 12),
          y: midStagePipY(pipBounds, safeTop, pipReservedBottom, pipH),
        }
      : localPipPosition;

  // Capture lock: always detach BOTH RTCViews inside this component so callers
  // cannot forget remoteStreamOff (ReplayKit ignores RN zIndex overlays).
  const remoteOff = !!remoteStreamOff || freezePeerVisuals;
  const localOff = !!localStreamOff || freezePeerVisuals;

  // Center-only capture (and default live): partner fills the stage.
  // Stacked 50/50 is UI-only — never used while omitPipForCapture.
  if (!stacked || omitPipForCapture) {
    return (
      <View style={styles.rootPip}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onSelectRemote}
          disabled={!onSelectRemote || freezePeerVisuals}
          accessibilityLabel={remoteLabel}
        >
          <UserBox
            user={remoteUser}
            stream={remoteStream}
            isStreamOff={remoteOff}
            fallbackLabel={remoteLabel}
            style={styles.fill}
            zOrder={1}
            speakingLevel={remoteSpeakingLevel}
          />
        </Pressable>
        <Text style={styles.nameTag}>{remoteLabel}</Text>
        {!omitPipForCapture ? (
          <DraggableVideoPip
            tileId="local"
            user={localUser}
            stream={localStream}
            isStreamOff={localOff}
            streamOffHint={localStreamOffHint}
            muted
            fallbackLabel={localLabel}
            tabLabel={localLabel}
            bounds={pipBounds}
            safeTop={safeTop}
            pipReservedBottom={pipReservedBottom}
            position={pipPosition}
            isHidden={localPipHidden}
            hiddenEdge={localPipHiddenEdge}
            width={pipW}
            height={pipH}
            disabled={pipDragDisabled || freezePeerVisuals}
            onPositionChange={onLocalPipPositionChange ?? (() => undefined)}
            onHide={onLocalPipHide ?? (() => undefined)}
            onRestore={onLocalPipRestore ?? (() => undefined)}
            focusOnTap={!!onSelectLocal}
            onFocus={onSelectLocal}
            onExpand={onSelectLocal}
            zIndex={46}
            rtcZOrder={2}
            speakingLevel={localSpeakingLevel}
            showRecordingBadge={showRecordingBadge}
          />
        ) : null}
        {freezePeerVisuals ? (
          <View pointerEvents="none" style={styles.stageBlackout} />
        ) : null}
      </View>
    );
  }

  // Stacked strip: half screen each, trainer on top, trainee below.
  const localTile = (
    <View key="local" style={styles.half}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onSelectLocal}
        disabled={!onSelectLocal || freezePeerVisuals}
        accessibilityLabel={localLabel}
      >
        <UserBox
          user={localUser}
          stream={localStream}
          isStreamOff={localOff}
          streamOffHint={localStreamOffHint}
          muted
          fallbackLabel={localLabel}
          style={styles.fill}
          zOrder={2}
          speakingLevel={localSpeakingLevel}
        />
      </Pressable>
      <Text style={styles.nameTag}>{localLabel}</Text>
      <RecordingPipBadge
        visible={showRecordingBadge}
        style={styles.stackedRecordBadge}
      />
    </View>
  );
  const remoteTile = (
    <View key="remote" style={styles.half}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onSelectRemote}
        disabled={!onSelectRemote || freezePeerVisuals}
        accessibilityLabel={remoteLabel}
      >
        <UserBox
          user={remoteUser}
          stream={remoteStream}
          isStreamOff={remoteOff}
          fallbackLabel={remoteLabel}
          style={styles.fill}
          // Above LiveVideoCaptureHost (zOrder 0) — Android SurfaceViews ignore View zIndex.
          zOrder={1}
          speakingLevel={remoteSpeakingLevel}
        />
      </Pressable>
      <Text style={styles.nameTag}>{remoteLabel}</Text>
    </View>
  );

  return (
    <View style={styles.root}>
      {isTrainer ? [localTile, remoteTile] : [remoteTile, localTile]}
      <View pointerEvents="none" style={styles.divider} />
      {freezePeerVisuals ? (
        <View pointerEvents="none" style={styles.stageBlackout} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    flexDirection: "column",
    backgroundColor: meetingTheme.videoPlaceholder,
    borderRadius: 0,
    overflow: "hidden",
  },
  rootPip: {
    flex: 1,
    backgroundColor: meetingTheme.videoPlaceholder,
    borderRadius: 0,
    overflow: "hidden",
  },
  half: {
    flex: 1,
    overflow: "hidden",
  },
  fill: {
    flex: 1,
    borderRadius: 0,
    borderWidth: 0,
  },
  divider: {
    position: "absolute",
    left: 0,
    right: 0,
    top: "50%",
    height: 2,
    marginTop: -1,
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  stageBlackout: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "#000",
    zIndex: 200,
  },
  nameTag: {
    position: "absolute",
    bottom: 10,
    left: 14,
    color: "rgba(255,255,255,0.92)",
    fontSize: 13,
    fontWeight: "700",
    textShadowColor: "rgba(0,0,0,0.7)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  stackedRecordBadge: {
    top: 10,
    left: 10,
    bottom: undefined,
  },
});
