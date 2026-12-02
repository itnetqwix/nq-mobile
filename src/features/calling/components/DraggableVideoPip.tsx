/**
 * Draggable picture-in-picture tile for live camera streams.
 * PanResponder drag (no Reanimated worklets) to avoid ref/worklet crashes.
 */

import React, { useCallback, useMemo, useRef } from "react";
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutRectangle,
} from "react-native";
import type { MediaStream } from "react-native-webrtc";

import type { CallParticipant } from "../types";
import { meetingTheme } from "../meetingTheme";
import { UserBox } from "./UserBox";
import { RecordingPipBadge } from "./RecordingPipBadge";
import { Icon } from "@/components/ui";
import {
  clampPipPosition,
  defaultPipPosition as defaultPipPositionFromMath,
  detectHideEdge,
  PIP_HEIGHT as MATH_PIP_HEIGHT,
  PIP_WIDTH as MATH_PIP_WIDTH,
  type PipAvoidBand,
  type PipEdge,
} from "../pipDragMath";
import { shouldCapturePipTap } from "../pipGesture";

export type { PipAvoidBand, PipEdge };
export {
  clampPipPosition,
  detectHideEdge,
  midStagePipY,
} from "../pipDragMath";
export const PIP_WIDTH = MATH_PIP_WIDTH;
export const PIP_HEIGHT = MATH_PIP_HEIGHT;
export const PIP_MIN_WIDTH = 72;
/** Allow dragging the frame larger into unused stage space. */
export const PIP_MAX_WIDTH = 240;
const PIP_ASPECT = PIP_HEIGHT / PIP_WIDTH;
const DRAG_ACTIVATION_PX = 6;

export type DraggableVideoPipProps = {
  tileId: "local" | "remote";
  user: CallParticipant | null;
  stream: MediaStream | null;
  isStreamOff?: boolean;
  muted?: boolean;
  fallbackLabel?: string;
  streamOffHint?: string;
  bounds: Pick<LayoutRectangle, "width" | "height"> | null;
  safeTop?: number;
  safeBottom?: number;
  pipReservedBottom?: number;
  position: { x: number; y: number };
  isHidden: boolean;
  hiddenEdge: PipEdge;
  tabLabel: string;
  onPositionChange: (pos: { x: number; y: number }) => void;
  onHide: (edge: PipEdge, lastPosition: { x: number; y: number }) => void;
  onRestore: () => void;
  /** Eye-off tuck (web hide-into-wall). */
  onToggleHidden?: () => void;
  disabled?: boolean;
  width?: number;
  height?: number;
  zIndex?: number;
  focusOnTap?: boolean;
  onFocus?: () => void;
  onExpand?: () => void;
  onSizeChange?: (width: number, height: number) => void;
  minWidth?: number;
  maxWidth?: number;
  resizable?: boolean;
  /** Android SurfaceView stacking above LiveVideoCaptureHost (default 2). */
  rtcZOrder?: number;
  /** Forbidden Y bands (e.g. dual-clip mid timeline) — drag settle snaps clear. */
  avoidBands?: readonly PipAvoidBand[];
  /** 0–1 Meet-style speaking level for the pulsing ring. */
  speakingLevel?: number;
  /** Pulsing recording icon on this small tile (no REC text). */
  showRecordingBadge?: boolean;
};

function readAnimatedXY(
  pan: Animated.ValueXY,
  fallback: { x: number; y: number }
): { x: number; y: number } {
  const x = (pan.x as Animated.Value & { _value?: number })._value;
  const y = (pan.y as Animated.Value & { _value?: number })._value;
  return {
    x: typeof x === "number" && Number.isFinite(x) ? x : fallback.x,
    y: typeof y === "number" && Number.isFinite(y) ? y : fallback.y,
  };
}

export function defaultPipPosition(
  tileId: "local" | "remote",
  bounds: Pick<LayoutRectangle, "width" | "height">,
  safeTop: number,
  reservedBottom: number
): { x: number; y: number } {
  return defaultPipPositionFromMath(tileId, bounds, safeTop, reservedBottom);
}

export function DraggableVideoPip({
  user,
  stream,
  isStreamOff,
  muted,
  fallbackLabel,
  streamOffHint,
  bounds,
  safeTop = 0,
  safeBottom = 0,
  pipReservedBottom,
  position,
  isHidden,
  hiddenEdge,
  tabLabel,
  onPositionChange,
  onHide,
  onRestore,
  onToggleHidden,
  disabled,
  width = PIP_WIDTH,
  height = PIP_HEIGHT,
  zIndex = 45,
  focusOnTap = false,
  onFocus,
  onExpand,
  onSizeChange,
  minWidth = PIP_MIN_WIDTH,
  maxWidth = PIP_MAX_WIDTH,
  resizable = false,
  rtcZOrder = 2,
  avoidBands,
  speakingLevel = 0,
  showRecordingBadge = false,
}: DraggableVideoPipProps) {
  const reservedBottom = pipReservedBottom ?? safeBottom + 80;
  const pan = useRef(new Animated.ValueXY(position)).current;
  const dragStart = useRef({ x: position.x, y: position.y });
  const releasePos = useRef(position);
  const didDragRef = useRef(false);
  const draggingRef = useRef(false);
  const sizeStart = useRef({ w: width, h: height });

  React.useEffect(() => {
    // Don't fight the finger — parent re-renders mid-drag must not reset pan.
    if (draggingRef.current) return;
    // Synced / persisted / pre-inset positions can sit over the timeline — clamp the
    // rendered spot, not just the drag result.
    const placed = bounds && !isHidden
      ? clampPipPosition(
          position.x,
          position.y,
          bounds,
          safeTop,
          reservedBottom,
          width,
          height,
          avoidBands
        )
      : position;
    pan.setValue({ x: placed.x, y: placed.y });
    dragStart.current = placed;
    releasePos.current = placed;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    position.x,
    position.y,
    pan,
    bounds?.width,
    bounds?.height,
    safeTop,
    reservedBottom,
    width,
    height,
    avoidBands,
    isHidden,
  ]);

  const settleTo = useCallback(
    (rawX: number, rawY: number, notify: boolean) => {
      if (!bounds) {
        draggingRef.current = false;
        if (notify) onPositionChange({ x: rawX, y: rawY });
        return;
      }
      const clamped = clampPipPosition(
        rawX,
        rawY,
        bounds,
        safeTop,
        reservedBottom,
        width,
        height,
        avoidBands
      );
      releasePos.current = clamped;
      Animated.spring(pan, {
        toValue: clamped,
        friction: 7,
        tension: 90,
        useNativeDriver: false,
      }).start(() => {
        draggingRef.current = false;
        if (notify) onPositionChange(clamped);
      });
    },
    [
      avoidBands,
      bounds,
      height,
      onPositionChange,
      pan,
      reservedBottom,
      safeTop,
      width,
    ]
  );

  // Rebuilding the PanResponder mid-gesture (parent re-renders, socket sync) resets
  // gesture.dx/dy and makes the tile jump — build it once and read props via a ref.
  const latest = useRef({
    bounds,
    disabled,
    isHidden,
    focusOnTap,
    onFocus,
    onHide,
    onPositionChange,
    reservedBottom,
    safeTop,
    settleTo,
    width,
    height,
  });
  latest.current = {
    bounds,
    disabled,
    isHidden,
    focusOnTap,
    onFocus,
    onHide,
    onPositionChange,
    reservedBottom,
    safeTop,
    settleTo,
    width,
    height,
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        // Claim a plain tap when this tile can focus. Previously the responder
        // only activated after movement, so the tap-to-focus release path was
        // unreachable unless the trainer first dragged the tile.
        onStartShouldSetPanResponder: () =>
          shouldCapturePipTap(latest.current),
        onMoveShouldSetPanResponder: (_, gesture) =>
          !latest.current.disabled &&
          !latest.current.isHidden &&
          (Math.abs(gesture.dx) > DRAG_ACTIVATION_PX ||
            Math.abs(gesture.dy) > DRAG_ACTIVATION_PX),
        // Keep the drag when a parent ScrollView / stage gesture asks for the touch.
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          draggingRef.current = true;
          didDragRef.current = false;
          pan.stopAnimation();
          dragStart.current = readAnimatedXY(pan, releasePos.current);
        },
        onPanResponderMove: (_, gesture) => {
          if (
            Math.abs(gesture.dx) > DRAG_ACTIVATION_PX ||
            Math.abs(gesture.dy) > DRAG_ACTIVATION_PX
          ) {
            didDragRef.current = true;
          }
          const p = latest.current;
          let nextX = dragStart.current.x + gesture.dx;
          let nextY = dragStart.current.y + gesture.dy;
          if (p.bounds) {
            // Screen clamp only — avoid-band snapping mid-drag teleports the tile;
            // settleTo springs it clear of the timeline on release.
            const clamped = clampPipPosition(
              nextX,
              nextY,
              p.bounds,
              p.safeTop,
              p.reservedBottom,
              p.width,
              p.height
            );
            nextX = clamped.x;
            nextY = clamped.y;
          }
          pan.setValue({ x: nextX, y: nextY });
        },
        onPanResponderRelease: (_, gesture) => {
          const p = latest.current;
          const rawX = dragStart.current.x + gesture.dx;
          const rawY = dragStart.current.y + gesture.dy;
          const moved = didDragRef.current;

          if (!moved && p.focusOnTap && p.onFocus) {
            draggingRef.current = false;
            pan.setValue({ x: releasePos.current.x, y: releasePos.current.y });
            p.onFocus();
            return;
          }

          if (!p.bounds) {
            draggingRef.current = false;
            p.onPositionChange({ x: rawX, y: rawY });
            return;
          }

          const edge = detectHideEdge(
            rawX,
            rawY,
            p.bounds,
            p.safeTop,
            p.reservedBottom,
            p.width,
            p.height
          );
          if (edge) {
            draggingRef.current = false;
            p.onHide(edge, releasePos.current);
            pan.setValue({ x: releasePos.current.x, y: releasePos.current.y });
            return;
          }

          p.settleTo(rawX, rawY, true);
        },
        onPanResponderTerminate: (_, gesture) => {
          const rawX = dragStart.current.x + gesture.dx;
          const rawY = dragStart.current.y + gesture.dy;
          latest.current.settleTo(rawX, rawY, true);
        },
      }),
    [pan]
  );

  const resizeResponder = useMemo(() => {
    if (!resizable || !onSizeChange || disabled) return null;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        sizeStart.current = { w: width, h: height };
      },
      onPanResponderMove: (_, gesture) => {
        if (!bounds) return;
        const stageMaxW = Math.min(
          maxWidth,
          Math.max(minWidth, bounds.width - position.x - 8)
        );
        const stageMaxH = Math.max(
          minWidth * PIP_ASPECT,
          bounds.height - reservedBottom - position.y - 8
        );
        const nextW = Math.min(
          stageMaxW,
          Math.max(minWidth, sizeStart.current.w + gesture.dx)
        );
        const nextH = Math.min(
          stageMaxH,
          Math.max(minWidth * PIP_ASPECT, nextW * PIP_ASPECT)
        );
        onSizeChange(Math.round(nextW), Math.round(nextH));
      },
    });
  }, [
    bounds,
    disabled,
    height,
    maxWidth,
    minWidth,
    onSizeChange,
    position.x,
    position.y,
    reservedBottom,
    resizable,
    width,
  ]);

  if (!bounds) return null;

  if (isHidden) {
    const sideEdge = hiddenEdge === "left" || hiddenEdge === "right";
    const firstName = tabLabel.trim().split(/\s+/)[0] ?? tabLabel;
    const sideTop = Math.min(
      Math.max(safeTop + 8, releasePos.current.y),
      Math.max(safeTop + 8, bounds.height - reservedBottom - 44)
    );
    const tabPosStyle =
      hiddenEdge === "left"
        ? { left: 4, top: sideTop }
        : hiddenEdge === "right"
          ? { right: 4, top: sideTop }
          : hiddenEdge === "top"
            ? { top: safeTop + 6, left: (bounds.width - 72) / 2 }
            : { bottom: reservedBottom + 8, left: (bounds.width - 72) / 2 };

    return (
      <Pressable
        style={[styles.edgeTabWrap, tabPosStyle]}
        onPress={onRestore}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={`Show ${tabLabel} camera`}
      >
        <View style={[styles.edgeTab, sideEdge && styles.edgeTabSide]}>
          <Icon name="eye-outline" size={14} color={meetingTheme.white} />
          <Text style={styles.edgeTabText} numberOfLines={1}>
            {firstName}
          </Text>
        </View>
      </Pressable>
    );
  }

  return (
    <Animated.View
      style={[
        styles.tile,
        isStreamOff && styles.tileCameraOff,
        {
          width,
          height,
          zIndex,
          transform: [{ translateX: pan.x }, { translateY: pan.y }],
        },
      ]}
      {...responder.panHandlers}
      accessibilityLabel={`${tabLabel} camera preview`}
    >
      <UserBox
        user={user}
        stream={stream}
        isStreamOff={isStreamOff}
        muted={muted}
        fallbackLabel={fallbackLabel}
        streamOffHint={streamOffHint}
        compact
        // A tucked-away tile is closed — don't spin a loader on it.
        showConnectingLoader={!isHidden}
        style={styles.tileInner}
        zOrder={rtcZOrder}
        speakingLevel={speakingLevel}
        waveInsetRight={onToggleHidden ? 36 : 8}
      />
      <RecordingPipBadge visible={showRecordingBadge} />
      {onToggleHidden ? (
        <Pressable
          style={styles.hideBtn}
          onPress={onToggleHidden}
          hitSlop={8}
          accessibilityLabel={`Hide ${tabLabel} camera`}
        >
          {/* Eye-off = tuck into wall — distinct from videocam-off (camera pause). */}
          <Icon name="eye-off-outline" size={16} color={meetingTheme.white} />
        </Pressable>
      ) : null}
      {onExpand ? (
        <Pressable
          style={styles.expandBtn}
          onPress={onExpand}
          hitSlop={8}
          accessibilityLabel={`Expand ${tabLabel} video`}
        >
          <Icon name="expand-outline" size={16} color={meetingTheme.white} />
        </Pressable>
      ) : null}
      {resizeResponder ? (
        <View
          style={styles.resizeHandle}
          {...resizeResponder.panHandlers}
          accessibilityLabel={`Resize ${tabLabel} video`}
        >
          <View style={styles.resizeGrip} />
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  tile: {
    position: "absolute",
    left: 0,
    top: 0,
  },
  tileCameraOff: {
    overflow: "hidden",
    borderRadius: 12,
  },
  tileInner: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: meetingTheme.border,
    backgroundColor: meetingTheme.videoPlaceholder,
  },
  expandBtn: {
    position: "absolute",
    top: 4,
    left: 4,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: meetingTheme.scrim,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 4,
  },
  hideBtn: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: meetingTheme.scrim,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 4,
  },
  resizeHandle: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 28,
    height: 28,
    zIndex: 5,
    alignItems: "flex-end",
    justifyContent: "flex-end",
    padding: 4,
  },
  resizeGrip: {
    width: 12,
    height: 12,
    borderRightWidth: 2,
    borderBottomWidth: 2,
    borderColor: meetingTheme.white,
    opacity: 0.85,
  },
  edgeTabWrap: {
    position: "absolute",
    zIndex: 56,
  },
  edgeTab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: meetingTheme.overlayHeavy,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    maxWidth: 96,
  },
  edgeTabSide: {
    maxWidth: 52,
    flexDirection: "column",
    paddingVertical: 8,
    paddingHorizontal: 6,
    gap: 2,
  },
  edgeTabText: {
    color: meetingTheme.white,
    fontSize: 11,
    fontWeight: "700",
  },
});
