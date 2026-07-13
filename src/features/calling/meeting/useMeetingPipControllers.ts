import { useCallback, useEffect, useMemo, useRef } from "react";

import {
  defaultPipPosition,
  PIP_HEIGHT,
  PIP_WIDTH,
  type PipEdge,
} from "../components/DraggableVideoPip";
import {
  CLIP_MODE_PIP,
  defaultClipModeLocalPipLayout,
  defaultClipModeRemotePipLayout,
  defaultLocalPipLayout,
  resolveTilePosition,
  resolveTileSize,
} from "../meetingTileUtils";

type Bounds = { width: number; height: number } | null;

type MeetingLayoutApi = {
  focusPip: any;
  focusedStreamId: string | null;
  tiles: { local: any; remote: any };
  updateFocusPip: (patch: any) => void;
  updateTile: (tile: "local" | "remote", patch: any) => void;
};

type ChromeApi = {
  insets: { top: number };
  pipSafeBottom: number;
};

type ClipSyncApi = {
  isPlaying: boolean;
  activeClipId: string | null;
  togglePlay: (playing: boolean) => void;
};

export function useMeetingPipControllers({
  isTrainer,
  winW,
  winH,
  meetingBounds,
  meetingLayout,
  chrome,
  hasClipStage,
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

  const focusPipSize = useMemo(() => {
    const fp = meetingLayout.focusPip;
    if (fp.nw != null && meetingBounds) {
      return {
        w: fp.nw * meetingBounds.width,
        h: (fp.nh ?? 0.7) * meetingBounds.height,
      };
    }
    return {
      w: fp.w > 0 ? fp.w : 100,
      h: fp.h > 0 ? fp.h : 140,
    };
  }, [meetingLayout.focusPip, meetingBounds]);

  const focusPipPosition = useMemo(() => {
    const fp = meetingLayout.focusPip;
    if (fp.nx != null && fp.ny != null && meetingBounds) {
      return { x: fp.nx * meetingBounds.width, y: fp.ny * meetingBounds.height };
    }
    if (typeof fp.x === "number" && typeof fp.y === "number") {
      return { x: fp.x, y: fp.y };
    }
    return {
      x: Math.max(0, pipBounds.width - focusPipSize.w - 12),
      y: chrome.insets.top + 88,
    };
  }, [
    meetingLayout.focusPip,
    meetingBounds,
    pipBounds.width,
    focusPipSize.w,
    chrome.insets.top,
  ]);

  const inClipMode = hasClipStage;
  const inLiveFocus = meetingLayout.focusedStreamId != null;
  const wasInLiveFocusRef = useRef(false);
  useEffect(() => {
    if (inLiveFocus && !wasInLiveFocusRef.current && clipSync.isPlaying) {
      clipSync.togglePlay(false);
    }
    wasInLiveFocusRef.current = inLiveFocus;
  }, [inLiveFocus, clipSync]);
  useEffect(() => {
    setClipNaturalSize(null);
  }, [activeClipUri, clipSync.activeClipId, setClipNaturalSize]);

  useEffect(() => {
    if (!isTrainer || !inLiveFocus || !meetingBounds) return;
    if (meetingLayout.focusPip.nx != null) return;
    const pos = {
      x: Math.max(0, meetingBounds.width - focusPipSize.w - 12),
      y: chrome.insets.top + 88,
    };
    meetingLayout.updateFocusPip(pipPositionPatch(pos, focusPipSize));
  }, [
    isTrainer,
    inLiveFocus,
    meetingBounds,
    meetingLayout.focusPip.nx,
    meetingLayout.updateFocusPip,
    pipPositionPatch,
    focusPipSize,
    chrome.insets.top,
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
    if (!isTrainer || !meetingBounds || inLiveFocus || inClipMode) return;
    const tile = meetingLayout.tiles.local;
    if (tile.nx != null && tile.ny != null) return;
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
    isTrainer,
    meetingBounds,
    inLiveFocus,
    inClipMode,
    meetingLayout.tiles.local.nx,
    meetingLayout.tiles.local.ny,
    meetingLayout.tiles.local.hiddenEdge,
    meetingLayout.updateTile,
    pipPositionPatch,
    chrome.insets.top,
    chrome.pipSafeBottom,
  ]);

  const handleDefaultLivePipMove = useCallback(
    (pos: { x: number; y: number }) => {
      if (!isTrainer) return;
      meetingLayout.updateTile(
        "local",
        pipPositionPatch(pos, defaultLiveLocalPipSize)
      );
      updatePosition("local", pos);
    },
    [
      defaultLiveLocalPipSize,
      isTrainer,
      meetingLayout,
      pipPositionPatch,
      updatePosition,
    ]
  );

  const handleDefaultLivePipHide = useCallback(
    (edge: PipEdge, lastPos: { x: number; y: number }) => {
      if (!isTrainer) return;
      meetingLayout.updateTile("local", {
        ...pipPositionPatch(lastPos, defaultLiveLocalPipSize),
        hidden: true,
        hiddenEdge: edge,
      });
      hideTile("local", edge, lastPos);
    },
    [defaultLiveLocalPipSize, hideTile, isTrainer, meetingLayout, pipPositionPatch]
  );

  const handleDefaultLivePipRestore = useCallback(() => {
    if (!isTrainer) return;
    meetingLayout.updateTile("local", { hidden: false });
    restoreTile("local");
  }, [isTrainer, meetingLayout, restoreTile]);

  const clipModeLocalPipFallback = useMemo(() => {
    if (!meetingBounds) return { x: 0, y: 0 };
    return defaultClipModeLocalPipLayout(
      meetingBounds,
      chrome.insets.top,
      chrome.pipSafeBottom
    ).position;
  }, [meetingBounds, chrome.insets.top, chrome.pipSafeBottom]);

  const clipModeRemotePipFallback = useMemo(() => {
    if (!meetingBounds) return { x: 0, y: 0 };
    return defaultClipModeRemotePipLayout(
      meetingBounds,
      chrome.insets.top,
      chrome.pipSafeBottom
    ).position;
  }, [meetingBounds, chrome.insets.top, chrome.pipSafeBottom]);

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
      resolveTileSize(meetingLayout.tiles.local, meetingBounds, CLIP_MODE_PIP),
    [meetingLayout.tiles.local, meetingBounds]
  );

  const clipModeRemotePipSize = useMemo(
    () =>
      resolveTileSize(meetingLayout.tiles.remote, meetingBounds, CLIP_MODE_PIP),
    [meetingLayout.tiles.remote, meetingBounds]
  );

  useEffect(() => {
    if (!isTrainer || !meetingBounds || !inClipMode || inLiveFocus) return;
    const localTile = meetingLayout.tiles.local;
    const remoteTile = meetingLayout.tiles.remote;
    if (localTile.nx == null || localTile.ny == null) {
      const seeded = defaultClipModeLocalPipLayout(
        meetingBounds,
        chrome.insets.top,
        chrome.pipSafeBottom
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
        chrome.insets.top,
        chrome.pipSafeBottom
      );
      meetingLayout.updateTile("remote", {
        ...pipPositionPatch(seeded.position, seeded.size),
        hidden: remoteTile.hidden ?? false,
        hiddenEdge: remoteTile.hiddenEdge ?? seeded.hiddenEdge,
      });
    }
  }, [
    isTrainer,
    meetingBounds,
    inClipMode,
    inLiveFocus,
    meetingLayout.tiles.local.nx,
    meetingLayout.tiles.local.ny,
    meetingLayout.tiles.remote.nx,
    meetingLayout.tiles.remote.ny,
    meetingLayout.tiles.local.hidden,
    meetingLayout.tiles.local.hiddenEdge,
    meetingLayout.tiles.remote.hidden,
    meetingLayout.tiles.remote.hiddenEdge,
    meetingLayout.updateTile,
    pipPositionPatch,
    chrome.insets.top,
    chrome.pipSafeBottom,
  ]);

  const handleClipModePipMove = useCallback(
    (tile: "local" | "remote", pos: { x: number; y: number }) => {
      if (!isTrainer) return;
      const size = tile === "local" ? clipModeLocalPipSize : clipModeRemotePipSize;
      meetingLayout.updateTile(tile, pipPositionPatch(pos, size));
      updatePosition(tile, pos);
    },
    [
      clipModeLocalPipSize,
      clipModeRemotePipSize,
      isTrainer,
      meetingLayout,
      pipPositionPatch,
      updatePosition,
    ]
  );

  const handleClipModePipHide = useCallback(
    (tile: "local" | "remote", edge: PipEdge, lastPos: { x: number; y: number }) => {
      if (!isTrainer) return;
      const size = tile === "local" ? clipModeLocalPipSize : clipModeRemotePipSize;
      meetingLayout.updateTile(tile, {
        ...pipPositionPatch(lastPos, size),
        hidden: true,
        hiddenEdge: edge,
      });
      hideTile(tile, edge, lastPos);
    },
    [
      clipModeLocalPipSize,
      clipModeRemotePipSize,
      hideTile,
      isTrainer,
      meetingLayout,
      pipPositionPatch,
    ]
  );

  const handleClipModePipRestore = useCallback(
    (tile: "local" | "remote") => {
      if (!isTrainer) return;
      meetingLayout.updateTile(tile, { hidden: false });
      restoreTile(tile);
    },
    [isTrainer, meetingLayout, restoreTile]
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
  };
}
