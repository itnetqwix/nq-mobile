/**
 * Off-screen compositor fallback: base frame + annotations → view-shot JPEG.
 * Prefer `composeAnnotationBurnInJpeg` (Skia offscreen) — this host is used only
 * when offscreen compose returns null.
 */

import React, {
  useCallback,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from "react";
import { Image, View } from "react-native";
import { captureRef as captureViewToImage } from "react-native-view-shot";

import { meetingTheme } from "../meetingTheme";

import type { AnnotationProjectionOptions } from "../annotationRenderUtils";
import type { RemoteStroke } from "../useDrawingSync";
import { StaticAnnotationCanvas } from "./StaticAnnotationCanvas";

const EXPORT_WIDTH = 1080;
const EXPORT_JPEG_QUALITY = 0.96;
const SKIA_SETTLE_MS = 120;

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
  const captureRefView = useRef<View>(null);
  const [job, setJob] = useState<BurnState | null>(null);
  const resolverRef = useRef<((uri: string | null) => void) | null>(null);
  const imageReadyRef = useRef(false);
  const jobGenRef = useRef(0);

  const finish = useCallback(async (gen: number) => {
    if (gen !== jobGenRef.current) return;
    if (!captureRefView.current) {
      resolverRef.current?.(null);
      resolverRef.current = null;
      setJob(null);
      return;
    }
    // Skia paints a frame after Image onLoad — wait past one vsync.
    await delay(SKIA_SETTLE_MS);
    if (gen !== jobGenRef.current) return;
    try {
      const uri = await captureViewToImage(captureRefView, {
        format: "jpg",
        quality: EXPORT_JPEG_QUALITY,
        result: "tmpfile",
        width: EXPORT_WIDTH,
      });
      if (gen === jobGenRef.current) resolverRef.current?.(uri);
    } catch {
      if (gen === jobGenRef.current) resolverRef.current?.(null);
    } finally {
      if (gen === jobGenRef.current) {
        resolverRef.current = null;
        setJob(null);
        imageReadyRef.current = false;
      }
    }
  }, []);

  const tryFinish = useCallback(() => {
    if (!job || !imageReadyRef.current) return;
    void finish(jobGenRef.current);
  }, [finish, job]);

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
          setJob({ baseUri, strokes, canvasSize, projection, height });
          // Safety timeout if Image never fires onLoadEnd (cached URI edge cases).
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
        left: -5000,
        top: 0,
        width: EXPORT_WIDTH,
        height: job.height,
        backgroundColor: meetingTheme.clipStage,
      }}
    >
      <Image
        source={{ uri: job.baseUri }}
        style={{
          width: EXPORT_WIDTH,
          height: job.height,
          backgroundColor: meetingTheme.clipStage,
        }}
        resizeMode={job.projection?.contentFit === "contain" ? "contain" : "cover"}
        onLoadEnd={() => {
          imageReadyRef.current = true;
          tryFinish();
        }}
        onError={() => {
          resolverRef.current?.(null);
          resolverRef.current = null;
          setJob(null);
        }}
      />
      <StaticAnnotationCanvas
        strokes={job.strokes}
        sourceCanvasSize={job.canvasSize}
        width={EXPORT_WIDTH}
        height={job.height}
        projection={job.projection}
      />
    </View>
  );
}
