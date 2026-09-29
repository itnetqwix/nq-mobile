/**
 * Socket sync for media-anchored annotations (DRAW ↔ EMIT_DRAWING_CORDS).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";

import type { ClipUserInfo } from "../clipEvents";
import { parseAnnotationPayload, serializeAnnotationStroke } from "./serialize";
import { ANNOTATION_EVENTS, type AnnotationStroke, type CanvasSize } from "./types";

const MAX_REPLAY_STROKES = 400;

type Args = {
  socket: Socket | null;
  userInfo: ClipUserInfo;
  sessionId?: string;
  isTrainer?: boolean;
  canvasIndex?: number;
  drawingEmitMinMs?: number;
};

export function useAnnotationSync({
  socket,
  userInfo,
  sessionId,
  isTrainer = false,
  canvasIndex = 1,
  drawingEmitMinMs = 0,
}: Args) {
  const [remoteStrokes, setRemoteStrokes] = useState<AnnotationStroke[]>([]);
  const [trainerBufferStrokes, setTrainerBufferStrokes] = useState<AnnotationStroke[]>([]);
  const [drawingEnabled, setDrawingEnabled] = useState(false);
  const strokeBufferRef = useRef<AnnotationStroke[]>([]);
  const lastEmitAtRef = useRef(0);
  const pendingStrokeRef = useRef<{ stroke: AnnotationStroke; canvasSize: CanvasSize } | null>(
    null
  );
  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCanvasSizeRef = useRef<CanvasSize>({ width: 1, height: 1 });
  const drawingEmitMinMsRef = useRef(drawingEmitMinMs);
  drawingEmitMinMsRef.current = drawingEmitMinMs;

  const pushStrokeToBuffer = useCallback(
    (stroke: AnnotationStroke, canvasSize?: CanvasSize) => {
      const withSize: AnnotationStroke = {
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
    },
    [isTrainer]
  );

  const rebroadcastStrokeBuffer = useCallback(() => {
    if (!isTrainer || !socket) return;
    try {
      socket.emit(ANNOTATION_EVENTS.EMIT_CLEAR_CANVAS, {
        userInfo,
        sessionId,
        canvasIndex,
      });
      const canvasSize = lastCanvasSizeRef.current;
      for (const stroke of strokeBufferRef.current) {
        socket.emit(ANNOTATION_EVENTS.DRAW, {
          strikes: serializeAnnotationStroke(stroke),
          canvasSize,
          userInfo,
          sessionId,
          canvasIndex,
        });
      }
    } catch {
      /* ignore */
    }
  }, [canvasIndex, isTrainer, sessionId, socket, userInfo]);

  useEffect(() => {
    if (!socket) return;

    const matchesSession = (payload: { sessionId?: string }) => {
      if (!sessionId) return true;
      const sid = payload?.sessionId;
      return !sid || String(sid) === String(sessionId);
    };

    // Undo rebroadcasts clear + every stroke; one render per frame instead of per stroke.
    let queued: AnnotationStroke[] = [];
    let clearQueued = false;
    let frame: ReturnType<typeof requestAnimationFrame> | null = null;
    const flush = () => {
      frame = null;
      const add = queued;
      const reset = clearQueued;
      queued = [];
      clearQueued = false;
      setRemoteStrokes((prev) => {
        const next = reset ? add : add.length ? prev.concat(add) : prev;
        return next.length > MAX_REPLAY_STROKES ? next.slice(-MAX_REPLAY_STROKES) : next;
      });
    };
    const scheduleFlush = () => {
      if (frame == null) frame = requestAnimationFrame(flush);
    };
    const queueClear = () => {
      queued = [];
      clearQueued = true;
      scheduleFlush();
    };

    const onCoords = (payload: Record<string, unknown>) => {
      if (!matchesSession(payload as { sessionId?: string })) return;
      const from = (payload?.userInfo as ClipUserInfo | undefined)?.from_user;
      if (from && String(from) === String(userInfo.from_user)) return;

      const canvasSize = payload?.canvasSize as CanvasSize | undefined;
      const parsed = parseAnnotationPayload(payload, canvasSize);
      if (parsed === "clear") {
        queueClear();
        return;
      }
      if (parsed && typeof parsed === "object") {
        // targetUserId names the stream drawn on, not the recipient — both call
        // participants' streams are on screen, so only a third party's is dropped.
        const target = parsed.targetUserId;
        if (
          target &&
          String(target) !== String(userInfo.from_user) &&
          String(target) !== String(userInfo.to_user)
        ) {
          return;
        }
        queued.push(parsed);
        scheduleFlush();
      }
    };

    const onClear = (payload?: { sessionId?: string }) => {
      if (payload && !matchesSession(payload)) return;
      queueClear();
    };

    const onToggle = (payload: Record<string, unknown>) => {
      if (!matchesSession(payload as { sessionId?: string })) return;
      if (isTrainer) return;
      const enabled = payload?.drawingMode ?? payload?.enabled ?? payload?.drawingEnabled;
      setDrawingEnabled(!!enabled);
    };

    socket.on(ANNOTATION_EVENTS.EMIT_DRAWING_CORDS, onCoords);
    socket.on(ANNOTATION_EVENTS.ON_CLEAR_CANVAS, onClear);
    socket.on(ANNOTATION_EVENTS.TOGGLE_DRAWING_MODE, onToggle);

    return () => {
      if (frame != null) cancelAnimationFrame(frame);
      socket.off(ANNOTATION_EVENTS.EMIT_DRAWING_CORDS, onCoords);
      socket.off(ANNOTATION_EVENTS.ON_CLEAR_CANVAS, onClear);
      socket.off(ANNOTATION_EVENTS.TOGGLE_DRAWING_MODE, onToggle);
    };
  }, [socket, userInfo.from_user, userInfo.to_user, isTrainer, sessionId]);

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
    if (socket?.connected) {
      try {
        socket.emit(ANNOTATION_EVENTS.DRAW, {
          strikes: serializeAnnotationStroke(pending.stroke),
          canvasSize: pending.canvasSize,
          userInfo,
          sessionId,
          canvasIndex,
        });
      } catch {
        /* ignore */
      }
    }
  }, [canvasIndex, isTrainer, sessionId, socket, userInfo]);

  const emitStroke = useCallback(
    (stroke: AnnotationStroke, canvasSize: CanvasSize) => {
      if (!isTrainer) return;
      // Always buffer locally first so trainer sees text/shapes immediately
      // (and screenshots capture them). Only throttle the socket fan-out.
      lastCanvasSizeRef.current = canvasSize;
      pushStrokeToBuffer(stroke, canvasSize);

      const minMs = drawingEmitMinMsRef.current;
      const now = Date.now();
      if (minMs <= 0 || now - lastEmitAtRef.current >= minMs) {
        lastEmitAtRef.current = now;
        if (socket?.connected) {
          try {
            socket.emit(ANNOTATION_EVENTS.DRAW, {
              strikes: serializeAnnotationStroke(stroke),
              canvasSize,
              userInfo,
              sessionId,
              canvasIndex,
            });
          } catch {
            /* ignore */
          }
        }
        return;
      }
      pendingStrokeRef.current = { stroke, canvasSize };
      if (!pendingTimerRef.current) {
        pendingTimerRef.current = setTimeout(
          flushPendingStroke,
          Math.max(0, minMs - (now - lastEmitAtRef.current))
        );
      }
    },
    [canvasIndex, flushPendingStroke, isTrainer, pushStrokeToBuffer, sessionId, socket, userInfo]
  );

  const clearCanvas = useCallback(() => {
    strokeBufferRef.current = [];
    setTrainerBufferStrokes([]);
    setRemoteStrokes([]);
    if (isTrainer && socket?.connected) {
      try {
        socket.emit(ANNOTATION_EVENTS.EMIT_CLEAR_CANVAS, {
          userInfo,
          sessionId,
          canvasIndex,
        });
      } catch {
        /* ignore */
      }
    }
  }, [canvasIndex, isTrainer, sessionId, socket, userInfo]);

  const undoLastStroke = useCallback(() => {
    if (!isTrainer) return;
    const buf = strokeBufferRef.current;
    if (buf.length === 0) return;
    strokeBufferRef.current = buf.slice(0, -1);
    setTrainerBufferStrokes([...strokeBufferRef.current]);
    rebroadcastStrokeBuffer();
  }, [isTrainer, rebroadcastStrokeBuffer]);

  const setTrainerDrawingEnabled = useCallback(
    (enabled: boolean) => {
      if (!isTrainer) return;
      setDrawingEnabled(enabled);
      if (socket?.connected) {
        try {
          socket.emit(ANNOTATION_EVENTS.TOGGLE_DRAWING_MODE, {
            userInfo,
            sessionId,
            drawingMode: enabled,
            enabled,
          });
        } catch {
          /* ignore */
        }
      }
    },
    [isTrainer, sessionId, socket, userInfo]
  );

  const replaySocketState = useCallback(() => {
    if (!isTrainer) return;
    setTrainerDrawingEnabled(drawingEnabled);
    rebroadcastStrokeBuffer();
  }, [drawingEnabled, isTrainer, rebroadcastStrokeBuffer, setTrainerDrawingEnabled]);

  const applyMediaStrokes = useCallback(
    (rawStrokes: Array<Record<string, unknown>> | undefined, drawingOn?: boolean) => {
      const next: AnnotationStroke[] = [];
      for (const raw of rawStrokes ?? []) {
        const parsed = parseAnnotationPayload(raw, lastCanvasSizeRef.current);
        if (parsed && typeof parsed === "object") next.push(parsed);
      }
      strokeBufferRef.current = isTrainer ? next : [];
      setTrainerBufferStrokes(isTrainer ? next : []);
      setRemoteStrokes(isTrainer ? [] : next);
      if (typeof drawingOn === "boolean") {
        setDrawingEnabled(drawingOn);
      }
    },
    [isTrainer]
  );

  const getCaptureStrokes = useCallback((): AnnotationStroke[] => {
    return isTrainer ? [...strokeBufferRef.current] : [...remoteStrokes];
  }, [isTrainer, remoteStrokes]);

  const getLastCanvasSize = useCallback(() => lastCanvasSizeRef.current, []);

  useEffect(() => {
    return () => {
      if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
    };
  }, []);

  return {
    remoteStrokes,
    trainerBufferStrokes,
    drawingEnabled,
    canUndo: isTrainer && trainerBufferStrokes.length > 0,
    emitStroke,
    clearCanvas,
    undoLastStroke,
    setTrainerDrawingEnabled,
    replaySocketState,
    applyMediaStrokes,
    getCaptureStrokes,
    getLastCanvasSize,
  };
}
