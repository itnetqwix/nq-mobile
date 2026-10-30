/**
 * Live WebRTC layout — half screen trainer (top), half screen trainee (bottom).
 * Camera PIPs only appear in clip mode (see DualVideoStrip).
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
  /** Trainer's tile sits on top half; trainee's on the bottom half. */
  isTrainer?: boolean;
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

  // Default live layout: half screen each, trainer on top, trainee below.
  // Clip mode keeps cameras as small PIPs (DualVideoStrip), so this only
  // covers the no-clips case.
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
        />
      </Pressable>
      <Text style={styles.nameTag}>{localLabel}</Text>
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
    ...StyleSheet.absoluteFillObject,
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
});
