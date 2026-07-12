/**
 * CPU/GPU offscreen burn-in — draws the base frame + annotations without view-shot.
 * Avoids Skia layers being dropped by react-native-view-shot on iOS.
 */

import {
  ImageFormat,
  PaintStyle,
  Skia,
  matchFont,
} from "@shopify/react-native-skia";
import * as FileSystem from "expo-file-system/legacy";

import {
  projectStrokesForTarget,
  remoteStrokePath,
  type AnnotationProjectionOptions,
} from "./annotationRenderUtils";
import type { RemoteStroke } from "./useDrawingSync";

const EXPORT_WIDTH = 1080;
const JPEG_QUALITY = 92;

function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof globalThis.btoa === "function") {
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return globalThis.btoa(binary);
  }
  // Hermes / RN without btoa — use Buffer if present
  const Buf = (globalThis as { Buffer?: { from: (b: Uint8Array) => { toString: (e: string) => string } } }).Buffer;
  if (Buf) return Buf.from(bytes).toString("base64");
  throw new Error("No base64 encoder available");
}

export async function composeAnnotationBurnInJpeg(args: {
  baseUri: string;
  strokes: RemoteStroke[];
  canvasSize: { width: number; height: number };
  projection?: AnnotationProjectionOptions;
}): Promise<string | null> {
  const { baseUri, strokes, canvasSize, projection } = args;
  if (!strokes.length || canvasSize.width < 2 || canvasSize.height < 2) return null;

  const aspect = canvasSize.height / canvasSize.width;
  const width = EXPORT_WIDTH;
  const height = Math.max(1, Math.round(EXPORT_WIDTH * aspect));
  const target = { width, height };

  const scaled = projection
    ? projectStrokesForTarget(strokes, canvasSize, target, projection)
    : strokes;

  try {
    const data = await Skia.Data.fromURI(baseUri);
    const baseImage = Skia.Image.MakeImageFromEncoded(data);
    if (!baseImage) return null;

    const surface =
      Skia.Surface.MakeOffscreen(width, height) ?? Skia.Surface.Make(width, height);
    if (!surface) return null;

    const canvas = surface.getCanvas();
    // Neutral stage — never the dark meeting chrome (#0a0a12).
    canvas.clear(Skia.Color("#FFFFFF"));

    const src = {
      x: 0,
      y: 0,
      width: baseImage.width(),
      height: baseImage.height(),
    };
    const fit = projection?.contentFit ?? "contain";
    let dst = { x: 0, y: 0, width, height };
    if (fit === "contain" && src.width > 0 && src.height > 0) {
      const scale = Math.min(width / src.width, height / src.height);
      const dw = src.width * scale;
      const dh = src.height * scale;
      dst = {
        x: (width - dw) / 2,
        y: (height - dh) / 2,
        width: dw,
        height: dh,
      };
    }
    const imagePaint = Skia.Paint();
    canvas.drawImageRect(baseImage, src, dst, imagePaint);

    for (const stroke of scaled) {
      if (stroke.kind === "text" && stroke.text) {
        const p = stroke.points[0];
        if (!p) continue;
        const font = matchFont({ fontSize: Math.max(14, Math.round(width / 40)) });
        if (!font) continue;
        const paint = Skia.Paint();
        paint.setColor(Skia.Color(stroke.color));
        canvas.drawText(stroke.text, p.x, p.y, paint, font);
        continue;
      }
      const path = remoteStrokePath(stroke);
      const paint = Skia.Paint();
      paint.setStyle(PaintStyle.Stroke);
      paint.setStrokeWidth(stroke.width);
      paint.setColor(Skia.Color(stroke.color));
      paint.setAntiAlias(true);
      canvas.drawPath(path, paint);
    }

    const snapshot = surface.makeImageSnapshot();
    const encoded = snapshot.encodeToBytes(ImageFormat.JPEG, JPEG_QUALITY);
    if (!encoded?.length) return null;

    const outUri = `${FileSystem.cacheDirectory}nq-burn-${Date.now()}.jpg`;
    await FileSystem.writeAsStringAsync(outUri, uint8ToBase64(encoded), {
      encoding: FileSystem.EncodingType.Base64,
    });
    return outUri;
  } catch (e) {
    if (__DEV__) console.warn("[meeting] skia burn-in failed", e);
    return null;
  }
}
