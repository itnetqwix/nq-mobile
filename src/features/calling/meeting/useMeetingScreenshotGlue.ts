import { useCallback, useEffect, useRef, useState } from "react";
import { View, type ViewInstance } from "react-native";
import type { MediaStream } from "react-native-webrtc";

import {
  annotationStrokesToBurnInRemote,
  type AnnotationStroke,
} from "../annotation";
import { type AnnotationBurnInHostHandle } from "../components/AnnotationBurnInHost";
import { composeAnnotationBurnInJpeg } from "../annotationBurnInCompose";
import {
  captureLiveVideoFrame,
  isMediaStreamVideoReady,
} from "../captureLiveVideoFrame";
import {
  prefersLiveScreenshotCapture,
  resolveScreenshotClipPanes,
} from "../screenshotLayout";
import {
  enqueueScreenshotUpload,
} from "../screenshotUploadQueue";
import {
  useMeetingScreenshot,
  type StageFrameCaptureOpts,
} from "../useMeetingScreenshot";
import { useScreenshotUploadRetry } from "../useScreenshotUploadRetry";
import {
  NOTIFICATION_TYPES,
  type LocalToastPayload,
} from "../../notifications/NotificationContext";

type DrawingSyncCapture = {
  getCaptureStrokes: () => AnnotationStroke[];
  getLastCanvasSize: () => { width: number; height: number };
};

function isAnnotationStroke(s: unknown): s is AnnotationStroke {
  if (!s || typeof s !== "object") return false;
  const pts = (s as AnnotationStroke).points;
  if (!Array.isArray(pts) || pts.length === 0) {
    return typeof (s as AnnotationStroke).shapeBounds?.u0 === "number";
  }
  const p0 = pts[0];
  return typeof p0?.u === "number" && typeof p0?.v === "number";
}

/** Burn-in + live capture + upload queue wiring for meeting screenshots.
 *  Kept beside clip/annotation ownership (geometry + stroke capture). */
export function useMeetingScreenshotGlue(args: {
  lessonId: string;
  myId: string;
  peerId: string;
  isTrainer: boolean;
  drawingSync: DrawingSyncCapture;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  focusedStreamId: string | null | undefined;
  hasClipStage: boolean;
  inLiveFocus: boolean;
  clipPaneUris: string[];
  clipProgresses: [number, number];
  clipFocusIndex: 0 | 1 | null;
  clipZoomByPane?: Array<
    | {
        zoom: number;
        panNx?: number;
        panNy?: number;
        boxW?: number;
        boxH?: number;
      }
    | undefined
  >;
  pushLocalToast: (payload: LocalToastPayload) => void;
}) {
  const {
    lessonId,
    myId,
    peerId,
    isTrainer,
    drawingSync,
    localStream,
    remoteStream,
    focusedStreamId,
    hasClipStage,
    inLiveFocus,
    clipPaneUris,
    clipProgresses,
    clipFocusIndex,
    clipZoomByPane,
    pushLocalToast,
  } = args;

  const burnInHostRef = useRef<AnnotationBurnInHostHandle>(null);
  const liveCaptureRef = useRef<ViewInstance>(null);
  const annotationCaptureContextRef = useRef({
    hasClipStage: false,
    inLiveFocus: false,
  });

  const applyAnnotationBurnIn = useCallback(
    async (localUri: string, paneIndex?: 0 | 1 | null) => {
      const strokes = drawingSync.getCaptureStrokes();
      if (!strokes.length) return null;
      const canvasSize = drawingSync.getLastCanvasSize();
      if (canvasSize.width < 2 || canvasSize.height < 2) return null;

      const ctx = annotationCaptureContextRef.current;
      const wantStage: "clip" | "live" =
        ctx.hasClipStage && !ctx.inLiveFocus ? "clip" : "live";
      const focusPane =
        paneIndex === 0 || paneIndex === 1 ? paneIndex : clipFocusIndex;

      const relevant = strokes.filter((s) => {
        if (s.stage && s.stage !== wantStage) return false;
        if (
          wantStage === "clip" &&
          focusPane != null &&
          s.paneIndex != null &&
          s.paneIndex !== focusPane
        ) {
          return false;
        }
        return true;
      });
      if (!relevant.length) return null;

      // AnnotationStroke uses {u,v}; burn-in compose expects {x,y} UV remotes.
      // Passing raw AnnotationStroke left x/y undefined → NaN → random burn-in.
      const prepared = isAnnotationStroke(relevant[0])
        ? annotationStrokesToBurnInRemote(relevant)
        : relevant.map((s) => ({
            ...s,
            sourceCanvasSize: s.sourceCanvasSize ?? canvasSize,
          }));

      const offscreen = await composeAnnotationBurnInJpeg({
        baseUri: localUri,
        strokes: prepared as any,
        canvasSize,
        // The live capture host is a cover-crop of the stream; clip frames are whole.
        baseFit: wantStage === "live" ? "cover" : "frame",
      });
      if (offscreen) return offscreen;
      return burnInHostRef.current?.composite(localUri, prepared as any, canvasSize) ?? null;
    },
    [clipFocusIndex, drawingSync]
  );

  const pendingScreenshotPreviewRef = useRef<string | null>(null);
  const screenshotLiveStreamRef = useRef<MediaStream | null>(remoteStream);
  const [screenshotLiveStream, setScreenshotLiveStream] = useState<MediaStream | null>(
    remoteStream
  );

  const [screenshotSheetOpen, setScreenshotSheetOpen] = useState(false);
  const [screenshotDetailsOpen, setScreenshotDetailsOpen] = useState(false);
  const [pendingScreenshotKey, setPendingScreenshotKey] = useState<string | null>(null);
  /** True while a caption save is still waiting on a background upload — blocks a second capture. */
  const hasQueuedCaptionRef = useRef(false);
  const setHasQueuedScreenshotCaption = useCallback((pending: boolean) => {
    hasQueuedCaptionRef.current = pending;
  }, []);
  const [pendingScreenshotPreviewUri, setPendingScreenshotPreviewUri] = useState<
    string | null
  >(null);

  const captureLiveFrameForScreenshot = useCallback(
    () => captureLiveVideoFrame(liveCaptureRef),
    []
  );

  const isLiveVideoReadyForScreenshot = useCallback(
    () => isMediaStreamVideoReady(screenshotLiveStreamRef.current),
    []
  );

  const screenshot = useMeetingScreenshot({
    sessionId: lessonId,
    trainerId: isTrainer ? myId : peerId,
    traineeId: isTrainer ? peerId : myId,
    isTrainer,
    applyAnnotationBurnIn,
    captureLiveFrame: captureLiveFrameForScreenshot,
    isLiveVideoReady: isLiveVideoReadyForScreenshot,
    onUploadRestart: () => setPendingScreenshotKey(null),
    onCaptured: ({ localUri }) => {
      pendingScreenshotPreviewRef.current = localUri;
      setPendingScreenshotPreviewUri(localUri);
      setPendingScreenshotKey(null);
      // The details sheet opens straight away; the title/description can be queued while the
      // upload finishes. The corner chip (MeetingSessionModals) reopens it if it is dismissed.
      setScreenshotDetailsOpen(true);
      pushLocalToast({
        title: "Screenshot captured",
        description: "Add a description to save it to the game plan.",
        type: NOTIFICATION_TYPES.DEFAULT,
      });
    },
    onUploadReady: (imageKey) => {
      setPendingScreenshotKey(imageKey);
    },
    onUploadFailed: (message, meta) => {
      const queuedUri = meta?.localUri || pendingScreenshotPreviewRef.current;
      if (queuedUri) {
        void enqueueScreenshotUpload({
          localUri: queuedUri,
          sessionId: lessonId,
          trainerId: myId,
          traineeId: peerId,
          pendingKey: meta?.pendingKey,
          pendingUrl: meta?.pendingUrl,
        });
      }
      pushLocalToast({
        title: "Upload queued",
        description: __DEV__
          ? `${message} — saved locally; we'll retry when you're back online.`
          : "Saved locally — we'll retry when you're back online.",
        type: NOTIFICATION_TYPES.DEFAULT,
      });
    },
  });

  const captureRecordingFrame = useCallback(
    async (opts?: StageFrameCaptureOpts) => {
      const stageFrame = await screenshot.captureStageFrame(opts);
      if (stageFrame) return stageFrame;
      if (!hasClipStage || inLiveFocus) {
        return captureLiveFrameForScreenshot();
      }
      return null;
    },
    [
      captureLiveFrameForScreenshot,
      hasClipStage,
      inLiveFocus,
      screenshot.captureStageFrame,
    ]
  );

  useScreenshotUploadRetry(isTrainer, {
    sessionId: lessonId,
    onUploaded: (imageKey) => {
      setPendingScreenshotKey(imageKey);
      void screenshot.refreshScreenshots();
    },
  });

  useEffect(() => {
    annotationCaptureContextRef.current = { hasClipStage, inLiveFocus };
  }, [hasClipStage, inLiveFocus]);

  const focusedIsLocal =
    inLiveFocus && String(focusedStreamId) === String(myId);

  useEffect(() => {
    const stream = inLiveFocus
      ? focusedIsLocal
        ? localStream
        : remoteStream
      : isTrainer
        ? remoteStream
        : localStream;
    screenshotLiveStreamRef.current = stream;
    setScreenshotLiveStream(stream);
  }, [inLiveFocus, focusedIsLocal, isTrainer, localStream, remoteStream]);

  const handleTakeScreenshot = useCallback(() => {
    if (hasQueuedCaptionRef.current) {
      pushLocalToast({
        title: "Still saving your last screenshot",
        description: "Give it a moment before capturing another.",
        type: NOTIFICATION_TYPES.DEFAULT,
      });
      return;
    }
    // Live webcam on the big stage wins over clip panes still mounted under the overlay.
    if (
      !prefersLiveScreenshotCapture({
        hasClipStage,
        inLiveFocus,
        clipPaneCount: clipPaneUris.length,
      })
    ) {
      const progressForPane = (paneIndex: 0 | 1) => clipProgresses[paneIndex] ?? 0;
      const paneIndexes = resolveScreenshotClipPanes({
        clipCount: clipPaneUris.length,
        clipFocusIndex,
      });
      const sources = paneIndexes
        .map((paneIndex) => {
          const uri = clipPaneUris[paneIndex];
          if (!uri) return null;
          return {
            uri,
            progressSeconds: progressForPane(paneIndex),
            paneIndex,
            zoom: clipZoomByPane?.[paneIndex]?.zoom,
            panNx: clipZoomByPane?.[paneIndex]?.panNx,
            panNy: clipZoomByPane?.[paneIndex]?.panNy,
            boxW: clipZoomByPane?.[paneIndex]?.boxW,
            boxH: clipZoomByPane?.[paneIndex]?.boxH,
          };
        })
        .filter((s): s is NonNullable<typeof s> => !!s);
      if (sources.length > 0) {
        void screenshot.takeScreenshot(sources);
        return;
      }
    }
    void screenshot.takeScreenshot();
  }, [
    clipFocusIndex,
    clipPaneUris,
    clipProgresses,
    hasClipStage,
    inLiveFocus,
    clipZoomByPane,
    pushLocalToast,
    screenshot,
  ]);

  return {
    burnInHostRef,
    liveCaptureRef,
    screenshotLiveStream,
    screenshot,
    captureRecordingFrame,
    handleTakeScreenshot,
    screenshotSheetOpen,
    setScreenshotSheetOpen,
    screenshotDetailsOpen,
    setScreenshotDetailsOpen,
    pendingScreenshotKey,
    setPendingScreenshotKey,
    pendingScreenshotPreviewUri,
    setPendingScreenshotPreviewUri,
    onScreenshotCaptionQueuedChange: setHasQueuedScreenshotCaption,
    pendingScreenshotPreviewRef,
  };
}

export type MeetingScreenshotGlue = ReturnType<typeof useMeetingScreenshotGlue>;
