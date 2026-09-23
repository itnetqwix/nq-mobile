/**
 * Live WebRTC layout — full-screen remote video with a synced draggable local PIP.
 * Trainer drag/hide emits MEETING_TILE_LAYOUT (normalized nx/ny) so iOS ↔ Android
 * trainees mirror the same corner placement across screen sizes.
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

  return (
    <View style={styles.root}>
      <Pressable
        style={styles.remotePressable}
        onPress={onSelectRemote}
        disabled={!onSelectRemote || freezePeerVisuals}
        accessibilityLabel={remoteLabel}
      >
        <UserBox
          user={remoteUser}
          stream={remoteStream}
          isStreamOff={remoteOff}
          fallbackLabel={remoteLabel}
          style={styles.remoteFill}
          // Above LiveVideoCaptureHost (zOrder 0) — Android SurfaceViews ignore View zIndex.
          zOrder={1}
        />
      </Pressable>
      <Text style={[styles.nameTag, styles.nameTagRemote]}>{remoteLabel}</Text>

      <DraggableVideoPip
        tileId="local"
        user={localUser}
        stream={localStream}
        isStreamOff={localOff}
        streamOffHint={localStreamOffHint}
        muted
        fallbackLabel={localLabel}
        bounds={pipBounds}
        safeTop={safeTop}
        pipReservedBottom={pipReservedBottom}
        position={pipPosition}
        isHidden={localPipHidden || freezePeerVisuals}
        hiddenEdge={localPipHiddenEdge}
        tabLabel={localLabel}
        width={pipW}
        height={pipH}
        disabled={pipDragDisabled || freezePeerVisuals}
        focusOnTap={!!onSelectLocal && !freezePeerVisuals}
        onFocus={onSelectLocal}
        onPositionChange={(pos) => onLocalPipPositionChange?.(pos)}
        onHide={(edge, last) => onLocalPipHide?.(edge, last)}
        onRestore={() => onLocalPipRestore?.()}
        onToggleHidden={() =>
          onLocalPipHide?.(localPipHiddenEdge, pipPosition)
        }
        zIndex={52}
        rtcZOrder={2}
      />
      {freezePeerVisuals ? (
        <View pointerEvents="none" style={styles.stageBlackout} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: meetingTheme.videoPlaceholder,
    borderRadius: 0,
    overflow: "hidden",
  },
  remotePressable: {
    ...StyleSheet.absoluteFillObject,
  },
  stageBlackout: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#000",
    zIndex: 200,
  },
  remoteFill: {
    flex: 1,
    borderRadius: 0,
    borderWidth: 0,
  },
  nameTag: {
    position: "absolute",
    bottom: 5,
    left: 7,
    color: "rgba(255,255,255,0.92)",
    fontSize: 10,
    fontWeight: "700",
    textShadowColor: "rgba(0,0,0,0.7)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  nameTagRemote: {
    bottom: 14,
    left: 14,
    fontSize: 13,
  },
});
