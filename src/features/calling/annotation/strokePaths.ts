import { Skia, type SkPath } from "@shopify/react-native-skia";

import type { AnnotationShapeKind, AnnotationTool, LayerPoint } from "./types";

export function freehandPathFromPoints(points: LayerPoint[]): SkPath {
  const path = Skia.PathBuilder.Make();
  if (points.length === 0) return path.build();
  path.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    path.lineTo(points[i].x, points[i].y);
  }
  return path.build();
}

export function shapePath(
  tool: AnnotationTool | AnnotationShapeKind,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): SkPath {
  const path = Skia.PathBuilder.Make();
  const left = Math.min(x0, x1);
  const top = Math.min(y0, y1);
  const w = Math.abs(x1 - x0);
  const h = Math.abs(y1 - y0);
  if (tool === "line" || tool === "arrow") {
    path.moveTo(x0, y0);
    path.lineTo(x1, y1);
    if (tool === "arrow") {
      const angle = Math.atan2(y1 - y0, x1 - x0);
      const head = 12;
      path.moveTo(x1, y1);
      path.lineTo(
        x1 - head * Math.cos(angle - Math.PI / 6),
        y1 - head * Math.sin(angle - Math.PI / 6)
      );
      path.moveTo(x1, y1);
      path.lineTo(
        x1 - head * Math.cos(angle + Math.PI / 6),
        y1 - head * Math.sin(angle + Math.PI / 6)
      );
    }
    return path.build();
  }
  if (tool === "rect") {
    path.addRect({ x: left, y: top, width: w, height: h });
    return path.build();
  }
  if (tool === "circle") {
    path.addOval({ x: left, y: top, width: w, height: h });
    return path.build();
  }
  return path.build();
}

export function annotationStrokePath(
  kind: AnnotationShapeKind | undefined,
  points: LayerPoint[],
  shapeBounds?: { x0: number; y0: number; x1: number; y1: number }
): SkPath {
  if (shapeBounds) {
    return shapePath(
      kind ?? "rect",
      shapeBounds.x0,
      shapeBounds.y0,
      shapeBounds.x1,
      shapeBounds.y1
    );
  }
  return freehandPathFromPoints(points);
}
