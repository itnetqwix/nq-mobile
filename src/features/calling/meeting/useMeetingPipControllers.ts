import { useCallback, useEffect, useMemo, useRef } from "react";

import {
  defaultPipPosition,
  midStagePipY,
  PIP_HEIGHT,
  PIP_WIDTH,
  type PipEdge,
} from "../components/DraggableVideoPip";
import {
  clampPipPosition,
  dualUnlockedMidTimelineBand,
  type PipAvoidBand,
} from "../pipDragMath";
import {
  CLIP_MODE_PIP,
  CLIP_MODE_STRIP,
  defaultClipModeLocalPipLayout,
  defaultClipModeRemotePipLayout,
  defaultLocalPipLayout,
  isUnsetTilePosition,
  resolveTilePosition,
  resolveTileSize,
} from "../meetingTileUtils";

type Bounds = { width: number; height: number } | null;

type MeetingLayoutApi = {
  focusPip: any;
  focusedStreamId: string | null;
  tiles: { local: any; remote: any };
  liveCameraStacked: boolean;
  updateFocusPip: (patch: any) => void;
  updateTile: (tile: "local" | "remote", patch: any) => void;
};

type ChromeApi = {
  insets: { top: number };
  topChrome: number;
  pipSafeBottom: number;
  /** Clip stage edges — the dual panes (and their timelines) are laid out inside these. */
  mainPaneTop: number;
  mainPaneBottom: number;
};

type ClipSyncApi = {
  isPlaying: boolean;
  activeClipId: string | null;
  togglePlay: (playing: boolean) => void;
  /** Local-only pause (no socket emit). */
  pauseAllLocal: () => void;
};

/** Match MeetingCaptureVideoOverlays pipTopSafe (timer chrome above tiles). */
const PIP_TOP_EXTRA = 44;

function defaultFocusPipPosition(
  bounds: { width: number; height: number },
  safeTop: number,
  reservedBottom: number,
  size: { w: number; h: number }
): { x: number; y: number } {
  return {
    x: Math.max(0, bounds.width - size.w - 12),
    y: midStagePipY(bounds, safeTop, reservedBottom, size.h),
  };
}

export function useMeetingPipControllers({
  isTrainer: _isTrainer,
  winW,
  winH,
  meetingBounds,
  meetingLayout,
  chrome,
  hasClipStage,
  dualUnlockedSplit = false,
  dualStackedSplit = false,
  clipSync,
  activeClipUri,
  setClipNaturalSize,
  pipPositionPatch,
  updatePosition,
  hideTile,
  restoreTile,
}: {
  isTrainer: boolean;
  winW: number;
  winH: number;
  meetingBounds: Bounds;
  meetingLayout: MeetingLayoutApi;
  chrome: ChromeApi;
  hasClipStage: boolean;
  /** Both dual unlocked panes visible — mid-stage timeline must stay clear. */
  dualUnlockedSplit?: boolean;
  /** Both stacked panes visible, including locked mode — protect the upper timeline. */
  dualStackedSplit?: boolean;
  clipSync: ClipSyncApi;
  activeClipUri: string | null;
  setClipNaturalSize: (v: null) => void;
  pipPositionPatch: (
    pos: { x: number; y: number },
    size?: { w: number; h: number }
  ) => Record<string, number>;
  updatePosition: (tile: "local" | "remote", pos: { x: number; y: number }) => void;
  hideTile: (
    tile: "local" | "remote",
    edge: PipEdge,
    lastPos: { x: number; y: number }
  ) => void;
  restoreTile: (tile: "local" | "remote") => void;
}) {
  const pipBounds = meetingBounds ?? { width: winW, height: winH };
  const safeTop = chrome.topChrome ?? chrome.insets.top;
  const clipPipSafeTop = safeTop + PIP_TOP_EXTRA;

  const midTimelineBand = useMemo((): PipAvoidBand | undefined => {
    if (!dualStackedSplit || !meetingBounds) return undefined;
    return dualUnlockedMidTimelineBand(
      meetingBounds,
      chrome.mainPaneTop,
      chrome.mainPaneBottom
    );
  }, [dualStackedSplit, meetingBounds, chrome.mainPaneTop, chrome.mainPaneBottom]);

  const pipAvoidBands = useMemo(
    (): readonly PipAvoidBand[] | undefined =>
      midTimelineBand ? [midTimelineBand] : undefined,
    [midTimelineBand]
  );

  const clipLayoutOpts = useMemo(
    () => ({
      stacked: meetingLayout.liveCameraStacked,
      dualUnlockedSplit: dualUnlockedSplit || dualStackedSplit,
      midTimelineBand,
    }),
    [dualUnlockedSplit, dualStackedSplit, meetingLayout.liveCameraStacked, midTimelineBand]
  );

  const clipModeBox = meetingLayout.liveCameraStacked ? CLIP_MODE_STRIP : CLIP_MODE_PIP;

  const focusPipSize = useMemo(() => {
    const fp = meetingLayout.focusPip;
    if (fp.nw != null && meetingBounds) {
      return {
        w: fp.nw * meetingBounds.width,
        h: (fp.nh ?? 0.7) * meetingBounds.height,
      };
    }
    return {
      w: fp.w > 0 ? fp.w : PIP_WIDTH,
      h: fp.h > 0 ? fp.h : PIP_HEIGHT,
    };
  }, [meetingLayout.focusPip, meetingBounds]);

  const focusPipPosition = useMemo(() => {
    const fp = meetingLayout.focusPip;
    if (fp.nx != null && fp.ny != null && meetingBounds) {
      return { x: fp.nx * meetingBounds.width, y: fp.ny * meetingBounds.height };
    }
    if (!isUnsetTilePosition(fp) && typeof fp.x === "number" && typeof fp.y === "number") {
      return { x: fp.x, y: fp.y };
    }
    return defaultFocusPipPosition(
      pipBounds,
      safeTop,
      chrome.pipSafeBottom,
      focusPipSize
    );
  }, [
    meetingLayout.focusPip,
    meetingBounds,
    pipBounds,
    focusPipSize,
    safeTop,
    chrome.pipSafeBottom,
  ]);

  const inClipMode = hasClipStage;
  const inLiveFocus = meetingLayout.focusedStreamId != null;
  const wasInLiveFocusRef = useRef(false);
  useEffect(() => {
    if (inLiveFocus && !wasInLiveFocusRef.current) {
      // Entering live focus must never leave (or start) a clip playing behind it.
      // Trainer pauses + tells the trainee; trainee also pauses locally right away.
      clipSync.togglePlay(false);
      clipSync.pauseAllLocal();
    }
    wasInLiveFocusRef.current = inLiveFocus;
  }, [inLiveFocus, clipSync]);
  useEffect(() => {
    setClipNaturalSize(null);
  }, [activeClipUri, clipSync.activeClipId, setClipNaturalSize]);

  useEffect(() => {
    if (!inLiveFocus || !meetingBounds) return;
    if (meetingLayout.focusPip.nx != null) return;
    if (!isUnsetTilePosition(meetingLayout.focusPip)) return;
    const pos = defaultFocusPipPosition(
      meetingBounds,
      safeTop,
      chrome.pipSafeBottom,
      focusPipSize
    );
    meetingLayout.updateFocusPip(pipPositionPatch(pos, focusPipSize));
  }, [
    inLiveFocus,
    meetingBounds,
    meetingLayout.focusPip.nx,
    meetingLayout.focusPip.x,
    meetingLayout.focusPip.y,
    meetingLayout.updateFocusPip,
    pipPositionPatch,
    focusPipSize,
    safeTop,
    chrome.pipSafeBottom,
  ]);

  const defaultLiveLocalPipFallback = useMemo(() => {
    if (!meetingBounds) return { x: 0, y: 0 };
    return defaultPipPosition(
      "local",
      meetingBounds,
      chrome.insets.top,
      chrome.pipSafeBottom
    );
  }, [meetingBounds, chrome.insets.top, chrome.pipSafeBottom]);

  const defaultLiveLocalPipPosition = useMemo(
    () =>
      resolveTilePosition(
        meetingLayout.tiles.local,
        meetingBounds,
        defaultLiveLocalPipFallback
      ),
    [meetingLayout.tiles.local, meetingBounds, defaultLiveLocalPipFallback]
  );

  const defaultLiveLocalPipSize = useMemo(
    () =>
      resolveTileSize(meetingLayout.tiles.local, meetingBounds, {
        w: PIP_WIDTH,
        h: PIP_HEIGHT,
      }),
    [meetingLayout.tiles.local, meetingBounds]
  );

  useEffect(() => {
    if (!meetingBounds || inLiveFocus || inClipMode) return;
    const tile = meetingLayout.tiles.local;
    if (tile.nx != null && tile.ny != null) return;
    if (!isUnsetTilePosition(tile)) return;
    const seeded = defaultLocalPipLayout(
      meetingBounds,
      chrome.insets.top,
      chrome.pipSafeBottom
    );
    meetingLayout.updateTile("local", {
      ...pipPositionPatch(seeded.position, seeded.size),
      hidden: false,
      hiddenEdge: tile.hiddenEdge ?? seeded.hiddenEdge,
    });
  }, [
    meetingBounds,
    inLiveFocus,
    inClipMode,
    meetingLayout.tiles.local.nx,
    meetingLayout.tiles.local.ny,
    meetingLayout.tiles.local.x,
    meetingLayout.tiles.local.y,
    meetingLayout.tiles.local.hiddenEdge,
    meetingLayout.updateTile,
    pipPositionPatch,
    chrome.insets.top,
    chrome.pipSafeBottom,
  ]);

  const handleDefaultLivePipMove = useCallback(
    (pos: { x: number; y: number }) => {
      updatePosition("local", pos);
      // updateTile emits only for trainers — trainees keep local placement.
      meetingLayout.updateTile(
        "local",
        pipPositionPatch(pos, defaultLiveLocalPipSize)
      );
    },
    [
      defaultLiveLocalPipSize,
      meetingLayout,
      pipPositionPatch,
      updatePosition,
    ]
  );

  const handleDefaultLivePipHide = useCallback(
    (edge: PipEdge, lastPos: { x: number; y: number }) => {
      hideTile("local", edge, lastPos);
      meetingLayout.updateTile("local", {
        ...pipPositionPatch(lastPos, defaultLiveLocalPipSize),
        hidden: true,
        hiddenEdge: edge,
      });
    },
    [defaultLiveLocalPipSize, hideTile, meetingLayout, pipPositionPatch]
  );

  const handleDefaultLivePipRestore = useCallback(() => {
    restoreTile("local");
    meetingLayout.updateTile("local", { hidden: false });
  }, [meetingLayout, restoreTile]);

  const clipModeLocalPipFallback = useMemo(() => {
    if (!meetingBounds) return { x: 0, y: 0 };
    return defaultClipModeLocalPipLayout(
      meetingBounds,
      clipPipSafeTop,
      chrome.pipSafeBottom,
      clipLayoutOpts
    ).position;
  }, [meetingBounds, clipPipSafeTop, chrome.pipSafeBottom, clipLayoutOpts]);

  const clipModeRemotePipFallback = useMemo(() => {
    if (!meetingBounds) return { x: 0, y: 0 };
    return defaultClipModeRemotePipLayout(
      meetingBounds,
      clipPipSafeTop,
      chrome.pipSafeBottom,
      clipLayoutOpts
    ).position;
  }, [meetingBounds, clipPipSafeTop, chrome.pipSafeBottom, clipLayoutOpts]);

  const clipModeLocalPipPosition = useMemo(
    () =>
      resolveTilePosition(
        meetingLayout.tiles.local,
        meetingBounds,
        clipModeLocalPipFallback
      ),
    [meetingLayout.tiles.local, meetingBounds, clipModeLocalPipFallback]
  );

  const clipModeRemotePipPosition = useMemo(
    () =>
      resolveTilePosition(
        meetingLayout.tiles.remote,
        meetingBounds,
        clipModeRemotePipFallback
      ),
    [meetingLayout.tiles.remote, meetingBounds, clipModeRemotePipFallback]
  );

  const clipModeLocalPipSize = useMemo(
    () =>
      resolveTileSize(meetingLayout.tiles.local, meetingBounds, clipModeBox),
    [meetingLayout.tiles.local, meetingBounds, clipModeBox]
  );

  const clipModeRemotePipSize = useMemo(
    () =>
      resolveTileSize(meetingLayout.tiles.remote, meetingBounds, clipModeBox),
    [meetingLayout.tiles.remote, meetingBounds, clipModeBox]
  );

  useEffect(() => {
    if (!meetingBounds || !inClipMode || inLiveFocus) return;
    const localTile = meetingLayout.tiles.local;
    const remoteTile = meetingLayout.tiles.remote;
    if (localTile.nx == null || localTile.ny == null) {
      const seeded = defaultClipModeLocalPipLayout(
        meetingBounds,
        clipPipSafeTop,
        chrome.pipSafeBottom,
        clipLayoutOpts
      );
      meetingLayout.updateTile("local", {
        ...pipPositionPatch(seeded.position, seeded.size),
        hidden: localTile.hidden ?? false,
        hiddenEdge: localTile.hiddenEdge ?? seeded.hiddenEdge,
      });
    }
    if (remoteTile.nx == null || remoteTile.ny == null) {
      const seeded = defaultClipModeRemotePipLayout(
        meetingBounds,
        clipPipSafeTop,
        chrome.pipSafeBottom,
        clipLayoutOpts
      );
      meetingLayout.updateTile("remote", {
        ...pipPositionPatch(seeded.position, seeded.size),
        hidden: remoteTile.hidden ?? false,
        hiddenEdge: remoteTile.hiddenEdge ?? seeded.hiddenEdge,
      });
    }
  }, [
    meetingBounds,
    inClipMode,
    inLiveFocus,
    meetingLayout.tiles.local.nx,
    meetingLayout.tiles.local.ny,
    meetingLayout.tiles.remote.nx,
    meetingLayout.tiles.remote.ny,
    meetingLayout.tiles.local.x,
    meetingLayout.tiles.local.y,
    meetingLayout.tiles.remote.x,
    meetingLayout.tiles.remote.y,
    meetingLayout.tiles.local.hidden,
    meetingLayout.tiles.local.hiddenEdge,
    meetingLayout.tiles.remote.hidden,
    meetingLayout.tiles.remote.hiddenEdge,
    meetingLayout.updateTile,
    pipPositionPatch,
    clipPipSafeTop,
    chrome.pipSafeBottom,
    clipLayoutOpts,
  ]);

  // Clip mode: nudge already-placed (synced / seeded early) tiles off the bottom timeline,
  // and off the mid-pane timeline for stacked dual clips.
  useEffect(() => {
    if (
      !meetingBounds ||
      !inClipMode ||
      inLiveFocus
    ) {
      return;
    }
    const tiles: Array<"local" | "remote"> = ["local", "remote"];
    for (const tile of tiles) {
      if (meetingLayout.tiles[tile].hidden) continue; // parked off-screen on purpose
      const size =
        tile === "local" ? clipModeLocalPipSize : clipModeRemotePipSize;
      const pos =
        tile === "local" ? clipModeLocalPipPosition : clipModeRemotePipPosition;
      const clamped = clampPipPosition(
        pos.x,
        pos.y,
        meetingBounds,
        clipPipSafeTop,
        chrome.pipSafeBottom,
        size.w,
        size.h,
        pipAvoidBands
      );
      if (
        Math.abs(clamped.x - pos.x) < 0.5 &&
        Math.abs(clamped.y - pos.y) < 0.5
      ) {
        continue;
      }
      updatePosition(tile, clamped);
      meetingLayout.updateTile(tile, pipPositionPatch(clamped, size));
    }
  }, [
    meetingBounds,
    inClipMode,
    dualStackedSplit,
    inLiveFocus,
    pipAvoidBands,
    clipModeLocalPipPosition.x,
    clipModeLocalPipPosition.y,
    clipModeRemotePipPosition.x,
    clipModeRemotePipPosition.y,
    clipModeLocalPipSize,
    clipModeRemotePipSize,
    clipPipSafeTop,
    chrome.pipSafeBottom,
    meetingLayout,
    pipPositionPatch,
    updatePosition,
  ]);

  const handleClipModePipMove = useCallback(
    (tile: "local" | "remote", pos: { x: number; y: number }) => {
      updatePosition(tile, pos);
      const size = tile === "local" ? clipModeLocalPipSize : clipModeRemotePipSize;
      // updateTile emits only for trainers — trainees keep local placement.
      meetingLayout.updateTile(tile, pipPositionPatch(pos, size));
    },
    [
      clipModeLocalPipSize,
      clipModeRemotePipSize,
      meetingLayout,
      pipPositionPatch,
      updatePosition,
    ]
  );

  const handleClipModePipHide = useCallback(
    (tile: "local" | "remote", edge: PipEdge, lastPos: { x: number; y: number }) => {
      hideTile(tile, edge, lastPos);
      const size = tile === "local" ? clipModeLocalPipSize : clipModeRemotePipSize;
      meetingLayout.updateTile(tile, {
        ...pipPositionPatch(lastPos, size),
        hidden: true,
        hiddenEdge: edge,
      });
    },
    [
      clipModeLocalPipSize,
      clipModeRemotePipSize,
      hideTile,
      meetingLayout,
      pipPositionPatch,
    ]
  );

  const handleClipModePipRestore = useCallback(
    (tile: "local" | "remote") => {
      restoreTile(tile);
      meetingLayout.updateTile(tile, { hidden: false });
    },
    [meetingLayout, restoreTile]
  );

  return {
    pipBounds,
    focusPipSize,
    focusPipPosition,
    inClipMode,
    inLiveFocus,
    defaultLiveLocalPipPosition,
    defaultLiveLocalPipSize,
    handleDefaultLivePipMove,
    handleDefaultLivePipHide,
    handleDefaultLivePipRestore,
    clipModeLocalPipPosition,
    clipModeRemotePipPosition,
    clipModeLocalPipSize,
    clipModeRemotePipSize,
    handleClipModePipMove,
    handleClipModePipHide,
    handleClipModePipRestore,
    pipAvoidBands,
  };
}
