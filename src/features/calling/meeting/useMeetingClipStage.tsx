import { syncTrace } from "../clipSyncTrace";
import React, { useCallback } from "react";

import {
  AnnotationLayer,
} from "../annotation";
import type { ContentRect } from "../annotationCoords";
import type { ZoomPanEmitMode } from "../components/ClipPlayer";
import {
  computeSeekTargetMsForPane,
  resolveLockEnterProgresses,
  resolveLockedSeekProgresses,
} from "../clipSeekSync";
import { clipIdOf, resolveClipPlayback } from "../clipSyncUtils";
import { getClipThumbnailUrl } from "../../../lib/clipMediaUrl";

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
  canDraw: boolean;
  annotationTargetUserIdRef: React.MutableRefObject<any>;
  emitAnnotationStrokeRef: React.MutableRefObject<any>;
  clipsInteractive?: boolean;
  /** Local pane buffered enough for VIDEO_READY — unlock scrub filmstrip download. */
  localReady?: boolean;
  onPaneReady?: (paneIndex: 0 | 1) => void;
  onPaneBuffered?: (
    paneIndex: 0 | 1,
    bufferedSeconds: number,
    durationSeconds: number
  ) => void;
  onPaneMidPlayBuffering?: (paneIndex: 0 | 1, stalling: boolean) => void;
  /** Absolute buffered end times per pane (from ClipPlayer bufferedPosition). */
  clipBufferedEndsRef?: React.MutableRefObject<[number, number]>;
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
    canDraw,
    annotationTargetUserIdRef,
    emitAnnotationStrokeRef,
    clipsInteractive = true,
    localReady = true,
    onPaneReady,
    onPaneBuffered,
    onPaneMidPlayBuffering,
    clipBufferedEndsRef,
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
      posterUri: clip ? getClipThumbnailUrl(clip) || null : null,
      seekTargetMs: seekForPane,
      seekNonce,
      scrubbing: isScrubbingSeek,
      scrubVideoId: clipId,
      scrubAcceptLocked: clipSync.lockMode,
      scrubPaneIndex: paneIndex,
      zoom: zoomPan?.zoom,
      pan: zoomPan?.pan,
      zoomGesturesEnabled: isTrainer && !!clipId && !canDraw,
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
          setClipNaturalSize({ width: w, height: h });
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
      playbackRate: clipId ? (clipSync.playbackRateByVideoId?.[String(clipId)] ?? 1) : 1,
      showSpeedBadge: !!clipId,
      onCyclePlaybackRate:
        isTrainer && clipId
          ? () => clipSync.cyclePlaybackRate(String(clipId))
          : undefined,
      onProgressSeconds: (seconds: number) => {
        clipEndedRef.current[paneIndex] = false;
        clipProgressRefs.current[paneIndex] = seconds;
        setClipProgresses((prev) => {
          // Bail out when unchanged — returning a new tuple every timeUpdate
          // re-renders the stage and can cascade into max-update-depth loops.
          if (Math.abs(prev[paneIndex] - seconds) < 0.05) return prev;
          const next: [number, number] = [...prev];
          next[paneIndex] = seconds;
          return next;
        });
        // Both roles note local playhead; only trainer emits heartbeats.
        if (clipId) {
          clipSync.syncPlaybackProgress(clipId, seconds);
        }
      },
      onDurationSeconds: (seconds: number) => {
        setClipDurations((prev) => {
          if (Math.abs(prev[paneIndex] - seconds) < 0.05) return prev;
          const next: [number, number] = [...prev];
          next[paneIndex] = seconds;
          return next;
        });
      },
      onReady: () => onPaneReady?.(paneIndex as 0 | 1),
      scrubPrewarmEnabled: localReady || clipsInteractive,
      onBufferedSeconds: (bufferedSeconds: number, durationSeconds: number) => {
        onPaneBuffered?.(paneIndex as 0 | 1, bufferedSeconds, durationSeconds);
      },
      onMidPlayBuffering: (stalling: boolean) => {
        onPaneMidPlayBuffering?.(paneIndex as 0 | 1, stalling);
      },
      onEnded: () => {
        clipEndedRef.current[paneIndex] = true;
        clipProgressRefs.current[paneIndex] = clipDurations[paneIndex] || 0;
        setClipProgresses((prev) => {
          const endAt = clipDurations[paneIndex] || prev[paneIndex];
          if (Math.abs(prev[paneIndex] - endAt) < 0.05) return prev;
          const next: [number, number] = [...prev];
          next[paneIndex] = endAt;
          return next;
        });
        if (clipSync.lockMode) {
          // Independent ends: only clear shared play when BOTH panes finished.
          if (
            clipEndedRef.current[0] &&
            clipEndedRef.current[1] &&
            clipSync.isPlaying
          ) {
            clipSync.togglePlay(false, null, { emitSocket: false });
          }
          return;
        }
        const id = clip ? clipIdOf(clip) : null;
        if (id && clipSync.isClipPlaying(id)) {
          clipSync.togglePlay(false, id, { emitSocket: false });
        }
      },
      annotationOverlay:
        hasClipStage && !inLiveFocus ? (
          <AnnotationLayer
            enabled={canDraw}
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
            contentAspect={clipNaturalSizeByPaneRef.current[paneIndex] ?? null}
            contentFit="contain"
            zoomPan={zoomPan ?? null}
            onStrokeComplete={(stroke, size) => emitAnnotationStrokeRef.current(stroke, size)}
          />
        ) : undefined,
    };
  };

  const handleClipSeek = useCallback(
    (paneIndex: 0 | 1, sec: number, commit = true) => {
      if (!clipsInteractive) {
        syncTrace("gate", "trainer input ignored: clips not interactive");
        return;
      }
      clipEndedRef.current[paneIndex] = false;
      const duration = clipDurations[paneIndex] || 0;
      const bufferedEnd = clipBufferedEndsRef?.current?.[paneIndex] ?? 0;
      const clamped =
        bufferedEnd > 0
          ? Math.max(0, Math.min(sec, bufferedEnd, duration || sec))
          : Math.max(0, duration > 0 ? Math.min(sec, duration) : sec);
      clipProgressRefs.current[paneIndex] = clamped;
      // Thumb already tracks via ClipPlaybackControls scrubSeconds — skip React
      // progress churn while dragging so seeks stay smooth.
      if (commit) {
        setClipProgresses((prev) => {
          const next: [number, number] = [...prev];
          next[paneIndex] = clamped;
          return next;
        });
      }
      const clip = clipSync.selectedClips[paneIndex];
      const id = clip ? clipIdOf(clip) : null;
      clipSync.seek(clamped, { forceEmit: commit, videoId: id ?? undefined });
    },
    [clipSync, clipsInteractive, clipDurations, clipBufferedEndsRef]
  );

  const handleLockedClipSeek = useCallback(
    (sec: number, commit = true) => {
      if (!clipsInteractive) {
        syncTrace("gate", "trainer input ignored: clips not interactive");
        return;
      }
      const current = clipProgressRefs.current as [number, number];
      const [raw0, raw1] = resolveLockedSeekProgresses(
        sec,
        clipDurations,
        current
      );
      const b0 = clipBufferedEndsRef?.current?.[0] ?? 0;
      const b1 = clipBufferedEndsRef?.current?.[1] ?? 0;
      const p0 =
        b0 > 0
          ? Math.max(0, Math.min(raw0, b0, clipDurations[0] || raw0))
          : raw0;
      const p1 =
        b1 > 0
          ? Math.max(0, Math.min(raw1, b1, clipDurations[1] || raw1))
          : raw1;
      clipEndedRef.current = [false, false];
      clipProgressRefs.current = [p0, p1];
      // Thumb already tracks via ClipPlaybackControls scrubSeconds — skip React
      // progress churn while dragging so seeks stay on the scrub bus.
      if (commit) {
        setClipProgresses([p0, p1]);
      }
      clipSync.seekLocked([p0, p1], { forceEmit: commit });
    },
    [clipDurations, clipSync, clipsInteractive, clipBufferedEndsRef]
  );

  const handleLockedClipTogglePlay = useCallback(() => {
    if (!clipsInteractive) {
      syncTrace("gate", "trainer input ignored: clips not interactive");
      return;
    }
    if (!clipSync.isPlaying) {
      const bothEnded = isClipAtEnd(0) && isClipAtEnd(1);
      if (bothEnded) {
        // Replay: lockProgresses still holds the stale end-of-clip anchors at
        // this point, so seeking there would just re-trigger "ended" instead
        // of restarting — always restart both panes from 0, matching the
        // unlocked/single-pane replay path (handleClipTogglePlay above).
        clipEndedRef.current = [false, false];
        handleClipSeek(0, 0);
        handleClipSeek(1, 0);
      } else {
        // Resume: revive finished panes from lock anchors; leave the other where it paused.
        for (const pane of [0, 1] as const) {
          if (clipEndedRef.current[pane] || isClipAtEnd(pane)) {
            clipEndedRef.current[pane] = false;
            handleClipSeek(pane, clipSync.lockProgresses[pane]);
          }
        }
      }
    }
    clipSync.togglePlay();
  }, [clipSync, handleClipSeek, isClipAtEnd, clipsInteractive]);

  const handleClipTogglePlay = useCallback(
    (paneIndex: 0 | 1) => {
      if (!clipsInteractive) {
        syncTrace("gate", "trainer input ignored: clips not interactive");
        return;
      }
      const clip = clipSync.selectedClips[paneIndex];
      const id = clip ? clipIdOf(clip) : null;
      if (!id) return;
      if (clipSync.lockMode) {
        handleLockedClipTogglePlay();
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
    [
      clipSync,
      handleClipSeek,
      handleLockedClipTogglePlay,
      isClipAtEnd,
      clipsInteractive,
    ]
  );

  const handleSingleClipTogglePlay = useCallback(() => {
    if (!clipsInteractive) {
      syncTrace("gate", "trainer input ignored: clips not interactive");
      return;
    }
    const clip = clipSync.selectedClips[0];
    const id = clip ? clipIdOf(clip) : null;
    if (!id) return;
    if (!clipSync.isClipPlaying(id) && isClipAtEnd(0)) {
      handleClipSeek(0, 0);
    }
    clipSync.togglePlay(undefined, id);
  }, [clipSync, handleClipSeek, isClipAtEnd, clipsInteractive]);

  const handleToggleLock = useCallback(() => {
    if (clipSync.lockMode) {
      clipSync.toggleLockMode();
      return;
    }
    if (clipSync.clipFocusIndex != null) {
      clipSync.setClipFocus(null);
    }
    // Preserve each clip's scrubbed offset (same as pre-Jul-15 lock enter).
    const progresses = resolveLockEnterProgresses([
      clipProgresses[0],
      clipProgresses[1],
    ]);
    clipEndedRef.current = [false, false];
    clipProgressRefs.current = progresses;
    setClipProgresses(progresses);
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
