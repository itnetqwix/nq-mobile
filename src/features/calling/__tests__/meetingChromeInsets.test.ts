import {
  CLIP_TIMELINE_HEIGHT,
  STAGE_TOP_CLEARANCE,
  computeMeetingChromeInsets,
} from "../meetingChromeInsets";
import {
  CLIP_MODE_PIP,
  defaultClipModeLocalPipLayout,
  defaultClipModeRemotePipLayout,
} from "../meetingTileUtils";
import { dualUnlockedMidTimelineBand } from "../pipDragMath";

describe("computeMeetingChromeInsets PIP clearance", () => {
  it("uses web-parity timeline height", () => {
    expect(CLIP_TIMELINE_HEIGHT).toBeGreaterThanOrEqual(48);
  });

  it("reserves web-parity stage top clearance for timer chrome", () => {
    expect(STAGE_TOP_CLEARANCE).toBe(46);
    const chrome = computeMeetingChromeInsets({
      safeTop: 47,
      safeBottom: 34,
    });
    expect(chrome.mainPaneTop).toBe(47 + STAGE_TOP_CLEARANCE);
  });

  it("reserves timeline in pipSafeBottom even with inline clip controls", () => {
    const withInline = computeMeetingChromeInsets({
      safeTop: 47,
      safeBottom: 34,
      inClipMode: true,
      inlineClipControls: true,
      actionBarHeight: 38,
    });
    const withoutClips = computeMeetingChromeInsets({
      safeTop: 47,
      safeBottom: 34,
      inClipMode: false,
      inlineClipControls: false,
      actionBarHeight: 38,
    });
    expect(withInline.clipTimelineReserve).toBe(CLIP_TIMELINE_HEIGHT + 8);
    expect(withInline.pipSafeBottom).toBeGreaterThan(withoutClips.pipSafeBottom);
    expect(withInline.pipSafeBottom).toBe(
      withoutClips.pipSafeBottom + withInline.clipTimelineReserve
    );
  });

  it("seeds clip-mode PIPs mid-stage above the reserved timeline dock", () => {
    const bounds = { width: 400, height: 800 };
    const chrome = computeMeetingChromeInsets({
      safeTop: 47,
      safeBottom: 34,
      inClipMode: true,
      inlineClipControls: true,
      actionBarHeight: 38,
    });
    const local = defaultClipModeLocalPipLayout(
      bounds,
      chrome.topChrome,
      chrome.pipSafeBottom
    );
    const remote = defaultClipModeRemotePipLayout(
      bounds,
      chrome.topChrome,
      chrome.pipSafeBottom
    );
    const dockTop = bounds.height - chrome.pipSafeBottom;
    expect(local.position.y).toBeGreaterThan(chrome.topChrome);
    expect(remote.position.y).toBeGreaterThan(chrome.topChrome);
    expect(local.position.y + CLIP_MODE_PIP.h).toBeLessThanOrEqual(dockTop + 0.5);
    expect(remote.position.y + CLIP_MODE_PIP.h).toBeLessThanOrEqual(dockTop + 0.5);
    expect(local.position.x).toBeGreaterThan(remote.position.x);
  });

  it("dual unlocked pockets stay clear of the mid-pane timeline band", () => {
    const bounds = { width: 400, height: 800 };
    const chrome = computeMeetingChromeInsets({
      safeTop: 47,
      safeBottom: 34,
      inClipMode: true,
      inlineClipControls: true,
      actionBarHeight: 38,
      dualInlineClipControls: true,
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
    const bandTop =
      (safeTop + (bounds.height - chrome.pipSafeBottom)) / 2 -
      CLIP_TIMELINE_HEIGHT -
      4;
    const bandBottom =
      (safeTop + (bounds.height - chrome.pipSafeBottom)) / 2 + 12;
    expect(local.position.y + CLIP_MODE_PIP.h).toBeLessThanOrEqual(bandTop + 0.5);
    expect(remote.position.y).toBeGreaterThanOrEqual(bandBottom - 0.5);
  });

  it("stage-edge band covers the real top-pane timeline and seeded PIPs clear it", () => {
    const bounds = { width: 393, height: 852 };
    const chrome = computeMeetingChromeInsets({
      safeTop: 59,
      safeBottom: 34,
      inClipMode: true,
      inlineClipControls: true,
      actionBarHeight: 38,
      dualInlineClipControls: true,
    });
    // UnlockedDualClipStage: two equal panes with a 4pt gap; top pane's slim
    // timeline docks at its bottom edge.
    const stageTop = chrome.mainPaneTop;
    const stageBottom = bounds.height - chrome.mainPaneBottom;
    const topPaneBottom = (stageTop + stageBottom) / 2 - 2;
    const timeline = { top: topPaneBottom - 36, bottom: topPaneBottom };

    const band = dualUnlockedMidTimelineBand(
      bounds,
      chrome.mainPaneTop,
      chrome.mainPaneBottom
    );
    expect(band.top).toBeLessThanOrEqual(timeline.top);
    expect(band.bottom).toBeGreaterThanOrEqual(timeline.bottom);

    const safeTop = chrome.topChrome + 44;
    const opts = { dualUnlockedSplit: true, midTimelineBand: band };
    for (const layout of [
      defaultClipModeLocalPipLayout(bounds, safeTop, chrome.pipSafeBottom, opts),
      defaultClipModeRemotePipLayout(bounds, safeTop, chrome.pipSafeBottom, opts),
    ]) {
      const y = layout.position.y;
      const overlaps = y < timeline.bottom && y + CLIP_MODE_PIP.h > timeline.top;
      expect(overlaps).toBe(false);
    }
  });

  it("annotation toolbar reserve does not double-count dual inline timeline", () => {
    const base = computeMeetingChromeInsets({
      safeTop: 47,
      safeBottom: 34,
      inClipMode: true,
      inlineClipControls: true,
      annotationToolbarOpen: true,
      annotationToolbarHeight: 56,
      actionBarHeight: 38,
      dualInlineClipControls: false,
    });
    const dual = computeMeetingChromeInsets({
      safeTop: 47,
      safeBottom: 34,
      inClipMode: true,
      inlineClipControls: true,
      annotationToolbarOpen: true,
      annotationToolbarHeight: 56,
      actionBarHeight: 38,
      dualInlineClipControls: true,
    });
    expect(base.bottomStackReserve).toBe(56 + 4);
    expect(dual.bottomStackReserve).toBe(base.bottomStackReserve);
    expect(dual.mainPaneBottom).toBe(base.mainPaneBottom);
  });
});
