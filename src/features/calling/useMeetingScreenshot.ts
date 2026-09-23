import { useCallback, useRef, useState, type RefObject } from "react";
import { Alert, Dimensions, PixelRatio, Platform, View } from "react-native";
import { captureRef } from "react-native-view-shot";
import * as FileSystem from "expo-file-system/legacy";
import { withLessonCaptureInsecure } from "netqwix-meeting-native";
import { putFileToPresignedUrl } from "../../lib/presignedPut";
import {
  extractPresignedPutUrl,
  resolvePresignedObjectKey,
} from "../../lib/http/extractPresignedUrl";

import {
  captureClipFrameUri,
  captureClipFrames,
  cropFrameToZoomPan,
} from "./captureClipScreenshot";
import { acceptNonBlankCapture } from "./captureQuality";
import { composeSideBySideFrames } from "./composeSideBySideFrames";
import { normalizeReportImageKeys } from "./reportDataUtils";
import {
  SCREENSHOT_CAPTURE_MAX_WIDTH,
  SCREENSHOT_COMPOSITE_LAYOUT_DELAY_MS,
  SCREENSHOT_JPEG_QUALITY,
} from "./screenshotCaptureBudgets";
import { requestScreenshotUpload, fetchSessionReport } from "./meetingReportApi";

export type ScreenshotCaptureSource = {
  uri: string;
  progressSeconds: number;
  /** Dual-clip pane this frame belongs to (for per-pane annotation burn-in). */
  paneIndex?: 0 | 1;
  zoom?: number;
  panNx?: number;
  panNy?: number;
  /** Player box CSS/layout px — letterboxed zoom crop needs this, not native aspect. */
  boxW?: number;
  boxH?: number;
};

export type ScreenshotCapturedPayload = {
  localUri: string;
  /** Set when S3 upload finishes (may arrive after modal opens). */
  imageKey: string | null;
};

export type CaptureStage = "idle" | "capturing";

export type StageFrameCaptureOpts = {
  width?: number;
  height?: number;
  quality?: number;
};

type Args = {
  sessionId: string;
  trainerId: string;
  traineeId: string;
  isTrainer: boolean;
  onCaptured?: (payload: ScreenshotCapturedPayload) => void;
  /** Called when background upload completes so UI can enable Save. */
  onUploadReady?: (imageKey: string) => void;
  onUploadFailed?: (
    message: string,
    meta?: { localUri: string; pendingKey?: string; pendingUrl?: string }
  ) => void;
  /**
   * Burn annotations onto a capture.
   * Pass `paneIndex` for dual-clip frames so UV maps to that clip only
   * (never burn both panes onto a stacked composite).
   */
  applyAnnotationBurnIn?: (
    localUri: string,
    paneIndex?: 0 | 1 | null
  ) => Promise<string | null>;
  /** Dedicated off-screen RTCView capture (live lesson, no clips). */
  captureLiveFrame?: () => Promise<string | null>;
  isLiveVideoReady?: () => boolean;
  /** Fired when a new upload starts (e.g. after crop replaces the file). */
  onUploadRestart?: () => void;
};

const CAPTURE_SETTLE_MS = 16;
const COMPOSITE_LAYOUT_DELAY_MS = SCREENSHOT_COMPOSITE_LAYOUT_DELAY_MS;
const MIN_CAPTURE_BYTES = 6_000;
const UPLOAD_MIME = "image/jpeg";
const CAPTURE_JPEG_QUALITY = SCREENSHOT_JPEG_QUALITY;
const SCREEN_CAPTURE_WIDTH = Math.min(
  SCREENSHOT_CAPTURE_MAX_WIDTH,
  Math.round(Dimensions.get("window").width * PixelRatio.get())
);

function delay(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

export function useMeetingScreenshot({
  sessionId,
  trainerId,
  traineeId,
  isTrainer,
  onCaptured,
  onUploadReady,
  onUploadFailed,
  applyAnnotationBurnIn,
  captureLiveFrame,
  isLiveVideoReady,
  onUploadRestart,
}: Args) {
  const captureTargetRef = useRef<View>(null);
  const compositeHostRef = useRef<View>(null);
  const pendingPreviewUriRef = useRef<string | null>(null);
  const uploadGenerationRef = useRef(0);
  const [capturing, setCapturing] = useState(false);
  const [captureStage, setCaptureStage] = useState<CaptureStage>("idle");
  const [captureCount, setCaptureCount] = useState(0);
  const [screenshotKeys, setScreenshotKeys] = useState<string[]>([]);
  const [compositeFrameUris, setCompositeFrameUris] = useState<string[]>([]);

  const disposePendingPreview = useCallback(async () => {
    const uri = pendingPreviewUriRef.current;
    pendingPreviewUriRef.current = null;
    if (!uri) return;
    try {
      const normalized = uri.split("?")[0];
      const info = await FileSystem.getInfoAsync(normalized);
      if (info.exists) {
        await FileSystem.deleteAsync(normalized, { idempotent: true });
      }
    } catch {
      /** best-effort */
    }
  }, []);

  const refreshScreenshots = useCallback(async () => {
    try {
      const res = await fetchSessionReport({
        sessions: sessionId,
        trainer: trainerId,
        trainee: traineeId,
      });
      const data = res?.data ?? res;
      setScreenshotKeys(normalizeReportImageKeys(data?.reportData));
    } catch {
      /** keep local list */
    }
  }, [sessionId, traineeId, trainerId]);

  const tryViewShot = useCallback(
    async (ref: RefObject<View | null>, extra?: Record<string, unknown>) => {
      if (!ref.current) return null;
      return withLessonCaptureInsecure(async () => {
        try {
          const captureWidth =
            typeof extra?.width === "number" && extra.width > 0
              ? Math.round(extra.width)
              : SCREEN_CAPTURE_WIDTH;
          const captureQuality =
            typeof extra?.quality === "number" && extra.quality > 0
              ? extra.quality
              : CAPTURE_JPEG_QUALITY;
          const captureOptions: Record<string, unknown> = {
            format: "jpg",
            quality: captureQuality,
            result: "tmpfile",
            width: captureWidth,
          };
          if (typeof extra?.height === "number" && extra.height > 0) {
            captureOptions.height = Math.round(extra.height);
          }
          const { width: _w, height: _h, quality: _q, ...restExtra } = extra ?? {};
          const uri = await captureRef(ref, {
            ...restExtra,
            ...captureOptions,
          });
          const normalized = uri.split("?")[0];
          const info = await FileSystem.getInfoAsync(normalized);
          if (info.exists && "size" in info && typeof info.size === "number") {
            if (info.size >= MIN_CAPTURE_BYTES) return uri;
          }
        } catch (e) {
          if (__DEV__) console.warn("[meeting] view-shot capture failed", e);
        }
        return null;
      });
    },
    []
  );

  const captureViewShot = useCallback(
    async (ref: RefObject<View | null>, extra?: Record<string, unknown>) => {
      const strategies =
        Platform.OS === "ios"
          ? [{ snapshotContent: "texture" as const }, { snapshotContent: "renderInContext" as const }, {}]
          : [{}, { snapshotContent: "texture" as const }];
      for (const strategy of strategies) {
        const uri = await tryViewShot(ref, { ...strategy, ...extra });
        if (uri) return uri;
      }
      return null;
    },
    [tryViewShot]
  );

  const framesReadyPromiseRef = useRef<{
    resolve: () => void;
    promise: Promise<void>;
  } | null>(null);

  const onCompositeFramesReady = useCallback(() => {
    framesReadyPromiseRef.current?.resolve();
  }, []);

  const captureCompositeFromFrames = useCallback(
    async (frameUris: string[]): Promise<string | null> => {
      if (frameUris.length < 2) return frameUris[0] ?? null;
      // Skia side-by-side (aspect-preserving) — keeps per-pane burn-in aligned.
      // Falls back to the near-invisible Image host if Skia compose fails.
      const skia = await composeSideBySideFrames(frameUris);
      const skiaOk = await acceptNonBlankCapture(skia);
      if (skiaOk) return skiaOk;

      let resolveReady!: () => void;
      const readyPromise = new Promise<void>((resolve) => {
        resolveReady = resolve;
      });
      framesReadyPromiseRef.current = { resolve: resolveReady, promise: readyPromise };
      setCompositeFrameUris(frameUris.slice(0, 2));
      await Promise.race([
        readyPromise,
        delay(COMPOSITE_LAYOUT_DELAY_MS).then(() => undefined),
      ]);
      await delay(40);
      const raw = await withLessonCaptureInsecure(() =>
        captureRef(compositeHostRef, {
          format: "jpg",
          quality: CAPTURE_JPEG_QUALITY,
          result: "tmpfile",
          width: SCREENSHOT_CAPTURE_MAX_WIDTH,
        })
      );
      setCompositeFrameUris([]);
      framesReadyPromiseRef.current = null;
      return acceptNonBlankCapture(raw);
    },
    []
  );

  const captureFromClipSources = useCallback(
    async (sources: ScreenshotCaptureSource[]) => {
      const valid = sources.filter((s) => !!s.uri);
      if (!valid.length) return null;

      const frames = await captureClipFrames(valid);
      const acceptedFrames: string[] = [];
      for (const frame of frames) {
        const ok = await acceptNonBlankCapture(frame);
        if (ok) acceptedFrames.push(ok);
      }

      // Burn each pane onto its own frame before stacking — UV is per-clip content.
      const burnPane = async (uri: string, index: number) => {
        if (!applyAnnotationBurnIn) return uri;
        const pane =
          valid[index]?.paneIndex === 0 || valid[index]?.paneIndex === 1
            ? valid[index]!.paneIndex
            : ((index === 0 ? 0 : 1) as 0 | 1);
        try {
          const burned = await applyAnnotationBurnIn(uri, pane);
          const ok = await acceptNonBlankCapture(burned);
          return ok ?? uri;
        } catch (e) {
          if (__DEV__) console.warn("[meeting] pane burn-in failed", e);
          return uri;
        }
      };

      const applyZoom = async (uri: string, index: number) => {
        const src = valid[index];
        const zoom = src?.zoom ?? 1;
        if (!(zoom > 1.001)) return uri;
        const cropped = await cropFrameToZoomPan(
          uri,
          zoom,
          src?.panNx ?? 0,
          src?.panNy ?? 0,
          src?.boxW,
          src?.boxH
        );
        return cropped ?? uri;
      };

      if (acceptedFrames.length >= 2) {
        const [pane0, pane1] = await Promise.all([
          burnPane(acceptedFrames[0]!, 0),
          burnPane(acceptedFrames[1]!, 1),
        ]);
        const [burned0, burned1] = await Promise.all([
          applyZoom(pane0, 0),
          applyZoom(pane1, 1),
        ]);
        const composite = await captureCompositeFromFrames([burned0, burned1]);
        return acceptNonBlankCapture(composite);
      }
      if (acceptedFrames.length === 1) {
        return applyZoom(await burnPane(acceptedFrames[0]!, 0), 0);
      }

      for (let i = 0; i < valid.length; i++) {
        const src = valid[i]!;
        const frame = await captureClipFrameUri(src.uri, src.progressSeconds);
        const ok = await acceptNonBlankCapture(frame);
        if (ok) return applyZoom(await burnPane(ok, i), i);
      }
      return null;
    },
    [applyAnnotationBurnIn, captureCompositeFromFrames]
  );

  const runBackgroundUpload = useCallback(
    (localUri: string, presignPromise: Promise<unknown>, generation: number) => {
      void (async () => {
        let pendingKey: string | undefined;
        let pendingUrl: string | undefined;
        try {
          const presignBody = await presignPromise;
          if (uploadGenerationRef.current !== generation) return;
          pendingUrl = extractPresignedPutUrl(presignBody) || undefined;
          if (!pendingUrl) {
            throw new Error("No upload URL returned");
          }
          pendingKey =
            resolvePresignedObjectKey(presignBody, pendingUrl) || undefined;
          await putFileToPresignedUrl(pendingUrl, localUri, UPLOAD_MIME);
          if (uploadGenerationRef.current !== generation) return;
          const imageKey = pendingKey || `file-${Date.now()}.jpg`;
          setCaptureCount((n) => n + 1);
          setScreenshotKeys((prev) => [...new Set([...prev, imageKey])]);
          onUploadReady?.(imageKey);
        } catch (e: unknown) {
          if (uploadGenerationRef.current !== generation) return;
          const msg =
            e instanceof Error ? e.message : "Could not upload screenshot.";
          onUploadFailed?.(msg, { localUri, pendingKey, pendingUrl });
          if (__DEV__) console.warn("[meeting] screenshot upload failed", e);
        }
      })();
    },
    [onUploadFailed, onUploadReady]
  );

  const takeScreenshot = useCallback(
    async (clipSourcesExplicit?: ScreenshotCaptureSource[]) => {
      if (!isTrainer) return;
      setCapturing(true);
      setCaptureStage("capturing");
      const generation = ++uploadGenerationRef.current;

      const presignPromise = requestScreenshotUpload({
        sessions: sessionId,
        trainer: trainerId,
        trainee: traineeId,
      });

      try {
        await delay(CAPTURE_SETTLE_MS);

        const clipSources =
          clipSourcesExplicit && clipSourcesExplicit.length > 0
            ? clipSourcesExplicit
            : undefined;

        let localUri: string | null = null;
        /** Stage view-shot already shows both panes — skip per-pane thumbnail path. */
        let usedVisibleStageShot = false;

        if (clipSources?.length) {
          // Fast path (web-like): snapshot the on-screen stage when VideoView
          // captures cleanly. Falls through on black frames.
          const stageShot = await acceptNonBlankCapture(
            await captureViewShot(captureTargetRef)
          );
          if (stageShot) {
            localUri = stageShot;
            usedVisibleStageShot = true;
          } else {
            localUri = await captureFromClipSources(clipSources);
          }
        }

        if (!localUri && captureLiveFrame && isLiveVideoReady?.()) {
          localUri = await acceptNonBlankCapture(await captureLiveFrame());
        }

        // Never fall back to the dark meeting stage / Skia overlay — that yields black JPEGs.

        if (!localUri) {
          throw new Error(
            clipSources?.length
              ? "Could not capture this clip frame. Wait for the clip to load and try again."
              : "Could not capture the live video frame. Make sure the camera feed is visible and try again."
          );
        }

        // Clip thumbnail path burns per-pane inside captureFromClipSources.
        // Stage shot / live still need burn-in (Skia rarely appears in view-shot).
        if ((!clipSources?.length || usedVisibleStageShot) && applyAnnotationBurnIn) {
          try {
            const burned = await applyAnnotationBurnIn(localUri, null);
            const ok = await acceptNonBlankCapture(burned);
            if (ok) localUri = ok;
          } catch (e) {
            if (__DEV__) console.warn("[meeting] annotation burn-in failed", e);
          }
        }

        pendingPreviewUriRef.current = localUri;

        /** Frame is ready — hide blocker and open details while S3 upload runs. */
        setCapturing(false);
        setCaptureStage("idle");
        onCaptured?.({ localUri, imageKey: null });

        runBackgroundUpload(localUri, presignPromise, generation);
      } catch (e: unknown) {
        uploadGenerationRef.current += 1;
        await disposePendingPreview();
        setCompositeFrameUris([]);
        const msg = e instanceof Error ? e.message : "Could not save screenshot.";
        if (__DEV__) console.warn("[meeting] screenshot failed", e);
        Alert.alert("Screenshot failed", msg);
        setCapturing(false);
        setCaptureStage("idle");
      }
    },
    [
      captureFromClipSources,
      captureLiveFrame,
      captureViewShot,
      isLiveVideoReady,
      disposePendingPreview,
      isTrainer,
      onCaptured,
      applyAnnotationBurnIn,
      runBackgroundUpload,
      sessionId,
      traineeId,
      trainerId,
    ]
  );

  const captureStageFrame = useCallback(async (opts?: StageFrameCaptureOpts) => {
    const extra: Record<string, unknown> = {};
    if (opts?.width) extra.width = opts.width;
    if (opts?.height) extra.height = opts.height;
    if (opts?.quality) extra.quality = opts.quality;
    return captureViewShot(
      captureTargetRef,
      Object.keys(extra).length ? extra : undefined
    );
  }, [captureViewShot]);

  const replacePendingUpload = useCallback(
    async (newLocalUri: string) => {
      const generation = ++uploadGenerationRef.current;
      pendingPreviewUriRef.current = newLocalUri;
      onUploadRestart?.();
      const presignPromise = requestScreenshotUpload({
        sessions: sessionId,
        trainer: trainerId,
        trainee: traineeId,
      });
      runBackgroundUpload(newLocalUri, presignPromise, generation);
    },
    [
      onUploadRestart,
      runBackgroundUpload,
      sessionId,
      traineeId,
      trainerId,
    ]
  );

  const hydrateScreenshotKeys = useCallback((keys: string[] | undefined) => {
    if (!Array.isArray(keys) || keys.length === 0) return;
    setScreenshotKeys((prev) => {
      const merged = [...prev];
      for (const k of keys) {
        const key = String(k);
        if (key && !merged.includes(key)) merged.push(key);
      }
      return merged;
    });
  }, []);

  return {
    captureTargetRef,
    compositeHostRef,
    compositeFrameUris,
    onCompositeFramesReady,
    takeScreenshot,
    capturing,
    captureStage,
    captureCount,
    screenshotKeys,
    refreshScreenshots,
    disposePendingPreview,
    hasCaptures: captureCount > 0 || screenshotKeys.length > 0,
    captureStageFrame,
    replacePendingUpload,
    hydrateScreenshotKeys,
  };
};
