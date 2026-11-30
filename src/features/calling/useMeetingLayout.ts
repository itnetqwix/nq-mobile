/**
 * Cross-platform meeting layout sync: live-stream focus (ON_VIDEO_SELECT swap)
 * and draggable PIP tile positions/sizes (MEETING_TILE_LAYOUT).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";

import type { PipEdge } from "./components/DraggableVideoPip";
import { PIP_HEIGHT, PIP_WIDTH } from "./components/DraggableVideoPip";
import {
  buildFullscreenPayload,
  CLIP_EVENTS,
  shouldApplyRemoteSocketEvent,
  type ClipUserInfo,
} from "./clipEvents";

export type PipTileId = "local" | "remote";

export type TileLayout = {
  x: number;
  y: number;
  w: number;
  h: number;
  hidden: boolean;
  hiddenEdge: PipEdge;
  /** 0–1 coordinates so trainee PIP aligns across screen sizes. */
  nx?: number;
  ny?: number;
  nw?: number;
  nh?: number;
};

export type MeetingLayoutPayload = {
  focusedStreamId: string | null;
  tiles: Record<PipTileId, TileLayout>;
  /** Secondary live stream PIP while one participant is focused on stage. */
  focusPip?: TileLayout;
  /** Trainer toggles clip-mode camera strip visibility for both parties. */
  cameraStripCollapsed?: boolean;
  /** `stack` = larger bottom-aligned tiles; `pip` = compact floating PiPs. */
  liveCameraLayout?: "stack" | "pip";
  userInfo?: ClipUserInfo;
  sessionId?: string;
};

type Args = {
  socket: Socket | null;
  sessionId: string;
  myId: string;
  peerId: string;
  isTrainer: boolean;
};

const DEFAULT_TILE = (edge: PipEdge): TileLayout => ({
  x: 0,
  y: 0,
  w: PIP_WIDTH,
  h: PIP_HEIGHT,
  hidden: false,
  hiddenEdge: edge,
});

export function useMeetingLayout({
  socket,
  sessionId,
  myId,
  peerId,
  isTrainer,
}: Args) {
  const [focusedStreamId, setFocusedStreamId] = useState<string | null>(null);
  const [tiles, setTiles] = useState<Record<PipTileId, TileLayout>>({
    local: DEFAULT_TILE("right"),
    remote: DEFAULT_TILE("left"),
  });
  const [focusPip, setFocusPip] = useState<TileLayout>({
    ...DEFAULT_TILE("right"),
    w: 100,
    h: 140,
  });
  const [cameraStripCollapsed, setCameraStripCollapsed] = useState(false);
  // Compact PiP by default (big stage + small tile). Stack is opt-in via toolbar.
  // Mirrors web liveLayout defaulting to `pip` so phone peers are not left on a 50/50 strip.
  const [liveCameraStacked, setLiveCameraStacked] = useState(false);
  const emitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const userInfo: ClipUserInfo = { from_user: myId, to_user: peerId };

  const applyPayload = useCallback((payload: MeetingLayoutPayload) => {
    if (payload.focusedStreamId !== undefined) {
      setFocusedStreamId(payload.focusedStreamId);
      // Focused cam always means partner-big + PiP — even if liveCameraLayout omitted.
      if (payload.focusedStreamId != null && payload.focusedStreamId !== "") {
        setLiveCameraStacked(false);
      }
    }
    if (payload.tiles?.local) {
      setTiles((prev) => ({ ...prev, local: { ...prev.local, ...payload.tiles!.local } }));
    }
    if (payload.tiles?.remote) {
      setTiles((prev) => ({ ...prev, remote: { ...prev.remote, ...payload.tiles!.remote } }));
    }
    if (payload.focusPip) {
      setFocusPip((prev) => ({ ...prev, ...payload.focusPip }));
    }
    if (typeof payload.cameraStripCollapsed === "boolean") {
      setCameraStripCollapsed(payload.cameraStripCollapsed);
    }
    if (payload.liveCameraLayout === "stack") setLiveCameraStacked(true);
    if (payload.liveCameraLayout === "pip") setLiveCameraStacked(false);
  }, []);

  useEffect(() => {
    if (!socket) return;

    const onLayout = (payload: MeetingLayoutPayload) => {
      if (isTrainer) return;
      if (
        !shouldApplyRemoteSocketEvent(payload, {
          sessionId,
          myUserId: myId,
          isTrainer,
        })
      ) {
        return;
      }
      applyPayload(payload);
    };

    const onSwap = (payload: {
      type?: string;
      id?: string;
      sessionId?: string;
      userInfo?: ClipUserInfo;
    }) => {
      if (
        !shouldApplyRemoteSocketEvent(payload, {
          sessionId,
          myUserId: myId,
          isTrainer,
        })
      ) {
        return;
      }
      if (payload?.type !== "swap") return;
      const id = payload?.id != null ? String(payload.id) : null;
      setFocusedStreamId(id);
      // ON_VIDEO_SELECT alone must still force PiP (layout packet may lag).
      if (id != null) setLiveCameraStacked(false);
    };

    socket.on(CLIP_EVENTS.MEETING_TILE_LAYOUT, onLayout);
    socket.on(CLIP_EVENTS.ON_VIDEO_SELECT, onSwap);

    return () => {
      socket.off(CLIP_EVENTS.MEETING_TILE_LAYOUT, onLayout);
      socket.off(CLIP_EVENTS.ON_VIDEO_SELECT, onSwap);
    };
  }, [applyPayload, isTrainer, myId, sessionId, socket]);

  const emitLayout = useCallback(
    (patch: Partial<MeetingLayoutPayload>) => {
      if (!isTrainer || !socket) return;
      if (emitTimer.current) clearTimeout(emitTimer.current);
      emitTimer.current = setTimeout(() => {
        const payload: MeetingLayoutPayload = {
          focusedStreamId:
            patch.focusedStreamId !== undefined ? patch.focusedStreamId : focusedStreamId,
          tiles: patch.tiles ?? tiles,
          focusPip: patch.focusPip ?? focusPip,
          cameraStripCollapsed:
            patch.cameraStripCollapsed !== undefined
              ? patch.cameraStripCollapsed
              : cameraStripCollapsed,
          liveCameraLayout:
            patch.liveCameraLayout !== undefined
              ? patch.liveCameraLayout
              : liveCameraStacked
                ? "stack"
                : "pip",
          userInfo,
          sessionId,
        };
        socket.emit(CLIP_EVENTS.MEETING_TILE_LAYOUT, payload);
      }, 180);
    },
    [cameraStripCollapsed, focusPip, focusedStreamId, isTrainer, liveCameraStacked, sessionId, socket, tiles, userInfo]
  );

  const updateFocusPip = useCallback(
    (patch: Partial<TileLayout>) => {
      setFocusPip((prev) => {
        const next = { ...prev, ...patch };
        if (isTrainer) {
          emitLayout({ focusPip: next });
        }
        return next;
      });
    },
    [emitLayout, isTrainer]
  );

  const focusStream = useCallback(
    (userId: string | null) => {
      setFocusedStreamId(userId);
      // Focusing a camera always means big stage + PiP — including web/phone peers.
      // Clearing focus keeps the current layout (do not snap back to stacked strip).
      if (userId != null) {
        setLiveCameraStacked(false);
      }
      if (!isTrainer || !socket) return;
      // Promote-to-camera still uses type:"swap". Clearing focus must not —
      // empty ON_VIDEO_SELECT was persisted as selectedClips=[] and LiveKit
      // egress recorded cameras only (shared take for app + web).
      if (userId != null) {
        socket.emit(CLIP_EVENTS.ON_VIDEO_SELECT, {
          type: "swap",
          id: userId,
          userInfo,
          sessionId,
        });
      }
      emitLayout({
        focusedStreamId: userId,
        ...(userId != null ? { liveCameraLayout: "pip" as const } : {}),
      });
      const on = userId != null;
      socket.emit(
        CLIP_EVENTS.TOGGLE_FULL_SCREEN,
        buildFullscreenPayload({ on, userInfo, sessionId })
      );
    },
    [emitLayout, isTrainer, sessionId, socket, userInfo]
  );

  const updateTile = useCallback(
    (tile: PipTileId, patch: Partial<TileLayout>) => {
      setTiles((prev) => {
        const next = { ...prev, [tile]: { ...prev[tile], ...patch } };
        if (isTrainer) {
          emitLayout({ tiles: next });
        }
        return next;
      });
    },
    [emitLayout, isTrainer]
  );

  const stageMode =
    focusedStreamId != null ? ("liveFocus" as const) : ("default" as const);

  const setCameraStripCollapsedSync = useCallback(
    (collapsed: boolean) => {
      setCameraStripCollapsed(collapsed);
      if (isTrainer) {
        emitLayout({ cameraStripCollapsed: collapsed });
      }
    },
    [emitLayout, isTrainer]
  );

  const setLiveCameraStackedSync = useCallback(
    (stacked: boolean) => {
      setLiveCameraStacked(stacked);
      if (isTrainer) {
        emitLayout({ liveCameraLayout: stacked ? "stack" : "pip" });
      }
    },
    [emitLayout, isTrainer]
  );

  /** Re-broadcast layout after trainer socket reconnect so trainee PIP stays aligned. */
  const replayLayoutState = useCallback(() => {
    if (!isTrainer || !socket?.connected) return;
    const payload: MeetingLayoutPayload = {
      focusedStreamId,
      tiles,
      focusPip,
      cameraStripCollapsed,
      liveCameraLayout: liveCameraStacked ? "stack" : "pip",
      userInfo,
      sessionId,
    };
    socket.emit(CLIP_EVENTS.MEETING_TILE_LAYOUT, payload);
    if (focusedStreamId != null) {
      socket.emit(CLIP_EVENTS.ON_VIDEO_SELECT, {
        type: "swap",
        id: focusedStreamId,
        userInfo,
        sessionId,
      });
    }
  }, [cameraStripCollapsed, focusPip, focusedStreamId, isTrainer, sessionId, socket, tiles, userInfo]);

  return {
    focusedStreamId,
    stageMode,
    tiles,
    focusPip,
    cameraStripCollapsed,
    liveCameraStacked,
    setCameraStripCollapsed: setCameraStripCollapsedSync,
    setLiveCameraStacked: setLiveCameraStackedSync,
    focusStream,
    clearFocus: () => focusStream(null),
    updateTile,
    updateFocusPip,
    applyPayload,
    replayLayoutState,
  };
}
