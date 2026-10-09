/**
 * Pure helpers for annotation burn-in pixel mapping (Jest-safe, no Skia).
 */

import { getObjectFitCoverRect } from "./annotationCoords";

export type BurnInStrokeLike = {
  points?: Array<{ x: number; y: number }>;
  color: string;
  width: number;
  kind?: string;
  text?: string;
  shapeBounds?: { x0: number; y0: number; x1: number; y1: number };
  coordSpace?: string;
  sourceCanvasSize?: { width: number; height: number };
  /** Media aspect that `contentUv` is normalized against. */
  contentAspect?: { width: number; height: number };
  contentFit?: "contain" | "cover";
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
  // No declared space but a real source canvas: these are absolute px. A stroke
  // near the origin must not be mistaken for UV and scaled by the image size.
  const src = stroke.sourceCanvasSize;
  if (!space && src && src.width > 2 && src.height > 2) return false;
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
 * What the base image is relative to the media the strokes were drawn on:
 * - "frame": the whole media frame (clip frames) — `contentUv` maps edge to edge.
 * - "cover": a cover-crop of the media at the image's own aspect (the live
 *   capture host renders the stream `objectFit="cover"`), so `contentUv` has to
 *   go through the cover rect or strokes land at the wrong spot whenever the
 *   stream aspect differs from the image aspect.
 */
export type BurnInBaseFit = "frame" | "cover";

/**
 * Map layer-space strokes onto the captured image pixels.
 * UV → image; absolute px → UV via sourceCanvasSize/layerSize then → image.
 */
export function mapStrokesToImagePixels<T extends BurnInStrokeLike>(
  strokes: T[],
  layerSize: { width: number; height: number },
  imageSize: { width: number; height: number },
  opts?: { baseFit?: BurnInBaseFit }
): T[] {
  const lw = Math.max(1, layerSize.width);
  const lh = Math.max(1, layerSize.height);
  const iw = Math.max(1, imageSize.width);
  const ih = Math.max(1, imageSize.height);
  const baseFit = opts?.baseFit ?? "frame";

  return strokes.map((stroke) => {
    const src = stroke.sourceCanvasSize;
    const sw = Math.max(1, src?.width ?? lw);
    const sh = Math.max(1, src?.height ?? lh);
    const asUv = strokeLooksLikeUv(stroke);
    let widthScale = iw / sw;

    const aspect = stroke.contentAspect;
    const coverRect =
      baseFit === "cover" &&
      stroke.coordSpace === "contentUv" &&
      aspect &&
      aspect.width > 0 &&
      aspect.height > 0
        ? getObjectFitCoverRect(iw, ih, aspect.width, aspect.height)
        : null;

    if (coverRect) {
      // Line width was authored against the tile's own content rect; keep the
      // stroke the same fraction of the picture it was drawn on.
      const tileRect = getObjectFitCoverRect(sw, sh, aspect!.width, aspect!.height);
      const tileFit = stroke.contentFit === "contain" ? null : tileRect;
      if (tileFit && tileFit.width > 0) widthScale = coverRect.width / tileFit.width;
    }

    const toImg = (x: number, y: number) => {
      if (coverRect) {
        return { x: coverRect.x + x * coverRect.width, y: coverRect.y + y * coverRect.height };
      }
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
