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
        // Store absolute in points for consumers that only read points — also keep bounds as UV of target (identity).
        // Burn-in compose uses a parallel adapter; keep UV valid for AnnotationCanvas-style render.
      };
    }
    // Points already UV — identity for any target size when drawn via uvToLayerPoint(target).
    return {
      ...stroke,
      points: stroke.points,
      sourceCanvasSize: target,
    };
  });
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
