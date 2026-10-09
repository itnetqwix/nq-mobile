/**
 * CPU/GPU offscreen burn-in — draws the base frame + annotations without view-shot.
 * Avoids Skia layers being dropped by react-native-view-shot on iOS.
 *
 * Critical: the capture JPEG is the raw media frame. Annotation UVs are relative to the
 * on-screen media content box. We fill the image edge-to-edge and map UV → image pixels
 * (never letterbox the JPEG under absolute layer coords — that put strokes at random offsets).
 */

import {
  ImageFormat,
  PaintStyle,
  Skia,
  matchFont,
} from "@shopify/react-native-skia";
import * as FileSystem from "expo-file-system/legacy";

import { mapStrokesToImagePixels, type BurnInBaseFit } from "./annotationBurnInMap";
import {
  projectStrokesForTarget,
  remoteStrokePath,
  type AnnotationProjectionOptions,
} from "./annotationRenderUtils";
import type { RemoteStroke } from "./useDrawingSync";

export { mapStrokesToImagePixels, strokeLooksLikeUv } from "./annotationBurnInMap";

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
  const Buf = (
    globalThis as {
      Buffer?: { from: (b: Uint8Array) => { toString: (e: string) => string } };
    }
  ).Buffer;
  if (Buf) return Buf.from(bytes).toString("base64");
  throw new Error("No base64 encoder available");
}

export async function composeAnnotationBurnInJpeg(args: {
  baseUri: string;
  strokes: RemoteStroke[];
  canvasSize: { width: number; height: number };
  projection?: AnnotationProjectionOptions;
  /** "cover" for the live capture host (cover-cropped stream); "frame" for full clip frames. */
  baseFit?: BurnInBaseFit;
}): Promise<string | null> {
  const { baseUri, strokes, canvasSize, projection, baseFit } = args;
  if (!strokes.length || canvasSize.width < 2 || canvasSize.height < 2) return null;

  try {
    const data = await Skia.Data.fromURI(baseUri);
    const baseImage = Skia.Image.MakeImageFromEncoded(data);
    if (!baseImage) return null;

    const imgW = baseImage.width();
    const imgH = baseImage.height();
    if (imgW < 1 || imgH < 1) return null;

    // Export matches the capture pixel aspect (not the on-screen layer aspect).
    const width = EXPORT_WIDTH;
    const height = Math.max(1, Math.round(EXPORT_WIDTH * (imgH / imgW)));
    const imageSize = { width, height };

    const surface =
      Skia.Surface.MakeOffscreen(width, height) ?? Skia.Surface.Make(width, height);
    if (!surface) return null;

    const canvas = surface.getCanvas();
    canvas.clear(Skia.Color("#FFFFFF"));

    const src = { x: 0, y: 0, width: imgW, height: imgH };
    const dst = { x: 0, y: 0, width, height };
    canvas.drawImageRect(baseImage, src, dst, Skia.Paint());

    const scaled = projection
      ? projectStrokesForTarget(strokes, canvasSize, imageSize, {
          ...projection,
          contentFit: projection.contentFit ?? "cover",
        })
      : mapStrokesToImagePixels(strokes, canvasSize, imageSize, { baseFit });

    for (const stroke of scaled) {
      if ((stroke.kind === "text" || stroke.text) && stroke.text) {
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
