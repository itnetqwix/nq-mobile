import React, { useCallback } from "react";

import {
  AnnotationLayer,
} from "../annotation";
import type { ContentRect } from "../annotationCoords";
import type { ZoomPanEmitMode } from "../components/ClipPlayer";
import {
  computeSeekTargetMsForPane,
  resolveLockedSeekProgresses,
} from "../clipSeekSync";
import { clipIdOf, resolveClipPlayback } from "../clipSyncUtils";

/** Clip playback + annotation overlay glue for the meeting stage.
 *  Kept as one ownership unit with MeetingClipAnnotationStage (geometry refs shared). */
export function useMeetingClipStage(args: {
  clipSync: any;
  debouncedSeekHint: any;
  isTrainer: boolean;
  hasClipStage: boolean;
  inLiveFocus: boolean;
  annotationTool: any;
  annotationColor: string;
  drawingSync: any;
  annotationSourcePane: 0 | 1;
  clipDurations: [number, number];
  clipProgresses: [number, number];
  setClipDurations: React.Dispatch<React.SetStateAction<[number, number]>>;
  setClipProgresses: React.Dispatch<React.SetStateAction<[number, number]>>;
  setClipNaturalSize: (v: { width: number; height: number } | null) => void;
  setClipPaneVideoRects: React.Dispatch<React.SetStateAction<any>>;
  setActiveClipUri: (url: string | null) => void;
  syncMeasuredAnnotationRect: (pane: 0 | 1) => void;
  clipEndedRef: React.MutableRefObject<[boolean, boolean]>;
  clipProgressRefs: React.MutableRefObject<[number, number]>;
  clipNaturalSizeByPaneRef: React.MutableRefObject<any>;
  clipLocalRectRef: React.MutableRefObject<any>;
  canDrawRef: React.MutableRefObject<boolean>;
  annotationTargetUserIdRef: React.MutableRefObject<any>;
  emitAnnotationStrokeRef: React.MutableRefObject<any>;
}) {
  const {
    clipSync,
    debouncedSeekHint,
    isTrainer,
    hasClipStage,
    inLiveFocus,
    annotationTool,
    annotationColor,
    drawingSync,
    annotationSourcePane,
    clipDurations,
    clipProgresses,
    setClipDurations,
    setClipProgresses,
    setClipNaturalSize,
    setClipPaneVideoRects,
    setActiveClipUri,
    syncMeasuredAnnotationRect,
    clipEndedRef,
    clipProgressRefs,
    clipNaturalSizeByPaneRef,
    clipLocalRectRef,
    canDrawRef,
    annotationTargetUserIdRef,
    emitAnnotationStrokeRef,
  } = args;

  const isClipAtEnd = useCallback(
    (paneIndex: 0 | 1) => {
      if (clipEndedRef.current[paneIndex]) return true;
      const duration = clipDurations[paneIndex];
      const progress = clipProgresses[paneIndex];
      return duration > 0.5 && progress >= duration - 0.35;
    },
    [clipDurations, clipProgresses]
  );

  const makeClipPlayerProps = (paneIndex: 0 | 1) => {
    const clip = clipSync.selectedClips[paneIndex];
    const clipId = clip ? clipIdOf(clip) : null;
    const zoomPan = clipId ? clipSync.zoomPanByVideoId[String(clipId)] : undefined;
    const seekForPane = computeSeekTargetMsForPane(
      debouncedSeekHint,
      paneIndex,
      clipId,
      clipSync.lockMode
    );
    const seekNonce = debouncedSeekHint?.receivedAt ?? null;
    const isScrubbingSeek = debouncedSeekHint?.scrubbing === true;
    return {
      isPlaying: clipSync.lockMode
        ? clipSync.isPlaying && !clipEndedRef.current[paneIndex]
        : clipSync.isClipPlaying(clipId),
      seekTargetMs: seekForPane,
      seekNonce,
      scrubbing: isScrubbingSeek,
      scrubVideoId: clipId,
      scrubAcceptLocked: clipSync.lockMode,
      scrubPaneIndex: paneIndex,
      zoom: zoomPan?.zoom,
      pan: zoomPan?.pan,
      zoomGesturesEnabled: isTrainer && !!clipId,
      onZoomPanChange: clipId
        ? (nextZoom: number, nextPan: { x: number; y: number }, emit?: ZoomPanEmitMode) => {
            clipSync.setZoomPan(String(clipId), nextZoom, nextPan, {
              emitSocket: emit === false ? false : emit ?? "throttle",
            });
          }
        : undefined,
      onZoomPanEnd: clipId
        ? () => clipSync.flushZoomPanEmit(String(clipId))
        : undefined,
      onFrameLayout: clipId
        ? (w: number, h: number) => clipSync.registerClipFrameSize(String(clipId), w, h)
        : undefined,
      onNaturalSize: (w: number, h: number) => {
        if (w > 0 && h > 0) {
          clipNaturalSizeByPaneRef.current[paneIndex] = { width: w, height: h };
          if (paneIndex === annotationSourcePane) {
            setClipNaturalSize({ width: w, height: h });
          }
        }
      },
      onAnnotationVideoRect: (rect: ContentRect) => {
        clipLocalRectRef.current[paneIndex] = rect;
        setClipPaneVideoRects((prev: any) => {
          const cur = prev[paneIndex];
          if (
            cur &&
            cur.x === rect.x &&
            cur.y === rect.y &&
            cur.width === rect.width &&
            cur.height === rect.height
          ) {
            return prev;
          }
          return { ...prev, [paneIndex]: rect };
        });
        if (paneIndex === annotationSourcePane) {
          syncMeasuredAnnotationRect(paneIndex);
        }
      },
      showZoomControls: isTrainer && !!clipId,
      onZoomIn: clipId
        ? () => clipSync.bumpZoom(String(clipId), 0.25)
        : undefined,
      onZoomOut: clipId
        ? () => clipSync.bumpZoom(String(clipId), -0.25)
        : undefined,
      onProgressSeconds: (seconds: number) => {
        clipEndedRef.current[paneIndex] = false;
        clipProgressRefs.current[paneIndex] = seconds;
        setClipProgresses((prev) => {
          const next: [number, number] = [...prev];
          next[paneIndex] = seconds;
          return next;
        });
        if (isTrainer && clipId) {
          clipSync.syncPlaybackProgress(clipId, seconds);
        }
      },
      onDurationSeconds: (seconds: number) => {
        setClipDurations((prev) => {
          const next: [number, number] = [...prev];
          next[paneIndex] = seconds;
          return next;
        });
      },
      onEnded: () => {
        clipEndedRef.current[paneIndex] = true;
        clipProgressRefs.current[paneIndex] = clipDurations[paneIndex] || 0;
        setClipProgresses((prev) => {
          const next: [number, number] = [...prev];
          next[paneIndex] = clipDurations[paneIndex] || next[paneIndex];
          return next;
        });
        const id = clip ? clipIdOf(clip) : null;
        if (id && clipSync.isClipPlaying(id)) {
          clipSync.togglePlay(false, id, { emitSocket: false });
        } else if (clipSync.lockMode && clipSync.isPlaying) {
          clipSync.togglePlay(false, null, { emitSocket: false });
        }
      },
      annotationOverlay:
        hasClipStage && !inLiveFocus ? (
          <AnnotationLayer
            enabled={canDrawRef.current}
            showRemoteLayer
            commitToRemoteLayer={isTrainer}
            tool={annotationTool}
            color={annotationColor}
            remoteStrokes={
              isTrainer ? drawingSync.trainerBufferStrokes : drawingSync.remoteStrokes
            }
            paneIndex={paneIndex}
            stage="clip"
            filterPaneIndex={paneIndex}
            targetUserId={annotationTargetUserIdRef.current}
            onStrokeComplete={(stroke, size) => emitAnnotationStrokeRef.current(stroke, size)}
          />
        ) : undefined,
    };
  };

  const handleClipSeek = useCallback(
    (paneIndex: 0 | 1, sec: number, commit = true) => {
      clipEndedRef.current[paneIndex] = false;
      clipProgressRefs.current[paneIndex] = sec;
      // Thumb already tracks via ClipPlaybackControls scrubSeconds — skip React
      // progress churn while dragging so seeks stay smooth.
      if (commit) {
        setClipProgresses((prev) => {
          const next: [number, number] = [...prev];
          next[paneIndex] = sec;
          return next;
        });
      }
      const clip = clipSync.selectedClips[paneIndex];
      const id = clip ? clipIdOf(clip) : null;
      clipSync.seek(sec, { forceEmit: commit, videoId: id ?? undefined });
    },
    [clipSync]
  );

  const handleLockedClipSeek = useCallback(
    (sec: number, commit = true) => {
      const current = clipProgressRefs.current as [number, number];
      const [p0, p1] = resolveLockedSeekProgresses(sec, clipDurations, current);
      clipEndedRef.current = [false, false];
      clipProgressRefs.current = [p0, p1];
      // Thumb already tracks via ClipPlaybackControls scrubSeconds — skip React
      // progress churn while dragging so seeks stay on the scrub bus.
      if (commit) {
        setClipProgresses([p0, p1]);
      }
      clipSync.seekLocked([p0, p1], { forceEmit: commit });
    },
    [clipDurations, clipSync]
  );

  const handleClipTogglePlay = useCallback(
    (paneIndex: 0 | 1) => {
      const clip = clipSync.selectedClips[paneIndex];
      const id = clip ? clipIdOf(clip) : null;
      if (!id) return;
      if (clipSync.lockMode) {
        if (!clipSync.isPlaying && (isClipAtEnd(0) || isClipAtEnd(1))) {
          handleClipSeek(0, 0);
        }
        clipSync.togglePlay();
        return;
      }
      const { url } = resolveClipPlayback(clip);
      if (url) {
        setActiveClipUri(url);
        clipSync.setActiveClip(id, url);
      }
      if (!clipSync.isClipPlaying(id) && isClipAtEnd(paneIndex)) {
        handleClipSeek(paneIndex, 0);
      }
      clipSync.togglePlay(undefined, id);
    },
    [clipSync, handleClipSeek, isClipAtEnd]
  );

  const handleLockedClipTogglePlay = useCallback(() => {
    if (!clipSync.isPlaying && (isClipAtEnd(0) || isClipAtEnd(1))) {
      const [p0, p1] = clipSync.lockProgresses;
      handleClipSeek(0, p0);
      handleClipSeek(1, p1);
    }
    clipSync.togglePlay();
  }, [clipSync, handleClipSeek, isClipAtEnd]);

  const handleSingleClipTogglePlay = useCallback(() => {
    const clip = clipSync.selectedClips[0];
    const id = clip ? clipIdOf(clip) : null;
    if (!id) return;
    if (!clipSync.isClipPlaying(id) && isClipAtEnd(0)) {
      handleClipSeek(0, 0);
    }
    clipSync.togglePlay(undefined, id);
  }, [clipSync, handleClipSeek, isClipAtEnd]);

  const handleToggleLock = useCallback(() => {
    if (clipSync.lockMode) {
      clipSync.toggleLockMode();
      return;
    }
    if (clipSync.clipFocusIndex != null) {
      clipSync.setClipFocus(null);
    }
    const progresses: [number, number] = [clipProgresses[0], clipProgresses[1]];
    clipSync.toggleLockMode({ progresses });
    for (const pane of [0, 1] as const) {
      const clip = clipSync.selectedClips[pane];
      const id = clip ? clipIdOf(clip) : null;
      if (id) {
        clipSync.seek(progresses[pane], { forceEmit: true, videoId: id });
      }
    }
  }, [clipProgresses, clipSync]);


  return {
    isClipAtEnd,
    makeClipPlayerProps,
    handleClipSeek,
    handleLockedClipSeek,
    handleClipTogglePlay,
    handleLockedClipTogglePlay,
    handleSingleClipTogglePlay,
    handleToggleLock,
  };
}
