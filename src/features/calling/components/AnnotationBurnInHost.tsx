/**
 * Off-screen compositor fallback: base frame → view-shot, then Skia burn-in.
 * Never view-shots a Skia Canvas (JPEG treats transparent Skia as black).
 */

import React, {
  useCallback,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from "react";
import { Image, View, type ViewInstance } from "react-native";
import { captureRef as captureViewToImage } from "react-native-view-shot";

import { composeAnnotationBurnInJpeg } from "../annotationBurnInCompose";
import type { AnnotationProjectionOptions } from "../annotationRenderUtils";
import type { RemoteStroke } from "../useDrawingSync";
import {
  SCREENSHOT_CAPTURE_MAX_WIDTH,
  SCREENSHOT_JPEG_QUALITY,
} from "../screenshotCaptureBudgets";

const EXPORT_WIDTH = SCREENSHOT_CAPTURE_MAX_WIDTH;
const EXPORT_JPEG_QUALITY = SCREENSHOT_JPEG_QUALITY;
const IMAGE_SETTLE_MS = 80;

export type AnnotationBurnInHostHandle = {
  composite: (
    baseUri: string,
    strokes: RemoteStroke[],
    canvasSize: { width: number; height: number },
    projection?: AnnotationProjectionOptions
  ) => Promise<string | null>;
};

type BurnState = {
  baseUri: string;
  strokes: RemoteStroke[];
  canvasSize: { width: number; height: number };
  projection?: AnnotationProjectionOptions;
  height: number;
};

type Props = {
  ref?: Ref<AnnotationBurnInHostHandle>;
};

function delay(ms: number) {
  return new Promise<void>((r) => setTimeout(r, ms));
}

/** React 19: ref is a normal prop — avoids forwardRef arity warnings. */
export function AnnotationBurnInHost({ ref }: Props) {
  const captureRefView = useRef<ViewInstance>(null);
  const [job, setJob] = useState<BurnState | null>(null);
  const jobRef = useRef<BurnState | null>(null);
  const resolverRef = useRef<((uri: string | null) => void) | null>(null);
  const imageReadyRef = useRef(false);
  const jobGenRef = useRef(0);

  const finish = useCallback(async (gen: number) => {
    if (gen !== jobGenRef.current) return;
    const current = jobRef.current;
    if (!captureRefView.current || !current) {
      resolverRef.current?.(null);
      resolverRef.current = null;
      jobRef.current = null;
      setJob(null);
      return;
    }
    await delay(IMAGE_SETTLE_MS);
    if (gen !== jobGenRef.current) return;
    try {
      const baseShot = await captureViewToImage(captureRefView, {
        format: "jpg",
        quality: EXPORT_JPEG_QUALITY,
        result: "tmpfile",
        width: EXPORT_WIDTH,
      });
      if (gen !== jobGenRef.current) return;
      const burned = await composeAnnotationBurnInJpeg({
        baseUri: baseShot,
        strokes: current.strokes,
        canvasSize: current.canvasSize,
        projection: current.projection,
      });
      resolverRef.current?.(burned ?? baseShot);
    } catch {
      if (gen === jobGenRef.current) resolverRef.current?.(null);
    } finally {
      if (gen === jobGenRef.current) {
        resolverRef.current = null;
        jobRef.current = null;
        setJob(null);
        imageReadyRef.current = false;
      }
    }
  }, []);

  const tryFinish = useCallback(() => {
    if (!jobRef.current || !imageReadyRef.current) return;
    void finish(jobGenRef.current);
  }, [finish]);

  useImperativeHandle(
    ref,
    () => ({
      composite: (baseUri, strokes, canvasSize, projection) =>
        new Promise<string | null>((resolve) => {
          if (!strokes.length || canvasSize.width < 2 || canvasSize.height < 2) {
            resolve(null);
            return;
          }
          const gen = ++jobGenRef.current;
          resolverRef.current = resolve;
          imageReadyRef.current = false;
          const aspect = canvasSize.height / canvasSize.width;
          const height = Math.max(1, Math.round(EXPORT_WIDTH * aspect));
          const next: BurnState = {
            baseUri,
            strokes,
            canvasSize,
            projection,
            height,
          };
          jobRef.current = next;
          setJob(next);
          void delay(800).then(() => {
            if (gen !== jobGenRef.current || !resolverRef.current) return;
            if (!imageReadyRef.current) {
              imageReadyRef.current = true;
              void finish(gen);
            }
          });
        }),
    }),
    [finish]
  );

  if (!job) return null;

  return (
    <View
      ref={captureRefView}
      collapsable={false}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: EXPORT_WIDTH,
        height: job.height,
        backgroundColor: "#ffffff",
        opacity: 0.02,
        zIndex: -1,
      }}
      pointerEvents="none"
    >
      <Image
        source={{ uri: job.baseUri }}
        style={{
          width: EXPORT_WIDTH,
          height: job.height,
          backgroundColor: "#ffffff",
        }}
        resizeMode={job.projection?.contentFit === "contain" ? "contain" : "cover"}
        onLoadEnd={() => {
          imageReadyRef.current = true;
          tryFinish();
        }}
        onError={() => {
          resolverRef.current?.(null);
          resolverRef.current = null;
          jobRef.current = null;
          setJob(null);
        }}
      />
    </View>
  );
}
