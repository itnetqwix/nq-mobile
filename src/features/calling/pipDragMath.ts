/**
 * Pure PIP drag geometry — clamp free placement + hide-into-wall edge detect.
 */

import { CLIP_TIMELINE_HEIGHT } from "./meetingChromeInsets";

export type PipEdge = "left" | "right" | "top" | "bottom";

/** Horizontal band PIPs must not cover (e.g. dual-clip mid-pane timeline). */
export type PipAvoidBand = { top: number; bottom: number };

export const PIP_WIDTH = 88;
export const PIP_HEIGHT = 124;

/** Drag past ~35% off-screen → hide into wall (web pipLayout parity). */
export const HIDE_VISIBLE_RATIO = 0.35;

function basicClampPipPosition(
  x: number,
  y: number,
  bounds: { width: number; height: number },
  safeTop: number,
  reservedBottom: number,
  pipW: number,
  pipH: number
): { x: number; y: number } {
  const maxX = Math.max(0, bounds.width - pipW);
  const maxY = Math.max(safeTop, bounds.height - reservedBottom - pipH);
  return {
    x: Math.min(Math.max(0, x), maxX),
    y: Math.min(Math.max(safeTop, y), maxY),
  };
}

function pipOverlapsBand(
  y: number,
  pipH: number,
  band: PipAvoidBand
): boolean {
  return y < band.bottom && y + pipH > band.top;
}

/**
 * Dual unlocked clips: the two panes split the clip stage equally and the top
 * pane's timeline docks just above the seam (bottom timeline is already covered
 * by reservedBottom). Pass the stage's real edges — chrome `mainPaneTop` /
 * `mainPaneBottom` — not the PIP clamp insets, or the band misses the scrubber.
 */
export function dualUnlockedMidTimelineBand(
  bounds: { height: number },
  stageTop: number,
  stageBottomInset: number,
  timelineH = CLIP_TIMELINE_HEIGHT
): PipAvoidBand {
  const seam = (stageTop + bounds.height - stageBottomInset) / 2;
  return {
    top: seam - timelineH - 4,
    bottom: seam + 12,
  };
}

/** Pocket Y so dual-clip PIPs start clear of the mid-pane scrubber. */
export function dualUnlockedPipY(
  tileId: "local" | "remote",
  bounds: { height: number },
  safeTop: number,
  reservedBottom: number,
  pipH = PIP_HEIGHT,
  band: PipAvoidBand = dualUnlockedMidTimelineBand(bounds, safeTop, reservedBottom)
): number {
  const maxY = Math.max(safeTop, bounds.height - reservedBottom - pipH);
  if (tileId === "local") {
    // Just above mid timeline (top pane content — clears scrubber + top zoom).
    return Math.min(maxY, Math.max(safeTop, band.top - pipH - 8));
  }
  // Just below mid seam (bottom pane content).
  return Math.min(maxY, Math.max(safeTop, band.bottom + 8));
}

export function clampPipPosition(
  x: number,
  y: number,
  bounds: { width: number; height: number },
  safeTop: number,
  reservedBottom: number,
  pipW = PIP_WIDTH,
  pipH = PIP_HEIGHT,
  avoidBands?: readonly PipAvoidBand[]
): { x: number; y: number } {
  let next = basicClampPipPosition(
    x,
    y,
    bounds,
    safeTop,
    reservedBottom,
    pipW,
    pipH
  );
  if (!avoidBands?.length) return next;

  const maxY = Math.max(safeTop, bounds.height - reservedBottom - pipH);
  for (const band of avoidBands) {
    if (!pipOverlapsBand(next.y, pipH, band)) continue;
    const above = band.top - pipH;
    const below = band.bottom;
    const candidates: number[] = [];
    if (above >= safeTop) candidates.push(Math.min(above, maxY));
    if (below <= maxY) candidates.push(below);
    if (!candidates.length) {
      // Band eats the stage — pick the nearer playable edge.
      next = {
        ...next,
        y: next.y + pipH / 2 < (band.top + band.bottom) / 2 ? safeTop : maxY,
      };
      continue;
    }
    let best = candidates[0]!;
    let bestDist = Math.abs(best - next.y);
    for (let i = 1; i < candidates.length; i++) {
      const c = candidates[i]!;
      const d = Math.abs(c - next.y);
      if (d < bestDist) {
        best = c;
        bestDist = d;
      }
    }
    next = { ...next, y: best };
  }

  return basicClampPipPosition(
    next.x,
    next.y,
    bounds,
    safeTop,
    reservedBottom,
    pipW,
    pipH
  );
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
