/**
 * Serialize/parse annotation strokes for DRAW ↔ EMIT_DRAWING_CORDS (clip-mode compatible).
 */

import { meetingTheme } from "../meetingTheme";
import { absolutePointsToUV, layerPointToUV } from "./coords";
import type { AnnotationShapeKind, AnnotationStroke, CanvasSize, LayerUV } from "./types";

const DEFAULT_COLOR = meetingTheme.annotationStrokePalette[0];

/**
 * Coordinate space of a stroke's u/v on the wire.
 *
 * `videoUv` = normalized against the source media frame, so the receiver can
 * undo its own `contain`/`cover` crop and land on the same pixel even though its
 * tile has a different shape (phone portrait ↔ laptop landscape).
 * `layerUv` = plain fraction of the sender's layer box; only aligns when both
 * sides show the same box shape.
 */
function uvMeta(stroke: AnnotationStroke) {
  const a = stroke.contentAspect;
  if (a && a.width > 0 && a.height > 0) {
    return {
      coordSpace: "videoUv" as const,
      contentAspect: a,
      contentFit: stroke.contentFit ?? "contain",
    };
  }
  return { coordSpace: "layerUv" as const };
}

export function serializeAnnotationStroke(stroke: AnnotationStroke): string {
  if (
    stroke.shapeBounds &&
    stroke.kind &&
    stroke.kind !== "stroke" &&
    stroke.kind !== "text"
  ) {
    const b = stroke.shapeBounds;
    const webShape =
      stroke.kind === "circle"
        ? "circle"
        : stroke.kind === "line"
          ? "line"
          : stroke.kind === "arrow"
            ? "arrow"
            : "rect";
    return JSON.stringify({
      kind: "shape",
      ...uvMeta(stroke),
      paneIndex: stroke.paneIndex,
      stage: stroke.stage,
      targetUserId: stroke.targetUserId ?? undefined,
      shape: webShape,
      start: { u: b.u0, v: b.v0 },
      end: { u: b.u1, v: b.v1 },
      theme: { strokeStyle: stroke.color, lineWidth: stroke.width },
    });
  }
  if (stroke.kind === "text" && stroke.text && stroke.points[0]) {
    const p = stroke.points[0];
    return JSON.stringify({
      kind: "text",
      ...uvMeta(stroke),
      paneIndex: stroke.paneIndex,
      stage: stroke.stage,
      targetUserId: stroke.targetUserId ?? undefined,
      points: [{ u: p.u, v: p.v }],
      color: stroke.color,
      width: stroke.width,
      text: stroke.text,
      shapeKind: "text",
    });
  }
  return JSON.stringify({
    kind: "freehand",
    ...uvMeta(stroke),
    paneIndex: stroke.paneIndex,
    stage: stroke.stage,
    targetUserId: stroke.targetUserId ?? undefined,
    points: stroke.points.map((p) => ({ u: p.u, v: p.v })),
    color: stroke.color,
    width: stroke.width,
  });
}

function readPaneStage(
  obj: Record<string, unknown>
): Pick<AnnotationStroke, "paneIndex" | "stage" | "contentAspect" | "contentFit"> {
  return {
    paneIndex: obj.paneIndex === 1 ? 1 : obj.paneIndex === 0 ? 0 : undefined,
    stage: obj.stage === "live" || obj.stage === "clip" ? obj.stage : undefined,
    ...readAspect(obj),
  };
}

/** Sender's media aspect — without it a videoUv stroke degrades to layer UV. */
function readAspect(
  obj: Record<string, unknown>
): Pick<AnnotationStroke, "contentAspect" | "contentFit"> {
  const a = obj.contentAspect as { width?: number; height?: number } | undefined;
  if (!a || !(Number(a.width) > 0) || !(Number(a.height) > 0)) return {};
  return {
    contentAspect: { width: Number(a.width), height: Number(a.height) },
    contentFit: obj.contentFit === "cover" ? "cover" : "contain",
  };
}

function uvPointsFromMixed(
  pts: Array<{ u?: number; v?: number; x?: number; y?: number }>,
  canvasSize?: CanvasSize
): LayerUV[] {
  const cw = canvasSize?.width ?? 0;
  const ch = canvasSize?.height ?? 0;
  return pts.map((p) => {
    if (typeof p.u === "number" && typeof p.v === "number") {
      return { u: p.u, v: p.v };
    }
    if (cw > 0 && ch > 0) {
      return layerPointToUV(Number(p.x ?? 0), Number(p.y ?? 0), { width: cw, height: ch });
    }
    return { u: Number(p.x ?? 0), v: Number(p.y ?? 0) };
  });
}

export function parseAnnotationPayload(
  payload: Record<string, unknown>,
  canvasSize?: CanvasSize
): AnnotationStroke | null | "clear" {
  const raw = payload?.strikes;
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!parsed) return null;
  if (typeof parsed === "object" && parsed !== null && (parsed as { clear?: boolean }).clear) {
    return "clear";
  }

  // clip-mode / legacy: { stroke: { points: [{x,y}], ... } }
  if (typeof parsed === "object" && parsed !== null && (parsed as { stroke?: unknown }).stroke) {
    const stroke = (parsed as { stroke: Record<string, unknown> }).stroke;
    const pts = stroke.points as Array<{ x?: number; y?: number; u?: number; v?: number }> | undefined;
    if (!Array.isArray(pts) || pts.length < 1) return null;
    const kindRaw = String(stroke.kind ?? "stroke");
    const kind: AnnotationShapeKind =
      kindRaw === "text"
        ? "text"
        : kindRaw === "rect" || kindRaw === "circle" || kindRaw === "line" || kindRaw === "arrow"
          ? kindRaw
          : "stroke";
    const size = canvasSize ?? { width: 1, height: 1 };
    return {
      points: uvPointsFromMixed(pts, size),
      color: String(stroke.color ?? DEFAULT_COLOR),
      width: Number(stroke.width ?? 4),
      kind,
      text: stroke.text != null ? String(stroke.text) : undefined,
      sourceCanvasSize: canvasSize,
      ...readPaneStage(stroke),
    };
  }

  if (Array.isArray(parsed) && parsed.length > 0) {
    const first = parsed[0] as { x?: number; y?: number };
    if (typeof first.x === "number" && typeof first.y === "number") {
      const size = canvasSize ?? { width: 1, height: 1 };
      return {
        points: absolutePointsToUV(parsed as Array<{ x: number; y: number }>, size),
        color: DEFAULT_COLOR,
        width: 4,
        kind: "stroke",
        sourceCanvasSize: canvasSize,
      };
    }
  }

  if (typeof parsed !== "object" || parsed === null) return null;
  const obj = parsed as Record<string, unknown>;

  if (obj.kind === "freehand" && Array.isArray(obj.points)) {
    const pts = obj.points as Array<{ u?: number; v?: number; x?: number; y?: number }>;
    const coordSpace = String(obj.coordSpace ?? "");
    const isUv =
      coordSpace === "layerUv" ||
      coordSpace === "videoUv" ||
      coordSpace === "contentUv" ||
      coordSpace === "normalizedCanvas" ||
      (pts[0] && typeof pts[0].u === "number");
    const points = isUv
      ? uvPointsFromMixed(pts, canvasSize)
      : uvPointsFromMixed(pts, canvasSize);
    const shapeKind = obj.shapeKind === "text" || obj.text ? "text" : "stroke";
    return {
      points,
      color: String(obj.color ?? DEFAULT_COLOR),
      width: Number(obj.width ?? 4),
      kind: shapeKind,
      text: obj.text != null ? String(obj.text) : undefined,
      targetUserId: obj.targetUserId != null ? String(obj.targetUserId) : null,
      sourceCanvasSize: canvasSize,
      ...readPaneStage(obj),
    };
  }

  // Web emits kind: "text" — accept it directly.
  if (obj.kind === "text" && Array.isArray(obj.points)) {
    const pts = obj.points as Array<{ u?: number; v?: number; x?: number; y?: number }>;
    return {
      points: uvPointsFromMixed(pts, canvasSize),
      color: String(obj.color ?? DEFAULT_COLOR),
      width: Number(obj.width ?? 4),
      kind: "text",
      text: obj.text != null ? String(obj.text) : undefined,
      targetUserId: obj.targetUserId != null ? String(obj.targetUserId) : null,
      sourceCanvasSize: canvasSize,
      ...readPaneStage(obj),
    };
  }

  if (obj.kind === "shape" && obj.start && obj.end) {
    const start = obj.start as { u?: number; v?: number; x?: number; y?: number };
    const end = obj.end as { u?: number; v?: number; x?: number; y?: number };
    const shapeName = String(obj.shape ?? "rect").toLowerCase();
    const kind: AnnotationShapeKind =
      shapeName === "circle" || shapeName === "oval"
        ? "circle"
        : shapeName === "line"
          ? "line"
          : shapeName === "arrow"
            ? "arrow"
            : "rect";
    const theme = obj.theme as { strokeStyle?: string; lineWidth?: number } | undefined;
    const size = canvasSize ?? { width: 1, height: 1 };
    let u0: number;
    let v0: number;
    let u1: number;
    let v1: number;
    if (typeof start.u === "number" && typeof end.u === "number") {
      u0 = Number(start.u);
      v0 = Number(start.v ?? 0);
      u1 = Number(end.u);
      v1 = Number(end.v ?? 0);
    } else {
      const a = layerPointToUV(Number(start.x ?? 0), Number(start.y ?? 0), size);
      const b = layerPointToUV(Number(end.x ?? 0), Number(end.y ?? 0), size);
      u0 = a.u;
      v0 = a.v;
      u1 = b.u;
      v1 = b.v;
    }
    return {
      points: [],
      color: theme?.strokeStyle ?? DEFAULT_COLOR,
      width: typeof theme?.lineWidth === "number" ? theme.lineWidth : 4,
      kind,
      shapeBounds: { u0, v0, u1, v1 },
      targetUserId: obj.targetUserId != null ? String(obj.targetUserId) : null,
      sourceCanvasSize: canvasSize,
      ...readPaneStage(obj),
    };
  }

  return null;
}
