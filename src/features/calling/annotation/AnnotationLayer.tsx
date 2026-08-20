/**
 * Positions the annotation canvas over a measured media content rect (stage coords),
 * or fills parent when used inside ClipPlayer's zoom/pan transform.
 */

import React from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";

import { AnnotationCanvas } from "./AnnotationCanvas";
import type { AnnotationStroke, AnnotationTool, CanvasSize, MediaRect } from "./types";

type Props = {
  /** When set, layer is absolutely positioned in parent (stage) coords. Omit to fill parent. */
  mediaRect?: MediaRect | null;
  enabled: boolean;
  showRemoteLayer?: boolean;
  commitToRemoteLayer?: boolean;
  tool?: AnnotationTool;
  color?: string;
  strokeWidth?: number;
  remoteStrokes?: AnnotationStroke[];
  paneIndex?: 0 | 1;
  stage?: "clip" | "live";
  targetUserId?: string | null;
  filterPaneIndex?: 0 | 1 | null;
  /** Intrinsic media size — switches sync to source-media UV (cross-device live). */
  contentAspect?: { width: number; height: number } | null;
  contentFit?: "contain" | "cover";
  zoomPan?: { zoom: number; pan: { x: number; y: number } } | null;
  onStrokeComplete?: (stroke: AnnotationStroke, canvasSize: CanvasSize) => void;
  style?: ViewStyle;
};

export function AnnotationLayer({
  mediaRect,
  enabled,
  showRemoteLayer = true,
  commitToRemoteLayer = false,
  tool,
  color,
  strokeWidth,
  remoteStrokes,
  paneIndex,
  stage,
  targetUserId,
  filterPaneIndex,
  contentAspect,
  contentFit,
  zoomPan,
  onStrokeComplete,
  style,
}: Props) {
  const positioned =
    mediaRect != null && mediaRect.width > 0 && mediaRect.height > 0
      ? {
          position: "absolute" as const,
          left: mediaRect.x,
          top: mediaRect.y,
          width: mediaRect.width,
          height: mediaRect.height,
        }
      : StyleSheet.absoluteFillObject;

  const ready = mediaRect == null || (mediaRect.width > 0 && mediaRect.height > 0);
  if (!ready && !showRemoteLayer) return null;

  return (
    <View
      style={[positioned, style]}
      pointerEvents={enabled ? "auto" : "none"}
      collapsable={false}
    >
      <AnnotationCanvas
        enabled={enabled && ready}
        showRemoteLayer={showRemoteLayer}
        commitToRemoteLayer={commitToRemoteLayer}
        tool={tool}
        color={color}
        strokeWidth={strokeWidth}
        remoteStrokes={remoteStrokes}
        paneIndex={paneIndex}
        stage={stage}
        targetUserId={targetUserId}
        filterPaneIndex={filterPaneIndex}
        contentAspect={contentAspect}
        contentFit={contentFit}
        zoomPan={zoomPan}
        onStrokeComplete={onStrokeComplete}
      />
    </View>
  );
}
