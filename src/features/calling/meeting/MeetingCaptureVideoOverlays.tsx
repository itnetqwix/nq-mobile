import React from "react";

import type { PipAvoidBand, PipEdge } from "../components/DraggableVideoPip";
import { DraggableVideoPip } from "../components/DraggableVideoPip";
import { DualVideoStrip } from "../components/DualVideoStrip";

export type MeetingCaptureVideoOverlaysProps = {
  inLiveFocus: boolean;
  inClipMode: boolean;
  annotationToolbarOpen: boolean;
  focusedIsLocal: boolean;
  peerUser: any;
  localStream: any;
  remoteStream: any;
  cameraEnabled: boolean;
  remoteCameraOff: boolean;
  localStreamOffHint: string | undefined;
  remoteStreamOffHint: string | undefined;
  peerDisplayName: string;
  isTrainer: boolean;
  myId: string;
  peerId: string;
  pipBounds: { width: number; height: number } | null;
  chromeTop: number;
  chromeBottom: number;
  pipReservedBottom: number;
  cameraStripCollapsedBottom: number;
  focusPipPosition: { x: number; y: number };
  focusPipSize: { w: number; h: number };
  meetingLayout: {
    tiles: {
      local: { hidden?: boolean; hiddenEdge?: string };
      remote: { hidden?: boolean; hiddenEdge?: string };
    };
    focusPip: { hiddenEdge?: string };
    cameraStripCollapsed: boolean;
    setCameraStripCollapsed: (v: boolean) => void;
    updateFocusPip: (patch: any) => void;
    updateTile: (id: string, patch: any) => void;
    focusStream: (id: string) => void;
    clearFocus: () => void;
  };
  isTileHidden: (id: string) => boolean;
  pipPositionPatch: (pos: { x: number; y: number }, size: { w: number; h: number }) => any;
  clipModeLocalPipPosition: { x: number; y: number };
  clipModeRemotePipPosition: { x: number; y: number };
  clipModeLocalPipSize: { w: number; h: number };
  clipModeRemotePipSize: { w: number; h: number };
  handleClipModePipMove: (
    tile: "local" | "remote",
    pos: { x: number; y: number }
  ) => void;
  handleClipModePipHide: (
    tile: "local" | "remote",
    edge: any,
    last: { x: number; y: number }
  ) => void;
  handleClipModePipRestore: (tile: "local" | "remote") => void;
  meetingBounds: { width: number; height: number } | null;
  authUser: any;
  networkHideLocalPip: boolean;
  freezePeerVisuals?: boolean;
  /** Dual unlocked split — keep PIPs off the mid-pane timeline. */
  pipAvoidBands?: readonly PipAvoidBand[];
  localSpeakingLevel?: number;
  remoteSpeakingLevel?: number;
  /** Pulsing recording icon on the self PiP (trainer + trainee). */
  showRecordingBadge?: boolean;
};

/**
 * Live PIPs for the lesson UI.
 * Mounted outside captureTargetRef so view_shot / screenshots stay center-only (Phil #2).
 */
export function MeetingCaptureVideoOverlays(p: MeetingCaptureVideoOverlaysProps) {
  const pipTopSafe = p.chromeTop + 44;

  if (p.inLiveFocus) {
    const focusSecondaryStream = p.isTrainer
      ? () =>
          p.meetingLayout.focusStream(
            p.focusedIsLocal ? p.peerId : p.myId
          )
      : undefined;

    return (
      <DraggableVideoPip
        tileId={p.focusedIsLocal ? "remote" : "local"}
        user={p.focusedIsLocal ? p.peerUser : null}
        stream={p.focusedIsLocal ? p.remoteStream : p.localStream}
        isStreamOff={
          p.freezePeerVisuals ||
          (p.focusedIsLocal
            ? !p.remoteStream || p.remoteCameraOff
            : !p.cameraEnabled || !p.localStream)
        }
        streamOffHint={p.focusedIsLocal ? p.remoteStreamOffHint : p.localStreamOffHint}
        muted={!p.focusedIsLocal}
        fallbackLabel={p.focusedIsLocal ? p.peerDisplayName : "You"}
        tabLabel={p.focusedIsLocal ? p.peerDisplayName.split(" ")[0] || "Partner" : "You"}
        bounds={p.pipBounds}
        safeTop={pipTopSafe}
        safeBottom={p.chromeBottom}
        pipReservedBottom={p.pipReservedBottom}
        position={p.focusPipPosition}
        isHidden={false}
        hiddenEdge={(p.meetingLayout.focusPip.hiddenEdge ?? "right") as PipEdge}
        width={p.focusPipSize.w}
        height={p.focusPipSize.h}
        disabled={false}
        onPositionChange={(pos) => {
          p.meetingLayout.updateFocusPip(p.pipPositionPatch(pos, p.focusPipSize));
        }}
        onHide={() => {}}
        onRestore={() => {}}
        focusOnTap={!!focusSecondaryStream}
        onFocus={focusSecondaryStream}
        onExpand={focusSecondaryStream}
        resizable={p.isTrainer}
        onSizeChange={(w, h) => {
          if (p.isTrainer) {
            p.meetingLayout.updateFocusPip(
              p.pipPositionPatch(p.focusPipPosition, { w, h })
            );
          }
        }}
        zIndex={46}
        rtcZOrder={2}
        speakingLevel={
          p.focusedIsLocal
            ? (p.remoteSpeakingLevel ?? 0)
            : (p.localSpeakingLevel ?? 0)
        }
        // Badge on the self tile when that tile is the PiP (focused = partner).
        showRecordingBadge={!p.focusedIsLocal && !!p.showRecordingBadge}
      />
    );
  }

  if (p.inClipMode && !p.annotationToolbarOpen) {
    return (
      <DualVideoStrip
        localUser={
          p.authUser
            ? {
                _id: String((p.authUser as any)._id ?? p.myId),
                fullname: (p.authUser as any).fullname ?? (p.authUser as any).fullName,
                profile_picture: (p.authUser as any).profile_picture,
              }
            : null
        }
        remoteUser={p.peerUser}
        localStream={p.localStream}
        remoteStream={p.remoteStream}
        localStreamOff={
          p.freezePeerVisuals || !p.cameraEnabled || !p.localStream
        }
        remoteStreamOff={p.freezePeerVisuals || !p.remoteStream || p.remoteCameraOff}
        localStreamOffHint={p.localStreamOffHint}
        remoteStreamOffHint={p.remoteStreamOffHint}
        peerDisplayName={p.peerDisplayName}
        bounds={p.meetingBounds ?? p.pipBounds}
        safeTop={pipTopSafe}
        pipReservedBottom={p.pipReservedBottom}
        collapsedBottom={p.cameraStripCollapsedBottom}
        collapsed={p.meetingLayout.cameraStripCollapsed}
        onCollapsedChange={p.meetingLayout.setCameraStripCollapsed}
        showCollapseControl={p.isTrainer}
        pipDragDisabled={!p.isTrainer}
        localPip={{
          position: p.clipModeLocalPipPosition,
          size: p.clipModeLocalPipSize,
          hidden: p.meetingLayout.tiles.local.hidden || p.isTileHidden("local"),
          hiddenEdge: (p.meetingLayout.tiles.local.hiddenEdge ?? "right") as PipEdge,
          onPositionChange: (pos) => p.handleClipModePipMove("local", pos),
          onSizeChange: (w, h) => {
            if (!p.isTrainer) return;
            p.meetingLayout.updateTile(
              "local",
              p.pipPositionPatch(p.clipModeLocalPipPosition, { w, h })
            );
          },
          onHide: (edge, last) => p.handleClipModePipHide("local", edge, last),
          onRestore: () => p.handleClipModePipRestore("local"),
        }}
        remotePip={{
          position: p.clipModeRemotePipPosition,
          size: p.clipModeRemotePipSize,
          hidden: p.meetingLayout.tiles.remote.hidden || p.isTileHidden("remote"),
          hiddenEdge: (p.meetingLayout.tiles.remote.hiddenEdge ?? "left") as PipEdge,
          onPositionChange: (pos) => p.handleClipModePipMove("remote", pos),
          onSizeChange: (w, h) => {
            if (!p.isTrainer) return;
            p.meetingLayout.updateTile(
              "remote",
              p.pipPositionPatch(p.clipModeRemotePipPosition, { w, h })
            );
          },
          onHide: (edge, last) => p.handleClipModePipHide("remote", edge, last),
          onRestore: () => p.handleClipModePipRestore("remote"),
        }}
        onTapLocal={p.isTrainer ? () => p.meetingLayout.focusStream(p.myId) : undefined}
        onTapRemote={p.isTrainer ? () => p.meetingLayout.focusStream(p.peerId) : undefined}
        pipZIndex={46}
        pipAvoidBands={p.pipAvoidBands}
        localSpeakingLevel={p.localSpeakingLevel}
        remoteSpeakingLevel={p.remoteSpeakingLevel}
        showRecordingBadge={!!p.showRecordingBadge}
      />
    );
  }

  return null;
}
