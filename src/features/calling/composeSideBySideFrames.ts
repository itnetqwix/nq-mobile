/**
 * Side-by-side dual-clip composite (PDF + preview ready).
 * Matches web `composeSideBySideFrames` — preserves each pane's aspect (no cover crop)
 * so per-pane burn-in annotations stay locked to the clip pixels.
 */

import { ImageFormat, Skia } from "@shopify/react-native-skia";
import * as FileSystem from "expo-file-system/legacy";
import { SCREENSHOT_JPEG_QUALITY } from "./screenshotCaptureBudgets";

const JPEG_QUALITY = Math.round(SCREENSHOT_JPEG_QUALITY * 100);
const GAP = 3;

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

export async function composeSideBySideFrames(
  frameUris: string[]
): Promise<string | null> {
  if (frameUris.length < 2) return frameUris[0] ?? null;

  try {
    const images = [];
    for (const uri of frameUris.slice(0, 2)) {
      const data = await Skia.Data.fromURI(uri);
      const img = Skia.Image.MakeImageFromEncoded(data);
      if (!img || img.width() < 1 || img.height() < 1) return null;
      images.push(img);
    }

    const height = Math.max(...images.map((im) => im.height()));
    const widths = images.map((im) => (im.width() * height) / im.height());
    const width = Math.max(
      1,
      Math.round(widths.reduce((sum, w) => sum + w, 0) + GAP * (images.length - 1))
    );
    const outH = Math.max(1, Math.round(height));

    const surface =
      Skia.Surface.MakeOffscreen(width, outH) ?? Skia.Surface.Make(width, outH);
    if (!surface) return null;

    const canvas = surface.getCanvas();
    canvas.clear(Skia.Color("#000000"));

    let x = 0;
    images.forEach((im, idx) => {
      const w = widths[idx]!;
      canvas.drawImageRect(
        im,
        { x: 0, y: 0, width: im.width(), height: im.height() },
        { x, y: 0, width: w, height: outH },
        Skia.Paint()
      );
      x += w + GAP;
    });

    const snapshot = surface.makeImageSnapshot();
    const encoded = snapshot.encodeToBytes(ImageFormat.JPEG, JPEG_QUALITY);
    if (!encoded?.length) return null;

    const outUri = `${FileSystem.cacheDirectory}nq-side-by-side-${Date.now()}.jpg`;
    await FileSystem.writeAsStringAsync(outUri, uint8ToBase64(encoded), {
      encoding: FileSystem.EncodingType.Base64,
    });
    return outUri;
  } catch (e) {
    if (__DEV__) console.warn("[meeting] side-by-side compose failed", e);
    return null;
  }
}
