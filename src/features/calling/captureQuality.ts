/**
 * Reject blank/black screenshot captures (common with off-screen RTCView / stage view-shot).
 */

import { ImageFormat, Skia } from "@shopify/react-native-skia";

import {
  isNearlyBlankLuminance,
  meanLuminanceFromRgba,
} from "./captureQualityMath";

export {
  BLANK_CAPTURE_MAX_MEAN_LUMA,
  isNearlyBlankLuminance,
  meanLuminanceFromRgba,
} from "./captureQualityMath";

/** True when the JPEG is missing or almost entirely black. */
export async function isNearlyBlankCapture(uri: string | null | undefined): Promise<boolean> {
  if (!uri) return true;
  try {
    const data = await Skia.Data.fromURI(uri);
    const image = Skia.Image.MakeImageFromEncoded(data);
    if (!image) return true;

    const w = Math.min(48, image.width());
    const h = Math.min(48, image.height());
    if (w < 2 || h < 2) return true;

    const surface = Skia.Surface.MakeOffscreen(w, h) ?? Skia.Surface.Make(w, h);
    if (!surface) return false;

    const canvas = surface.getCanvas();
    canvas.clear(Skia.Color("#FFFFFF"));
    canvas.drawImageRect(
      image,
      { x: 0, y: 0, width: image.width(), height: image.height() },
      { x: 0, y: 0, width: w, height: h },
      Skia.Paint()
    );
    const snap = surface.makeImageSnapshot();
    const pixels = snap.readPixels(0, 0, snap.getImageInfo());
    if (!pixels || pixels.length < 4) {
      const encoded = snap.encodeToBytes(ImageFormat.JPEG, 50);
      return !encoded || encoded.length < 1200;
    }
    const mean = meanLuminanceFromRgba(pixels);
    return isNearlyBlankLuminance(mean);
  } catch (e) {
    if (__DEV__) console.warn("[screenshot] blank-check failed", e);
    return false;
  }
}

/** Return uri only when it passes the blank check. */
export async function acceptNonBlankCapture(
  uri: string | null | undefined
): Promise<string | null> {
  if (!uri) return null;
  if (await isNearlyBlankCapture(uri)) {
    if (__DEV__) console.warn("[screenshot] rejected blank/black capture");
    return null;
  }
  return uri;
}
