import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { AnnotationStroke } from "../annotation";
import type { ContentRect } from "../annotationCoords";
import { clipIdOf } from "../clipSyncUtils";

type DrawingSyncApi = {
  clearCanvas: () => void;
  setTrainerDrawingEnabled: (enabled: boolean) => void;
  emitStroke: (stroke: AnnotationStroke, size: { width: number; height: number }) => void;
  trainerBufferStrokes: AnnotationStroke[];
  remoteStrokes: AnnotationStroke[];
};

type UseMeetingAnnotationControllerArgs = {
  isTrainer: boolean;
  hasClipStage: boolean;
  inLiveFocus: boolean;
  dualClip: boolean;
  lockedDualClip: boolean;
  activePaneIndex: 0 | 1;
  clipFocusIndex: 0 | 1 | null;
  clipSyncSelectedClips: any[];
  drawingSync: DrawingSyncApi;
  annotationTool: string;
  annotationColor: string;
  annotationArmed: boolean;
  annotationToolbarOpen: boolean;
  setAnnotationArmed: (armed: boolean) => void;
  setAnnotationToolbarOpen: (open: boolean) => void;
  drawUnlocked: boolean;
  screenshotCapturing: boolean;
  myId: string;
  peerId: string;
  focusedIsLocal: boolean;
  localStream: any;
  remoteStream: any;
  clipFrameOffsetRef: React.MutableRefObject<{ x: number; y: number }>;
  paneOffsetRef: React.MutableRefObject<
    Partial<Record<0 | 1, { x: number; y: number }>>
  >;
  paneLayoutReadyRef: React.MutableRefObject<Partial<Record<0 | 1, boolean>>>;
  clipLocalRectRef: React.MutableRefObject<
    Partial<Record<0 | 1, ContentRect>>
  >;
  setMeasuredAnnotationRect: React.Dispatch<
    React.SetStateAction<ContentRect | null>
  >;
  canDrawRef: React.MutableRefObject<boolean>;
  annotationTargetUserIdRef: React.MutableRefObject<string | null>;
  emitAnnotationStrokeRef: React.MutableRefObject<
    (stroke: AnnotationStroke, size: { width: number; height: number }) => void
  >;
  annotationSourcePaneRef: React.MutableRefObject<0 | 1>;
};

export function useMeetingAnnotationController({
  isTrainer,
  hasClipStage,
  inLiveFocus,
  dualClip,
  lockedDualClip,
  activePaneIndex,
  clipFocusIndex,
  clipSyncSelectedClips,
  drawingSync,
  annotationTool,
  annotationColor,
  annotationArmed,
  annotationToolbarOpen,
  setAnnotationArmed,
  setAnnotationToolbarOpen,
  drawUnlocked,
  screenshotCapturing,
  myId,
  peerId,
  focusedIsLocal,
  localStream,
  remoteStream,
  clipFrameOffsetRef,
  paneOffsetRef,
  paneLayoutReadyRef,
  clipLocalRectRef,
  setMeasuredAnnotationRect,
  canDrawRef,
  annotationTargetUserIdRef,
  emitAnnotationStrokeRef,
  annotationSourcePaneRef,
}: UseMeetingAnnotationControllerArgs) {
  const [annotationLayerKey, setAnnotationLayerKey] = useState(0);
  const [lockedAnnotPane, setLockedAnnotPane] = useState<0 | 1 | null>(null);
  const [unlockedAnnotPane, setUnlockedAnnotPane] = useState<0 | 1 | null>(null);
  const [localVideoAspect, setLocalVideoAspect] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [remoteVideoAspect, setRemoteVideoAspect] = useState<{
    width: number;
    height: number;
  } | null>(null);

  const annotationSourcePane = useMemo((): 0 | 1 => {
    // Expanded pane is the only one on screen — never target the hidden one.
    if (clipFocusIndex === 0 || clipFocusIndex === 1) return clipFocusIndex;
    if (lockedDualClip && lockedAnnotPane != null) return lockedAnnotPane;
    if (
      dualClip &&
      !lockedDualClip &&
      annotationToolbarOpen &&
      unlockedAnnotPane != null
    ) {
      return unlockedAnnotPane;
    }
    return activePaneIndex;
  }, [
    activePaneIndex,
    annotationToolbarOpen,
    clipFocusIndex,
    dualClip,
    lockedAnnotPane,
    lockedDualClip,
    unlockedAnnotPane,
  ]);

  const syncMeasuredAnnotationRect = useCallback(
    (pane: 0 | 1) => {
      if (!paneLayoutReadyRef.current[pane]) return;
      const local = clipLocalRectRef.current[pane];
      if (!local || local.width <= 0 || local.height <= 0) return;
      const paneOff = paneOffsetRef.current[pane];
      const baseX = clipFrameOffsetRef.current.x + (paneOff?.x ?? 0);
      const baseY = clipFrameOffsetRef.current.y + (paneOff?.y ?? 0);
      const next = {
        x: baseX + local.x,
        y: baseY + local.y,
        width: local.width,
        height: local.height,
      };
      setMeasuredAnnotationRect((prev) => {
        if (
          prev &&
          Math.abs(prev.x - next.x) < 0.5 &&
          Math.abs(prev.y - next.y) < 0.5 &&
          Math.abs(prev.width - next.width) < 0.5 &&
          Math.abs(prev.height - next.height) < 0.5
        ) {
          return prev;
        }
        return next;
      });
    },
    [
      clipFrameOffsetRef,
      clipLocalRectRef,
      paneLayoutReadyRef,
      paneOffsetRef,
      setMeasuredAnnotationRect,
    ]
  );

  const handleAnnotationPaneLayout = useCallback(
    (paneIndex: 0 | 1, layout: { x: number; y: number; width: number; height: number }) => {
      paneOffsetRef.current[paneIndex] = { x: layout.x, y: layout.y };
      paneLayoutReadyRef.current[paneIndex] = true;
      if (paneIndex === annotationSourcePane) {
        syncMeasuredAnnotationRect(paneIndex);
      }
    },
    [annotationSourcePane, paneLayoutReadyRef, paneOffsetRef, syncMeasuredAnnotationRect]
  );

  useEffect(() => {
    if (!isTrainer || !dualClip) {
      setLockedAnnotPane(null);
      setUnlockedAnnotPane(null);
      return;
    }
    if (annotationToolbarOpen) {
      if (lockedDualClip) {
        setLockedAnnotPane((prev) => prev ?? activePaneIndex);
      } else {
        setUnlockedAnnotPane((prev) => prev ?? activePaneIndex);
      }
      return;
    }
    setLockedAnnotPane(null);
    setUnlockedAnnotPane(null);
  }, [
    activePaneIndex,
    annotationToolbarOpen,
    dualClip,
    isTrainer,
    lockedDualClip,
  ]);

  const lockedAnnotating =
    isTrainer && lockedDualClip && annotationToolbarOpen && lockedAnnotPane != null;

  useEffect(() => {
    if (lockedAnnotPane == null) return;
    syncMeasuredAnnotationRect(lockedAnnotPane);
  }, [lockedAnnotPane, syncMeasuredAnnotationRect]);

  useEffect(() => {
    if (unlockedAnnotPane == null) return;
    syncMeasuredAnnotationRect(unlockedAnnotPane);
  }, [unlockedAnnotPane, syncMeasuredAnnotationRect]);

  // Expand / collapse / lock toggle re-lays out panes; re-measure once layout settles.
  useEffect(() => {
    syncMeasuredAnnotationRect(annotationSourcePane);
    const raf = requestAnimationFrame(() =>
      syncMeasuredAnnotationRect(annotationSourcePane)
    );
    return () => cancelAnimationFrame(raf);
  }, [annotationSourcePane, clipFocusIndex, lockedDualClip, syncMeasuredAnnotationRect]);

  // Closing must never clear strokes — only the toolbar Clear button does.
  const handleAnnotationToggle = useCallback(() => {
    if (annotationToolbarOpen || annotationArmed) {
      setAnnotationArmed(false);
      setAnnotationToolbarOpen(false);
      drawingSync.setTrainerDrawingEnabled(false);
      return;
    }
    if (!drawUnlocked) return;
    setAnnotationArmed(true);
    setAnnotationToolbarOpen(true);
    drawingSync.setTrainerDrawingEnabled(true);
    // Deliberate player remount — heals locked dual scrub chase without relying on layout churn.
    setAnnotationLayerKey((k) => k + 1);
  }, [annotationArmed, annotationToolbarOpen, drawingSync, drawUnlocked]);

  const handleAnnotationToolbarDrawingToggle = useCallback(() => {
    if (annotationArmed) {
      setAnnotationArmed(false);
      setAnnotationToolbarOpen(false);
      drawingSync.setTrainerDrawingEnabled(false);
      return;
    }
    if (!drawUnlocked) return;
    setAnnotationArmed(true);
    drawingSync.setTrainerDrawingEnabled(true);
  }, [annotationArmed, drawingSync, drawUnlocked]);

  const canDraw =
    isTrainer && annotationArmed && !screenshotCapturing && drawUnlocked;
  canDrawRef.current = canDraw;

  const emitAnnotationStroke = useCallback(
    (stroke: AnnotationStroke, size: { width: number; height: number }) => {
      const strokePane =
        stroke.paneIndex === 0 || stroke.paneIndex === 1 ? stroke.paneIndex : null;
      if (!inLiveFocus && hasClipStage && strokePane != null) {
        if (lockedDualClip) setLockedAnnotPane(strokePane);
        else setUnlockedAnnotPane(strokePane);
      }
      drawingSync.emitStroke(
        {
          ...stroke,
          color: stroke.color ?? annotationColor,
          width: stroke.width ?? 4,
          paneIndex: inLiveFocus
            ? undefined
            : strokePane ?? annotationSourcePane,
          stage: inLiveFocus ? "live" : hasClipStage ? "clip" : "live",
        },
        size
      );
    },
    [
      annotationColor,
      annotationSourcePane,
      drawingSync,
      hasClipStage,
      inLiveFocus,
      lockedDualClip,
    ]
  );
  emitAnnotationStrokeRef.current = emitAnnotationStroke;
  annotationSourcePaneRef.current = annotationSourcePane;

  const annotationStrokes = isTrainer
    ? drawingSync.trainerBufferStrokes
    : drawingSync.remoteStrokes;

  const annotationModeRef = useRef<string | null>(null);
  useEffect(() => {
    const mode = inLiveFocus ? "live" : hasClipStage ? "clip" : "default";
    const prev = annotationModeRef.current;
    if (
      prev != null &&
      prev !== mode &&
      (prev === "live" || prev === "clip") &&
      (mode === "live" || mode === "clip")
    ) {
      drawingSync.clearCanvas();
      setAnnotationLayerKey((k) => k + 1);
    }
    annotationModeRef.current = mode;
  }, [drawingSync, hasClipStage, inLiveFocus]);

  const selectedClipSig = useMemo(
    () =>
      clipSyncSelectedClips
        .map((c) => clipIdOf(c) ?? "")
        .filter(Boolean)
        .join("|"),
    [clipSyncSelectedClips]
  );
  const prevSelectedClipSigRef = useRef<string | null>(null);
  useEffect(() => {
    const prev = prevSelectedClipSigRef.current;
    prevSelectedClipSigRef.current = selectedClipSig;
    if (prev == null || prev === selectedClipSig) return;
    drawingSync.clearCanvas();
    setAnnotationLayerKey((k) => k + 1);
  }, [drawingSync, selectedClipSig]);

  useEffect(() => {
    syncMeasuredAnnotationRect(annotationSourcePane);
  }, [annotationSourcePane, annotationToolbarOpen, syncMeasuredAnnotationRect]);

  useEffect(() => {
    const track = localStream?.getVideoTracks?.()?.[0];
    if (!track) {
      setLocalVideoAspect(null);
      return;
    }
    const settings = track.getSettings?.() as { width?: number; height?: number } | undefined;
    if (settings?.width && settings?.height) {
      setLocalVideoAspect({ width: settings.width, height: settings.height });
    }
  }, [localStream]);

  useEffect(() => {
    const track = remoteStream?.getVideoTracks?.()?.[0];
    if (!track) {
      setRemoteVideoAspect(null);
      return;
    }
    const settings = track.getSettings?.() as { width?: number; height?: number } | undefined;
    if (settings?.width && settings?.height) {
      setRemoteVideoAspect({ width: settings.width, height: settings.height });
    }
  }, [remoteStream]);

  const annotationTargetUserId = useMemo(() => {
    if (inLiveFocus) {
      return focusedIsLocal ? myId : peerId;
    }
    return peerId;
  }, [focusedIsLocal, inLiveFocus, myId, peerId]);
  annotationTargetUserIdRef.current = annotationTargetUserId;

  const liveContentAspect = useMemo(
    () =>
      (annotationTargetUserId === myId ? localVideoAspect : remoteVideoAspect) ??
      undefined,
    [annotationTargetUserId, localVideoAspect, myId, remoteVideoAspect]
  );

  return {
    annotationLayerKey,
    setAnnotationLayerKey,
    lockedAnnotPane,
    unlockedAnnotPane,
    annotationSourcePane,
    syncMeasuredAnnotationRect,
    handleAnnotationPaneLayout,
    lockedAnnotating,
    handleAnnotationToggle,
    handleAnnotationToolbarDrawingToggle,
    canDraw,
    emitAnnotationStroke,
    annotationStrokes,
    annotationTargetUserId,
    liveContentAspect,
  };
}
