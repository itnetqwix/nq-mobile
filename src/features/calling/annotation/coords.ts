/**
 * Practice/clip-mode coord math: layer-local px ↔ normalized UV, receive via canvasSize scale.
 * No object-fit UV, no chrome insets, no zoomPan — the layer IS the media content box.
 */

import type { CanvasSize, LayerPoint, LayerUV } from "./types";

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}

export function clampUV(uv: LayerUV | null | undefined): LayerUV | null {
  if (!uv || typeof uv.u !== "number" || typeof uv.v !== "number") return null;
  return { u: clamp01(uv.u), v: clamp01(uv.v) };
}

/** Layer-local pixel → normalized UV (Practice fraction of drawing surface). */
export function layerPointToUV(x: number, y: number, size: CanvasSize): LayerUV {
  return {
    u: clamp01(size.width > 0 ? x / size.width : 0),
    v: clamp01(size.height > 0 ? y / size.height : 0),
  };
}

/** Normalized UV → layer-local pixel. */
export function uvToLayerPoint(u: number, v: number, size: CanvasSize): LayerPoint {
  const uv = clampUV({ u, v }) ?? { u: 0, v: 0 };
  return {
    x: uv.u * size.width,
    y: uv.v * size.height,
  };
}

/**
 * clip-mode receive: absolute sender px × (localSize / senderCanvasSize).
 * Equivalent to UV when sender px = u * senderW.
 */
export function scalePointByCanvasSize(
  point: LayerPoint,
  senderSize: CanvasSize,
  localSize: CanvasSize
): LayerPoint {
  const sx = senderSize.width > 0 ? localSize.width / senderSize.width : 1;
  const sy = senderSize.height > 0 ? localSize.height / senderSize.height : 1;
  return { x: point.x * sx, y: point.y * sy };
}

/** Map stroke UVs to local layer pixels. */
export function strokeUVsToLayerPoints(
  uvs: LayerUV[],
  localSize: CanvasSize
): LayerPoint[] {
  return uvs.map((p) => uvToLayerPoint(p.u, p.v, localSize));
}

/** Absolute sender points → UV using sender canvasSize (clip-mode path). */
export function absolutePointsToUV(
  points: LayerPoint[],
  senderSize: CanvasSize
): LayerUV[] {
  return points.map((p) => layerPointToUV(p.x, p.y, senderSize));
}

/** Cross-size identity: same UV → same media fraction on any canvas. */
export function mapUVAcrossSizes(
  uv: LayerUV,
  _senderSize: CanvasSize,
  localSize: CanvasSize
): LayerPoint {
  return uvToLayerPoint(uv.u, uv.v, localSize);
}
