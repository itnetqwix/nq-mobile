/**
 * Media-anchored annotation model (Practice draw + clip-mode sync).
 * Points live in layer UV [0,1]² over the visible media content box.
 */

export type AnnotationTool =
  | "freehand"
  | "line"
  | "rect"
  | "circle"
  | "arrow"
  | "text";

export type AnnotationShapeKind =
  | "stroke"
  | "text"
  | "rect"
  | "circle"
  | "line"
  | "arrow";

export type LayerPoint = { x: number; y: number };
export type LayerUV = { u: number; v: number };

export type CanvasSize = { width: number; height: number };

export type MediaRect = { x: number; y: number; width: number; height: number };

/** Stroke stored / synced in layer UV space. */
export type AnnotationStroke = {
  points: LayerUV[];
  color: string;
  width: number;
  kind?: AnnotationShapeKind;
  text?: string;
  /** Shape corners in layer UV. */
  shapeBounds?: { u0: number; v0: number; u1: number; v1: number };
  paneIndex?: 0 | 1;
  stage?: "clip" | "live";
  targetUserId?: string | null;
  /** Sender layer bitmap size — clip-mode scale fallback / width hint. */
  sourceCanvasSize?: CanvasSize;
  /**
   * When set, `points` / `shapeBounds` are normalized in the SOURCE media frame
   * rather than the layer box, so the same UV names the same pixel on a phone
   * and a laptop whose tiles crop the stream differently.
   */
  contentAspect?: { width: number; height: number };
  contentFit?: "contain" | "cover";
};

export const ANNOTATION_EVENTS = {
  DRAW: "DRAW",
  EMIT_DRAWING_CORDS: "EMIT_DRAWING_CORDS",
  EMIT_CLEAR_CANVAS: "EMIT_CLEAR_CANVAS",
  ON_CLEAR_CANVAS: "ON_CLEAR_CANVAS",
  TOGGLE_DRAWING_MODE: "TOGGLE_DRAWING_MODE",
} as const;
