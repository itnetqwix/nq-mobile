/**
 * Pure helpers for annotation burn-in pixel mapping (Jest-safe, no Skia).
 */

export type BurnInStrokeLike = {
  points?: Array<{ x: number; y: number }>;
  color: string;
  width: number;
  kind?: string;
  text?: string;
  shapeBounds?: { x0: number; y0: number; x1: number; y1: number };
  coordSpace?: string;
  sourceCanvasSize?: { width: number; height: number };
  paneIndex?: 0 | 1;
  stage?: "clip" | "live";
};

function isUnitInterval(n: number): boolean {
  return Number.isFinite(n) && n >= -0.01 && n <= 1.01;
}

/** True when points are normalized UV (layer / content), not absolute px. */
export function strokeLooksLikeUv(stroke: BurnInStrokeLike): boolean {
  const space = String(stroke.coordSpace ?? "");
  if (
    space === "layerUv" ||
    space === "contentUv" ||
    space === "normalizedCanvas" ||
    space === "videoUv"
  ) {
    return true;
  }
  if (space === "canvasPx") return false;
  const pts = stroke.points ?? [];
  if (pts.length > 0 && pts.every((p) => isUnitInterval(p.x) && isUnitInterval(p.y))) {
    return true;
  }
  const b = stroke.shapeBounds;
  if (
    b &&
    isUnitInterval(b.x0) &&
    isUnitInterval(b.y0) &&
    isUnitInterval(b.x1) &&
    isUnitInterval(b.y1)
  ) {
    return true;
  }
  return false;
}

/**
 * Map layer-space strokes onto the captured image pixels.
 * UV → image; absolute px → UV via sourceCanvasSize/layerSize then → image.
 */
export function mapStrokesToImagePixels<T extends BurnInStrokeLike>(
  strokes: T[],
  layerSize: { width: number; height: number },
  imageSize: { width: number; height: number }
): T[] {
  const lw = Math.max(1, layerSize.width);
  const lh = Math.max(1, layerSize.height);
  const iw = Math.max(1, imageSize.width);
  const ih = Math.max(1, imageSize.height);

  return strokes.map((stroke) => {
    const src = stroke.sourceCanvasSize;
    const sw = Math.max(1, src?.width ?? lw);
    const sh = Math.max(1, src?.height ?? lh);
    const asUv = strokeLooksLikeUv(stroke);
    const widthScale = iw / sw;

    const toImg = (x: number, y: number) => {
      if (asUv) {
        return { x: x * iw, y: y * ih };
      }
      return { x: (x / sw) * iw, y: (y / sh) * ih };
    };

    const bounds = stroke.shapeBounds;
    return {
      ...stroke,
      coordSpace: "canvasPx",
      sourceCanvasSize: imageSize,
      width: Math.max(1, (stroke.width || 4) * widthScale),
      points: (stroke.points ?? []).map((p) => toImg(p.x, p.y)),
      shapeBounds: bounds
        ? {
            x0: toImg(bounds.x0, bounds.y0).x,
            y0: toImg(bounds.x0, bounds.y0).y,
            x1: toImg(bounds.x1, bounds.y1).x,
            y1: toImg(bounds.x1, bounds.y1).y,
          }
        : undefined,
    };
  });
}
