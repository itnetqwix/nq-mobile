/**
 * Trainer → trainee annotation sync (socket parity with nq-frontend).
 * Trainer emits DRAW / EMIT_CLEAR_CANVAS; backend relays to EMIT_DRAWING_CORDS / ON_CLEAR_CANVAS.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";

import type { ClipUserInfo } from "./clipEvents";
import { meetingTheme } from "./meetingTheme";

const DEFAULT_STROKE_COLOR = meetingTheme.annotationStrokePalette[0];

export const DRAWING_EVENTS = {
  DRAW: "DRAW",
  EMIT_DRAWING_CORDS: "EMIT_DRAWING_CORDS",
  EMIT_CLEAR_CANVAS: "EMIT_CLEAR_CANVAS",
  ON_CLEAR_CANVAS: "ON_CLEAR_CANVAS",
  TOGGLE_DRAWING_MODE: "TOGGLE_DRAWING_MODE",
} as const;

const MAX_REPLAY_STROKES = 400;

export type StrokePoint = { x: number; y: number };

export type AnnotationShapeKind =
  | "stroke"
  | "text"
  | "rect"
  | "circle"
  | "line"
  | "arrow";

export type AnnotationCoordSpace = "contentUv" | "canvasPx" | "normalizedCanvas";

export type RemoteStroke = {
  points: StrokePoint[];
  color: string;
  width: number;
  kind?: AnnotationShapeKind;
  text?: string;
  /** Normalized shape corners for rect/circle/line (sender space). */
  shapeBounds?: { x0: number; y0: number; x1: number; y1: number };
  /** Sender canvas size — legacy canvasPx scaling. */
  sourceCanvasSize?: { width: number; height: number };
  coordSpace?: AnnotationCoordSpace;
  /** Video / clip intrinsic size for contentUv strokes. */
  contentAspect?: { width: number; height: number };
  contentFit?: "contain" | "cover";
  /** Dual-clip pane (0 = top, 1 = bottom) or live vs clip stage. */
  paneIndex?: 0 | 1;
  stage?: "clip" | "live";
  targetUserId?: string | null;
};

type Args = {
  socket: Socket | null;
  userInfo: ClipUserInfo;
  sessionId?: string;
  isTrainer?: boolean;
  canvasIndex?: number;
  /** Min ms between DRAW emits when network is degraded. */
  drawingEmitMinMs?: number;
};

/** Spaces whose u/v are normalized against the media frame (need contentAspect). */
function isVideoUvSpace(raw: unknown): boolean {
  const s = String(raw ?? "");
  return s === "videoUv" || s === "contentUv";
}

/** Any normalized space — as opposed to absolute sender pixels. */
function isNormalizedUvSpace(raw: unknown): boolean {
  const s = String(raw ?? "");
  return isVideoUvSpace(raw) || s === "layerUv" || s === "normalizedCanvas";
}

function parseIncomingStrokePayload(
  payload: Record<string, unknown>,
  canvasSize?: { width: number; height: number }
): RemoteStroke | null | "clear" {
  const raw = payload?.strikes;
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
  }

  if (!parsed) return null;

  if (typeof parsed === "object" && parsed !== null && (parsed as { clear?: boolean }).clear) {
    return "clear";
  }

  if (typeof parsed === "object" && parsed !== null && (parsed as { stroke?: RemoteStroke }).stroke) {
    const stroke = (parsed as { stroke: RemoteStroke }).stroke;
    if (canvasSize?.width && canvasSize?.height) {
      return { ...stroke, sourceCanvasSize: canvasSize };
    }
    return stroke;
  }

  if (Array.isArray(parsed) && parsed.length > 0) {
    const first = parsed[0] as Record<string, unknown>;
    if (typeof first.x === "number" && typeof first.y === "number") {
      return {
        points: parsed as StrokePoint[],
        color: DEFAULT_STROKE_COLOR,
        width: 4,
        kind: "stroke",
        sourceCanvasSize: canvasSize,
      };
    }
  }

  if (typeof parsed === "object" && parsed !== null) {
    const obj = parsed as Record<string, unknown>;
    // Web (and mobile) emit text as its own kind — without this the label is dropped.
    if (
      (obj.kind === "text" || obj.shapeKind === "text") &&
      Array.isArray(obj.points) &&
      obj.points.length > 0
    ) {
      const p = obj.points[0] as { u?: number; v?: number; x?: number; y?: number };
      const isVideoUv = isVideoUvSpace(obj.coordSpace);
      return {
        points: [{ x: Number(p.u ?? p.x ?? 0), y: Number(p.v ?? p.y ?? 0) }],
        color: String(obj.color ?? DEFAULT_STROKE_COLOR),
        width: Number(obj.width ?? 4),
        kind: "text",
        text: String(obj.text ?? ""),
        coordSpace: isVideoUv ? "contentUv" : "normalizedCanvas",
        targetUserId: obj.targetUserId != null ? String(obj.targetUserId) : null,
        sourceCanvasSize: canvasSize,
        paneIndex: obj.paneIndex === 1 ? 1 : obj.paneIndex === 0 ? 0 : undefined,
        stage: obj.stage === "live" || obj.stage === "clip" ? obj.stage : undefined,
        ...readStrokeAspectMeta(obj),
      };
    }
    if (obj.kind === "freehand" && Array.isArray(obj.points)) {
      const coordSpace = String(obj.coordSpace ?? "");
      const isVideoUv = isVideoUvSpace(coordSpace);
      const pts = obj.points as Array<{ u?: number; v?: number; x?: number; y?: number }>;
      if (isVideoUv && pts[0] && typeof pts[0].u === "number") {
        return {
          points: pts.map((p) => ({ x: Number(p.u ?? 0), y: Number(p.v ?? 0) })),
          color: String(obj.color ?? DEFAULT_STROKE_COLOR),
          width: Number(obj.width ?? 4),
          kind: "stroke",
          coordSpace: "contentUv",
          targetUserId: obj.targetUserId != null ? String(obj.targetUserId) : null,
          sourceCanvasSize: canvasSize,
          paneIndex: obj.paneIndex === 1 ? 1 : obj.paneIndex === 0 ? 0 : undefined,
          stage: obj.stage === "live" || obj.stage === "clip" ? obj.stage : undefined,
          ...readStrokeAspectMeta(obj),
        };
      }
      const cw = canvasSize?.width ?? 1;
      const ch = canvasSize?.height ?? 1;
      if (isNormalizedUvSpace(coordSpace)) {
        return {
          points: pts.map((p) => ({
            x: Number(p.u ?? p.x ?? 0),
            y: Number(p.v ?? p.y ?? 0),
          })),
          color: String(obj.color ?? DEFAULT_STROKE_COLOR),
          width: Number(obj.width ?? 4),
          kind: "stroke",
          sourceCanvasSize: canvasSize,
          coordSpace: "normalizedCanvas",
          paneIndex: obj.paneIndex === 1 ? 1 : obj.paneIndex === 0 ? 0 : undefined,
          stage: obj.stage === "live" || obj.stage === "clip" ? (obj.stage as "live" | "clip") : undefined,
        };
      }
      const mapped = pts.map((p) => {
        if (typeof p.u === "number" && typeof p.v === "number") {
          return { x: p.u * cw, y: p.v * ch };
        }
        return { x: Number(p.x ?? 0), y: Number(p.y ?? 0) };
      });
      return {
        points: mapped,
        color: String(obj.color ?? DEFAULT_STROKE_COLOR),
        width: Number(obj.width ?? 4),
        kind: "stroke",
        sourceCanvasSize: canvasSize,
        coordSpace: "canvasPx",
        paneIndex: obj.paneIndex === 1 ? 1 : obj.paneIndex === 0 ? 0 : undefined,
        stage: obj.stage === "live" || obj.stage === "clip" ? (obj.stage as "live" | "clip") : undefined,
      };
    }
    if (obj.kind === "shape" && obj.start && obj.end) {
      const coordSpace = String(obj.coordSpace ?? "");
      const start = obj.start as { u?: number; v?: number; x?: number; y?: number };
      const end = obj.end as { u?: number; v?: number; x?: number; y?: number };
      if (isNormalizedUvSpace(coordSpace) && typeof start.u === "number") {
        const shapeName = String(obj.shape ?? "rect").toLowerCase();
        const kind: AnnotationShapeKind =
          shapeName === "circle" || shapeName === "oval"
            ? "circle"
            : shapeName === "line"
              ? "line"
              : shapeName === "arrow"
                ? "arrow"
                : "rect";
        const theme = obj.theme as { strokeStyle?: string; lineWidth?: number } | undefined;
        return {
          points: [],
          color: theme?.strokeStyle ?? DEFAULT_STROKE_COLOR,
          width: typeof theme?.lineWidth === "number" ? theme.lineWidth : 4,
          kind,
          shapeBounds: {
            x0: Number(start.u ?? 0),
            y0: Number(start.v ?? 0),
            x1: Number(end.u ?? 0),
            y1: Number(end.v ?? 0),
          },
          coordSpace: isVideoUvSpace(coordSpace) ? "contentUv" : "normalizedCanvas",
          targetUserId: obj.targetUserId != null ? String(obj.targetUserId) : null,
          sourceCanvasSize: canvasSize,
          paneIndex: obj.paneIndex === 1 ? 1 : obj.paneIndex === 0 ? 0 : undefined,
          stage: obj.stage === "live" || obj.stage === "clip" ? obj.stage : undefined,
          ...readStrokeAspectMeta(obj),
        };
      }
      const shapeName = String(obj.shape ?? "rect").toLowerCase();
      const kind: AnnotationShapeKind =
        shapeName === "circle" || shapeName === "oval"
          ? "circle"
          : shapeName === "line"
            ? "line"
            : shapeName === "arrow"
              ? "arrow"
              : "rect";
      const theme = obj.theme as { strokeStyle?: string; lineWidth?: number } | undefined;
      return {
        points: [],
        color: theme?.strokeStyle ?? DEFAULT_STROKE_COLOR,
        width: typeof theme?.lineWidth === "number" ? theme.lineWidth : 4,
        kind,
        shapeBounds: {
          x0: Number(start.x ?? 0),
          y0: Number(start.y ?? 0),
          x1: Number(end.x ?? 0),
          y1: Number(end.y ?? 0),
        },
        sourceCanvasSize: canvasSize,
        coordSpace: "canvasPx",
        paneIndex: obj.paneIndex === 1 ? 1 : obj.paneIndex === 0 ? 0 : undefined,
        stage: obj.stage === "live" || obj.stage === "clip" ? (obj.stage as "live" | "clip") : undefined,
      };
    }
  }

  return null;
}

function readStrokeAspectMeta(
  obj: Record<string, unknown>
): Pick<RemoteStroke, "contentAspect" | "contentFit"> {
  const raw = obj.contentAspect as { width?: number; height?: number } | undefined;
  if (raw && Number(raw.width) > 0 && Number(raw.height) > 0) {
    return {
      contentAspect: { width: Number(raw.width), height: Number(raw.height) },
      contentFit: obj.contentFit === "cover" ? "cover" : "contain",
    };
  }
  return {};
}

/**
 * Wire name for a normalized stroke space, or null for legacy absolute pixels.
 * `videoUv` carries a contentAspect so the receiver can undo its own crop;
 * `layerUv` is a plain fraction of the sender's layer box.
 */
function wireUvSpace(stroke: RemoteStroke): "videoUv" | "layerUv" | null {
  if (stroke.coordSpace === "contentUv") return "videoUv";
  if (stroke.coordSpace === "normalizedCanvas") return "layerUv";
  return null;
}

function serializeStrokeForSocket(stroke: RemoteStroke): string {
  const uvSpace = wireUvSpace(stroke);
  const meta = {
    coordSpace: uvSpace,
    targetUserId: stroke.targetUserId ?? undefined,
    contentAspect: stroke.contentAspect,
    contentFit: stroke.contentFit,
    paneIndex: stroke.paneIndex,
    stage: stroke.stage,
  };

  // Text: `kind: "text"` is the only form nq-frontend parses.
  if (uvSpace && stroke.kind === "text" && stroke.points[0]) {
    const p = stroke.points[0];
    return JSON.stringify({
      ...meta,
      kind: "text",
      text: stroke.text ?? "",
      points: [{ u: p.x, v: p.y }],
      color: stroke.color,
      width: stroke.width,
      shapeKind: "text",
    });
  }

  if (
    stroke.shapeBounds &&
    stroke.kind &&
    stroke.kind !== "stroke" &&
    stroke.kind !== "text"
  ) {
    const b = stroke.shapeBounds;
    const webShape =
      stroke.kind === "circle"
        ? "circle"
        : stroke.kind === "line"
          ? "line"
          : stroke.kind === "arrow"
            ? "arrow"
            : "rect";
    const theme = { strokeStyle: stroke.color, lineWidth: stroke.width };
    if (uvSpace) {
      return JSON.stringify({
        ...meta,
        kind: "shape",
        shape: webShape,
        start: { u: b.x0, v: b.y0 },
        end: { u: b.x1, v: b.y1 },
        theme,
      });
    }
    return JSON.stringify({
      kind: "shape",
      coordSpace: "canvasPx",
      paneIndex: stroke.paneIndex,
      stage: stroke.stage,
      shape: webShape,
      start: { x: b.x0, y: b.y0 },
      end: { x: b.x1, y: b.y1 },
      theme,
    });
  }

  if (uvSpace && stroke.points.length > 0) {
    return JSON.stringify({
      ...meta,
      kind: "freehand",
      points: stroke.points.map((p) => ({ u: p.x, v: p.y })),
      color: stroke.color,
      width: stroke.width,
    });
  }

  return JSON.stringify({
    stroke: {
      ...stroke,
      paneIndex: stroke.paneIndex,
      stage: stroke.stage,
    }
  });
}

export function useDrawingSync({
  socket,
  userInfo,
  sessionId,
  isTrainer = false,
  canvasIndex = 1,
  drawingEmitMinMs = 0,
}: Args) {
  const [remoteStrokes, setRemoteStrokes] = useState<RemoteStroke[]>([]);
  /** Trainer-only mirror of strokeBufferRef for overlay rendering after undo/clear/reconnect. */
  const [trainerBufferStrokes, setTrainerBufferStrokes] = useState<RemoteStroke[]>([]);
  const [drawingEnabled, setDrawingEnabled] = useState(false);
  const strokeBufferRef = useRef<RemoteStroke[]>([]);
  const lastEmitAtRef = useRef(0);
  const pendingStrokeRef = useRef<{
    stroke: RemoteStroke;
    canvasSize: { width: number; height: number };
  } | null>(null);
  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCanvasSizeRef = useRef({ width: 1, height: 1 });
  const drawingEmitMinMsRef = useRef(drawingEmitMinMs);
  drawingEmitMinMsRef.current = drawingEmitMinMs;

  const [committedStrokeCount, setCommittedStrokeCount] = useState(0);

  const syncStrokeCount = useCallback(() => {
    setCommittedStrokeCount(strokeBufferRef.current.length);
  }, []);

  const pushStrokeToBuffer = useCallback((stroke: RemoteStroke, canvasSize?: { width: number; height: number }) => {
    const withSize: RemoteStroke = {
      ...stroke,
      sourceCanvasSize: stroke.sourceCanvasSize ?? canvasSize,
    };
    const buf = strokeBufferRef.current;
    buf.push(withSize);
    if (buf.length > MAX_REPLAY_STROKES) {
      strokeBufferRef.current = buf.slice(-MAX_REPLAY_STROKES);
    }
    if (isTrainer) {
      setTrainerBufferStrokes([...strokeBufferRef.current]);
    }
    setCommittedStrokeCount(strokeBufferRef.current.length);
  }, [isTrainer]);

  const rebroadcastStrokeBuffer = useCallback(() => {
    if (!isTrainer || !socket) return;
    try {
      socket.emit(DRAWING_EVENTS.EMIT_CLEAR_CANVAS, {
        userInfo,
        sessionId,
        canvasIndex,
      });
      const canvasSize = lastCanvasSizeRef.current;
      for (const stroke of strokeBufferRef.current) {
        socket.emit(DRAWING_EVENTS.DRAW, {
          strikes: serializeStrokeForSocket(stroke),
          canvasSize,
          userInfo,
          sessionId,
          canvasIndex,
        });
      }
    } catch {
      /* emit must not crash annotation UI */
    }
  }, [canvasIndex, isTrainer, sessionId, socket, userInfo]);

  const applyRemoteStroke = useCallback(
    (stroke: RemoteStroke) => {
      setRemoteStrokes((s) => {
        const next = [...s, stroke];
        // Match trainer buffer — unbounded receive state jetsams long draw sessions.
        return next.length > MAX_REPLAY_STROKES
          ? next.slice(-MAX_REPLAY_STROKES)
          : next;
      });
    },
    []
  );

  useEffect(() => {
    if (!socket) return;

    const matchesSession = (payload: { sessionId?: string }) => {
      if (!sessionId) return true;
      const sid = payload?.sessionId;
      return !sid || String(sid) === String(sessionId);
    };

    const onCoords = (payload: Record<string, unknown>) => {
      if (!matchesSession(payload as { sessionId?: string })) return;
      const from = (payload?.userInfo as ClipUserInfo | undefined)?.from_user;
      if (from && String(from) === String(userInfo.from_user)) return;

      const canvasSize = payload?.canvasSize as { width: number; height: number } | undefined;
      const parsed = parseIncomingStrokePayload(payload, canvasSize);
      if (parsed === "clear") {
        setRemoteStrokes([]);
        return;
      }
      if (parsed && typeof parsed === "object") {
        const target = parsed.targetUserId;
        if (target && String(target) !== String(userInfo.from_user)) {
          return;
        }
        applyRemoteStroke(parsed);
      }
    };

    const onClear = (payload?: { sessionId?: string }) => {
      if (payload && !matchesSession(payload)) return;
      setRemoteStrokes([]);
    };

    const onToggle = (payload: Record<string, unknown>) => {
      if (!matchesSession(payload as { sessionId?: string })) return;
      if (isTrainer) return;
      const enabled =
        payload?.drawingMode ?? payload?.enabled ?? payload?.drawingEnabled;
      setDrawingEnabled(!!enabled);
    };

    socket.on(DRAWING_EVENTS.EMIT_DRAWING_CORDS, onCoords);
    socket.on(DRAWING_EVENTS.ON_CLEAR_CANVAS, onClear);
    socket.on(DRAWING_EVENTS.TOGGLE_DRAWING_MODE, onToggle);

    return () => {
      socket.off(DRAWING_EVENTS.EMIT_DRAWING_CORDS, onCoords);
      socket.off(DRAWING_EVENTS.ON_CLEAR_CANVAS, onClear);
      socket.off(DRAWING_EVENTS.TOGGLE_DRAWING_MODE, onToggle);
    };
  }, [socket, userInfo.from_user, isTrainer, sessionId, applyRemoteStroke]);

  const flushPendingStroke = useCallback(() => {
    const pending = pendingStrokeRef.current;
    pendingStrokeRef.current = null;
    if (pendingTimerRef.current) {
      clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }
    if (!pending || !isTrainer) return;
    lastCanvasSizeRef.current = pending.canvasSize;
    lastEmitAtRef.current = Date.now();
    if (socket && socket.connected) {
      try {
        socket.emit(DRAWING_EVENTS.DRAW, {
          strikes: serializeStrokeForSocket(pending.stroke),
          canvasSize: pending.canvasSize,
          userInfo,
          sessionId,
          canvasIndex,
        });
      } catch {
        /* emit must not crash annotation UI */
      }
    }
  }, [canvasIndex, isTrainer, sessionId, socket, userInfo]);

  const emitStroke = useCallback(
    (stroke: RemoteStroke, canvasSize: { width: number; height: number }) => {
      if (!isTrainer) return;
      // Buffer locally first so the trainer sees annotations immediately.
      lastCanvasSizeRef.current = canvasSize;
      pushStrokeToBuffer(stroke, canvasSize);

      const minMs = drawingEmitMinMsRef.current;
      const now = Date.now();
      if (minMs <= 0 || now - lastEmitAtRef.current >= minMs) {
        lastEmitAtRef.current = now;
        if (socket && socket.connected) {
          try {
            socket.emit(DRAWING_EVENTS.DRAW, {
              strikes: serializeStrokeForSocket(stroke),
              canvasSize,
              userInfo,
              sessionId,
              canvasIndex,
            });
          } catch {
            /* emit must not crash annotation UI */
          }
        }
        return;
      }
      pendingStrokeRef.current = { stroke, canvasSize };
      if (!pendingTimerRef.current) {
        const wait = Math.max(16, minMs - (now - lastEmitAtRef.current));
        pendingTimerRef.current = setTimeout(() => {
          pendingTimerRef.current = null;
          flushPendingStroke();
        }, wait);
      }
    },
    [
      canvasIndex,
      flushPendingStroke,
      isTrainer,
      pushStrokeToBuffer,
      sessionId,
      socket,
      userInfo,
    ]
  );

  useEffect(
    () => () => {
      if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
    },
    []
  );

  const clearPendingStrokeEmit = useCallback(() => {
    pendingStrokeRef.current = null;
    if (pendingTimerRef.current) {
      clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }
  }, []);

  const clearCanvas = useCallback(() => {
    clearPendingStrokeEmit();
    setRemoteStrokes([]);
    strokeBufferRef.current = [];
    setTrainerBufferStrokes([]);
    syncStrokeCount();
    if (!isTrainer || !socket) return;
    socket.emit(DRAWING_EVENTS.EMIT_CLEAR_CANVAS, {
      userInfo,
      sessionId,
      canvasIndex,
    });
  }, [
    canvasIndex,
    clearPendingStrokeEmit,
    isTrainer,
    sessionId,
    socket,
    syncStrokeCount,
    userInfo,
  ]);

  /** Web parity: pop last stroke, clear peer canvas, replay remaining strokes. */
  const undoLastStroke = useCallback(() => {
    if (!isTrainer || strokeBufferRef.current.length === 0) return false;
    clearPendingStrokeEmit();
    strokeBufferRef.current.pop();
    setTrainerBufferStrokes([...strokeBufferRef.current]);
    syncStrokeCount();
    setRemoteStrokes([]);
    rebroadcastStrokeBuffer();
    return true;
  }, [clearPendingStrokeEmit, isTrainer, rebroadcastStrokeBuffer, syncStrokeCount]);

  const setTrainerDrawingEnabled = useCallback(
    (enabled: boolean) => {
      setDrawingEnabled(enabled);
      if (!isTrainer || !socket) return;
      socket.emit(DRAWING_EVENTS.TOGGLE_DRAWING_MODE, {
        enabled,
        drawingMode: enabled,
        userInfo,
        sessionId,
        canvasIndex,
      });
    },
    [canvasIndex, isTrainer, sessionId, socket, userInfo]
  );

  const replaySocketState = useCallback(() => {
    if (!isTrainer || !socket?.connected) return;
    socket.emit(DRAWING_EVENTS.TOGGLE_DRAWING_MODE, {
      enabled: drawingEnabled,
      drawingMode: drawingEnabled,
      userInfo,
      sessionId,
      canvasIndex,
    });
    rebroadcastStrokeBuffer();
  }, [
    canvasIndex,
    drawingEnabled,
    isTrainer,
    rebroadcastStrokeBuffer,
    sessionId,
    socket,
    userInfo,
  ]);

  const getCaptureStrokes = useCallback((): RemoteStroke[] => {
    if (isTrainer) return [...strokeBufferRef.current];
    return [...remoteStrokes];
  }, [isTrainer, remoteStrokes]);

  const getLastCanvasSize = useCallback(
    () => ({ ...lastCanvasSizeRef.current }),
    []
  );

  return {
    remoteStrokes,
    drawingEnabled,
    canUndo: committedStrokeCount > 0,
    setTrainerDrawingEnabled,
    emitStroke,
    clearCanvas,
    undoLastStroke,
    getCaptureStrokes,
    getLastCanvasSize,
    trainerBufferStrokes,
    resetRemote: () => {
      setRemoteStrokes([]);
      strokeBufferRef.current = [];
      setTrainerBufferStrokes([]);
      syncStrokeCount();
    },
    replaySocketState,
  };
}
