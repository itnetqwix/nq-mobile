/**
 * Cold rejoin: apply Redis mediaState from LESSON_STATE_SYNC.
 */

import { useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";

export type LessonMediaSnapshot = {
  sessionId?: string;
  selectedClips?: Array<Record<string, unknown>>;
  progressByClipId?: Record<string, number>;
  lockProgresses?: [number, number] | number[];
  playingByClipId?: Record<string, boolean>;
  isPlaying?: boolean;
  lockMode?: boolean;
  zoomPanByVideoId?: Record<
    string,
    { zoom: number; pan: { x: number; y: number } }
  >;
  playbackRateByVideoId?: Record<string, number>;
  strokes?: Array<Record<string, unknown>>;
  drawingEnabled?: boolean;
  screenshotKeys?: string[];
  updatedAt?: number;
};

function hasRestorableMedia(media: LessonMediaSnapshot | null | undefined): boolean {
  if (!media) return false;
  if (Array.isArray(media.selectedClips) && media.selectedClips.length > 0) {
    return true;
  }
  if (Array.isArray(media.strokes) && media.strokes.length > 0) return true;
  if (Array.isArray(media.screenshotKeys) && media.screenshotKeys.length > 0) {
    return true;
  }
  return false;
}

type ApplyClipSnapshot = (media: {
  selectedClips?: Array<Record<string, unknown>>;
  progressByClipId?: Record<string, number>;
  lockProgresses?: [number, number] | number[];
  playingByClipId?: Record<string, boolean>;
  isPlaying?: boolean;
  lockMode?: boolean;
  zoomPanByVideoId?: Record<
    string,
    { zoom: number; pan: { x: number; y: number } }
  >;
  playbackRateByVideoId?: Record<string, number>;
}) => void;

type Args = {
  socket: Socket | null;
  lessonId: string;
  applyMediaSnapshot: ApplyClipSnapshot;
  applyMediaStrokes: (
    strokes: Array<Record<string, unknown>> | undefined,
    drawingOn?: boolean
  ) => void;
  markBookingPreloaded: () => void;
};

export function useMeetingMediaHydration({
  socket,
  lessonId,
  applyMediaSnapshot,
  applyMediaStrokes,
  markBookingPreloaded,
}: Args) {
  const [allowBookingPreload, setAllowBookingPreload] = useState(false);
  const [restoredScreenshotKeys, setRestoredScreenshotKeys] = useState<
    string[] | null
  >(null);
  const mediaHydratedRef = useRef(false);

  const applyMediaSnapshotRef = useRef(applyMediaSnapshot);
  applyMediaSnapshotRef.current = applyMediaSnapshot;
  const applyMediaStrokesRef = useRef(applyMediaStrokes);
  applyMediaStrokesRef.current = applyMediaStrokes;
  const markBookingPreloadedRef = useRef(markBookingPreloaded);
  markBookingPreloadedRef.current = markBookingPreloaded;

  useEffect(() => {
    if (!socket || !lessonId) return;

    const applyMedia = (media: LessonMediaSnapshot | null | undefined) => {
      if (mediaHydratedRef.current) return;
      if (!hasRestorableMedia(media)) {
        // Do not latch: an early/empty sync must not block the populated one that follows.
        setAllowBookingPreload(true);
        return;
      }
      mediaHydratedRef.current = true;
      markBookingPreloadedRef.current();
      applyMediaSnapshotRef.current({
        selectedClips: media?.selectedClips,
        progressByClipId: media?.progressByClipId,
        lockProgresses: media?.lockProgresses,
        playingByClipId: media?.playingByClipId,
        isPlaying: media?.isPlaying,
        lockMode: media?.lockMode,
        zoomPanByVideoId: media?.zoomPanByVideoId,
        playbackRateByVideoId: media?.playbackRateByVideoId,
      });
      applyMediaStrokesRef.current(media?.strokes, media?.drawingEnabled);
      if (Array.isArray(media?.screenshotKeys) && media!.screenshotKeys!.length) {
        setRestoredScreenshotKeys(media!.screenshotKeys!.map(String));
      }
      setAllowBookingPreload(true);
    };

    const onSync = (payload: {
      sessionId?: string;
      mediaState?: LessonMediaSnapshot | null;
    }) => {
      if (String(payload?.sessionId) !== String(lessonId)) return;
      applyMedia(payload?.mediaState);
    };

    socket.on("LESSON_STATE_SYNC", onSync);
    socket.emit("LESSON_STATE_REQUEST", { sessionId: lessonId });

    // Rejoin after a drop: restore clips/strokes again from the server snapshot.
    const onReconnect = () => {
      mediaHydratedRef.current = false;
      socket.emit("LESSON_STATE_REQUEST", { sessionId: lessonId });
    };
    socket.io.on("reconnect", onReconnect);

    const fallbackId = setTimeout(() => {
      // Only unblocks booking preload; must not lock out a later populated sync.
      setAllowBookingPreload(true);
    }, 2500);

    return () => {
      socket.off("LESSON_STATE_SYNC", onSync);
      socket.io.off("reconnect", onReconnect);
      clearTimeout(fallbackId);
    };
  }, [socket, lessonId]);

  return { allowBookingPreload, restoredScreenshotKeys };
}
