/**
 * Map layer-UV strokes onto a capture canvas (screenshot / burn-in).
 */

import type { AnnotationStroke, CanvasSize } from "./types";
import { strokeUVsToLayerPoints, uvToLayerPoint } from "./coords";

/** Convert UV strokes to absolute px on `target` for Skia burn-in. */
export function projectAnnotationStrokesForBurnIn(
  strokes: AnnotationStroke[],
  target: CanvasSize
): AnnotationStroke[] {
  return strokes.map((stroke) => {
    if (stroke.shapeBounds) {
      const a = uvToLayerPoint(stroke.shapeBounds.u0, stroke.shapeBounds.v0, target);
      const b = uvToLayerPoint(stroke.shapeBounds.u1, stroke.shapeBounds.v1, target);
      return {
        ...stroke,
        points: [],
        shapeBounds: {
          u0: a.x / target.width,
          v0: a.y / target.height,
          u1: b.x / target.width,
          v1: b.y / target.height,
        },
      };
    }
    return {
      ...stroke,
      points: stroke.points,
      sourceCanvasSize: target,
    };
  });
}

/**
 * Pack layer-UV AnnotationStroke into RemoteStroke for composeAnnotationBurnInJpeg.
 * Keeps normalized UVs so burn-in can map onto the capture JPEG aspect.
 */
export function annotationStrokesToBurnInRemote(
  strokes: AnnotationStroke[]
): Array<{
  points: Array<{ x: number; y: number }>;
  color: string;
  width: number;
  kind?: AnnotationStroke["kind"];
  text?: string;
  shapeBounds?: { x0: number; y0: number; x1: number; y1: number };
  coordSpace: "contentUv" | "normalizedCanvas";
  contentAspect?: { width: number; height: number };
  contentFit?: "contain" | "cover";
  sourceCanvasSize?: CanvasSize;
  paneIndex?: 0 | 1;
  stage?: "clip" | "live";
}> {
  return strokes.map((s) => ({
    points: (s.points ?? []).map((p) => ({ x: p.u, y: p.v })),
    color: s.color,
    width: s.width,
    kind: s.kind,
    text: s.text,
    shapeBounds: s.shapeBounds
      ? {
          x0: s.shapeBounds.u0,
          y0: s.shapeBounds.v0,
          x1: s.shapeBounds.u1,
          y1: s.shapeBounds.v1,
        }
      : undefined,
    // UV against the source media frame only when the stroke says which frame;
    // otherwise it is UV over the layer box and must not be read as media UV.
    coordSpace: (s.contentAspect ? "contentUv" : "normalizedCanvas") as "contentUv" | "normalizedCanvas",
    contentAspect: s.contentAspect,
    contentFit: s.contentFit,
    sourceCanvasSize: s.sourceCanvasSize,
    paneIndex: s.paneIndex,
    stage: s.stage,
  }));
}

/** Absolute pixel points for offscreen drawing helpers. */
export function annotationStrokeToAbsolute(
  stroke: AnnotationStroke,
  size: CanvasSize
): {
  points: Array<{ x: number; y: number }>;
  shapeBounds?: { x0: number; y0: number; x1: number; y1: number };
  color: string;
  width: number;
  kind?: AnnotationStroke["kind"];
  text?: string;
} {
  if (stroke.shapeBounds) {
    const a = uvToLayerPoint(stroke.shapeBounds.u0, stroke.shapeBounds.v0, size);
    const b = uvToLayerPoint(stroke.shapeBounds.u1, stroke.shapeBounds.v1, size);
    return {
      points: [],
      shapeBounds: { x0: a.x, y0: a.y, x1: b.x, y1: b.y },
      color: stroke.color,
      width: stroke.width,
      kind: stroke.kind,
      text: stroke.text,
    };
  }
  return {
    points: strokeUVsToLayerPoints(stroke.points, size),
    color: stroke.color,
    width: stroke.width,
    kind: stroke.kind,
    text: stroke.text,
  };
}
