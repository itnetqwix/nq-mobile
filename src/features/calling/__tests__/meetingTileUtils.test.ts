import {
  CLIP_MODE_PIP,
  defaultClipModeLocalPipLayout,
  defaultClipModeRemotePipLayout,
  defaultLocalPipLayout,
  isUnsetTilePosition,
  resolveTilePosition,
  resolveTileSize,
} from "../meetingTileUtils";
import { dualUnlockedMidTimelineBand, midStagePipY } from "../pipDragMath";
import type { TileLayout } from "../useMeetingLayout";
import {
  CLIP_TIMELINE_HEIGHT,
  computeMeetingChromeInsets,
} from "../meetingChromeInsets";

describe("meetingTileUtils", () => {
  const bounds = { width: 400, height: 800 };

  it("resolves normalized tile position across screen sizes", () => {
    const tile: TileLayout = {
      x: 0,
      y: 0,
      w: 88,
      h: 124,
      hidden: false,
      hiddenEdge: "right",
      nx: 0.75,
      ny: 0.12,
    };
    expect(resolveTilePosition(tile, bounds, { x: 1, y: 2 })).toEqual({
      x: 300,
      y: 96,
    });
  });

  it("falls back when normalized coords are missing", () => {
    const tile: TileLayout = {
      x: 22,
      y: 44,
      w: 88,
      h: 124,
      hidden: false,
      hiddenEdge: "right",
    };
    expect(resolveTilePosition(tile, bounds, { x: 0, y: 0 })).toEqual({
      x: 22,
      y: 44,
    });
  });

  it("treats DEFAULT_TILE (0,0) without nx/ny as unset and uses fallback", () => {
    const tile: TileLayout = {
      x: 0,
      y: 0,
      w: 88,
      h: 124,
      hidden: false,
      hiddenEdge: "right",
    };
    expect(isUnsetTilePosition(tile)).toBe(true);
    expect(resolveTilePosition(tile, bounds, { x: 99, y: 120 })).toEqual({
      x: 99,
      y: 120,
    });
  });

  it("resolves normalized tile size for Android/iOS parity", () => {
    const tile: TileLayout = {
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      hidden: false,
      hiddenEdge: "right",
      nw: 0.22,
      nh: 0.155,
    };
    expect(resolveTileSize(tile, bounds, { w: 88, h: 124 })).toEqual({
      w: 88,
      h: 124,
    });
  });

  it("seeds clip-mode corners for local and remote tiles mid-stage", () => {
    const local = defaultClipModeLocalPipLayout(bounds, 44, 120);
    const remote = defaultClipModeRemotePipLayout(bounds, 44, 120);
    expect(local.position.x).toBeGreaterThan(remote.position.x);
    expect(local.size.w).toBe(CLIP_MODE_PIP.w);
    expect(local.size.h).toBe(CLIP_MODE_PIP.h);
    expect(remote.hiddenEdge).toBe("left");
    const expectedY = midStagePipY(bounds, 44, 120, CLIP_MODE_PIP.h);
    expect(local.position.y).toBe(expectedY);
    expect(remote.position.y).toBe(expectedY);
    expect(local.position.y).toBeGreaterThan(44);
    expect(local.position.y + CLIP_MODE_PIP.h).toBeLessThanOrEqual(
      bounds.height - 120 + 0.5
    );
  });

  it("seeds dual unlocked PIPs in pockets clear of the mid timeline", () => {
    const chrome = computeMeetingChromeInsets({
      safeTop: 47,
      safeBottom: 34,
      inClipMode: true,
      inlineClipControls: true,
      actionBarHeight: 38,
    });
    const safeTop = chrome.topChrome + 44;
    const local = defaultClipModeLocalPipLayout(
      bounds,
      safeTop,
      chrome.pipSafeBottom,
      { dualUnlockedSplit: true }
    );
    const remote = defaultClipModeRemotePipLayout(
      bounds,
      safeTop,
      chrome.pipSafeBottom,
      { dualUnlockedSplit: true }
    );
    const band = dualUnlockedMidTimelineBand(
      bounds,
      safeTop,
      chrome.pipSafeBottom
    );
    expect(local.position.y + CLIP_MODE_PIP.h).toBeLessThanOrEqual(
      band.top + 0.5
    );
    expect(remote.position.y).toBeGreaterThanOrEqual(band.bottom - 0.5);
    expect(local.position.y).toBeLessThan(remote.position.y);
  });

  it("seeds live local PIP mid-stage clear of timeline reserve", () => {
    const chrome = computeMeetingChromeInsets({
      safeTop: 47,
      safeBottom: 34,
      inClipMode: true,
      inlineClipControls: true,
      actionBarHeight: 38,
    });
    const local = defaultLocalPipLayout(
      bounds,
      chrome.topChrome,
      chrome.pipSafeBottom
    );
    const dockTop = bounds.height - chrome.pipSafeBottom;
    expect(local.position.y).toBeGreaterThan(chrome.topChrome);
    expect(local.position.y + local.size.h).toBeLessThanOrEqual(dockTop + 0.5);
    expect(chrome.clipTimelineReserve).toBe(CLIP_TIMELINE_HEIGHT + 8);
  });
});
