/**
 * Pure PIP drag geometry — clamp free placement + hide-into-wall edge detect.
 */

export type PipEdge = "left" | "right" | "top" | "bottom";

export const PIP_WIDTH = 88;
export const PIP_HEIGHT = 124;

/** Drag past ~35% off-screen → hide into wall (web pipLayout parity). */
export const HIDE_VISIBLE_RATIO = 0.35;

export function clampPipPosition(
  x: number,
  y: number,
  bounds: { width: number; height: number },
  safeTop: number,
  reservedBottom: number,
  pipW = PIP_WIDTH,
  pipH = PIP_HEIGHT
): { x: number; y: number } {
  const maxX = Math.max(0, bounds.width - pipW);
  const maxY = Math.max(safeTop, bounds.height - reservedBottom - pipH);
  return {
    x: Math.min(Math.max(0, x), maxX),
    y: Math.min(Math.max(safeTop, y), maxY),
  };
}

/**
 * Hide PIP only when dragged off the screen (visible area drops below threshold).
 * Edge picked by which boundary the tile crossed (left/right/top/bottom).
 */
export function detectHideEdge(
  x: number,
  y: number,
  bounds: { width: number; height: number },
  safeTop: number,
  reservedBottom: number,
  pipW = PIP_WIDTH,
  pipH = PIP_HEIGHT
): PipEdge | null {
  const w = bounds.width;
  const h = bounds.height;
  const playBottom = h - reservedBottom;

  const visibleW = Math.max(0, Math.min(x + pipW, w) - Math.max(x, 0));
  const visibleH = Math.max(
    0,
    Math.min(y + pipH, playBottom) - Math.max(y, safeTop)
  );
  const visibleArea = visibleW * visibleH;
  const tileArea = pipW * pipH;
  if (tileArea <= 0) return null;
  if (visibleArea / tileArea >= HIDE_VISIBLE_RATIO) return null;

  const offLeft = Math.max(0, -x);
  const offRight = Math.max(0, x + pipW - w);
  const offTop = Math.max(0, safeTop - y);
  const offBottom = Math.max(0, y + pipH - playBottom);
  // Pick the side with the most overhang — min() wrongly ties on zeros.
  const offs: Array<[PipEdge, number]> = [
    ["left", offLeft],
    ["right", offRight],
    ["top", offTop],
    ["bottom", offBottom],
  ];
  let best: PipEdge = "left";
  let bestOff = -1;
  for (const [edge, off] of offs) {
    if (off > bestOff) {
      bestOff = off;
      best = edge;
    }
  }
  return bestOff > 0 ? best : null;
}

/**
 * Default PIP Y: ~35% down the usable stage so tiles clear top timer chrome
 * and stay above the clip timeline / action bar reserve.
 */
export function midStagePipY(
  bounds: { height: number },
  safeTop: number,
  reservedBottom: number,
  pipH = PIP_HEIGHT
): number {
  const maxY = Math.max(safeTop, bounds.height - reservedBottom - pipH);
  const usable = Math.max(0, maxY - safeTop);
  return safeTop + usable * 0.35;
}

export function defaultPipPosition(
  tileId: "local" | "remote",
  bounds: { width: number; height: number },
  safeTop: number,
  reservedBottom: number
): { x: number; y: number } {
  const y = midStagePipY(bounds, safeTop, reservedBottom);
  if (tileId === "local") {
    return { x: bounds.width - PIP_WIDTH - 16, y };
  }
  return { x: 16, y };
}
