import {
  dualUnlockedPipY,
  midStagePipY,
  PIP_HEIGHT,
  PIP_WIDTH,
  type PipAvoidBand,
  type PipEdge,
} from "./pipDragMath";
import type { TileLayout } from "./useMeetingLayout";

/** Same footprint as live PIP / web strip (88×124). */
export const CLIP_MODE_PIP = { w: PIP_WIDTH, h: PIP_HEIGHT };

export type ClipModePipLayoutOpts = {
  /** Both unlocked dual panes visible — park clear of the mid-pane timeline. */
  dualUnlockedSplit?: boolean;
  /** Real mid-pane timeline band (from stage edges); estimated from PIP insets if omitted. */
  midTimelineBand?: PipAvoidBand;
};

/** Unset DEFAULT_TILE is (0,0) without nx/ny — never treat that as intentional. */
export function isUnsetTilePosition(tile: Pick<TileLayout, "x" | "y" | "nx" | "ny">): boolean {
  if (tile.nx != null && tile.ny != null) return false;
  return tile.x === 0 && tile.y === 0;
}

export function resolveTilePosition(
  tile: TileLayout,
  bounds: { width: number; height: number } | null,
  fallback: { x: number; y: number }
): { x: number; y: number } {
  if (bounds && tile.nx != null && tile.ny != null) {
    return { x: tile.nx * bounds.width, y: tile.ny * bounds.height };
  }
  if (isUnsetTilePosition(tile)) {
    return fallback;
  }
  if (typeof tile.x === "number" && typeof tile.y === "number") {
    return { x: tile.x, y: tile.y };
  }
  return fallback;
}

export function resolveTileSize(
  tile: TileLayout,
  bounds: { width: number; height: number } | null,
  fallback: { w: number; h: number }
): { w: number; h: number } {
  if (bounds && tile.nw != null && tile.nh != null) {
    return { w: tile.nw * bounds.width, h: tile.nh * bounds.height };
  }
  return {
    w: tile.w > 0 ? tile.w : fallback.w,
    h: tile.h > 0 ? tile.h : fallback.h,
  };
}

export function defaultLocalPipLayout(
  bounds: { width: number; height: number },
  safeTop: number,
  pipReservedBottom: number
): { position: { x: number; y: number }; size: { w: number; h: number }; hiddenEdge: PipEdge } {
  const y = midStagePipY(bounds, safeTop, pipReservedBottom, PIP_HEIGHT);
  return {
    position: { x: bounds.width - PIP_WIDTH - 16, y },
    size: { w: PIP_WIDTH, h: PIP_HEIGHT },
    hiddenEdge: "right",
  };
}

export function defaultClipModeLocalPipLayout(
  bounds: { width: number; height: number },
  safeTop: number,
  pipReservedBottom: number,
  opts?: ClipModePipLayoutOpts
): { position: { x: number; y: number }; size: { w: number; h: number }; hiddenEdge: PipEdge } {
  const y = opts?.dualUnlockedSplit
    ? dualUnlockedPipY(
        "local",
        bounds,
        safeTop,
        pipReservedBottom,
        CLIP_MODE_PIP.h,
        opts.midTimelineBand
      )
    : midStagePipY(bounds, safeTop, pipReservedBottom, CLIP_MODE_PIP.h);
  return {
    position: { x: bounds.width - CLIP_MODE_PIP.w - 14, y },
    size: { ...CLIP_MODE_PIP },
    hiddenEdge: "right",
  };
}

export function defaultClipModeRemotePipLayout(
  bounds: { width: number; height: number },
  safeTop: number,
  pipReservedBottom: number,
  opts?: ClipModePipLayoutOpts
): { position: { x: number; y: number }; size: { w: number; h: number }; hiddenEdge: PipEdge } {
  const y = opts?.dualUnlockedSplit
    ? dualUnlockedPipY(
        "remote",
        bounds,
        safeTop,
        pipReservedBottom,
        CLIP_MODE_PIP.h,
        opts.midTimelineBand
      )
    : midStagePipY(bounds, safeTop, pipReservedBottom, CLIP_MODE_PIP.h);
  return {
    position: { x: 14, y },
    size: { ...CLIP_MODE_PIP },
    hiddenEdge: "left",
  };
}
