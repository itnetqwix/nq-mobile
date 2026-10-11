import * as VideoThumbnails from "expo-video-thumbnails";
import { ImageFormat, Skia } from "@shopify/react-native-skia";
import * as FileSystem from "expo-file-system/legacy";
import { visibleContainZoomCrop } from "./clipZoomPanUtils";
import {
  SCREENSHOT_CAPTURE_MAX_WIDTH,
  SCREENSHOT_JPEG_QUALITY,
  fitScreenshotDimensions,
  THUMBNAIL_RETRY_TIMEOUT_MS,
  THUMBNAIL_TIMEOUT_MS,
} from "./screenshotCaptureBudgets";

export { THUMBNAIL_RETRY_TIMEOUT_MS, THUMBNAIL_TIMEOUT_MS } from "./screenshotCaptureBudgets";

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

/** Frame grab at playback position (seconds) for screenshot upload. */
export async function captureClipFrameUri(
  videoUri: string,
  progressSeconds: number
): Promise<string | null> {
  const ms = Math.max(0, Math.floor(progressSeconds * 1000));
  const attempt = async (timeoutMs: number) => {
    try {
      const result = await withTimeout(
        VideoThumbnails.getThumbnailAsync(videoUri, {
          time: ms,
          quality: SCREENSHOT_JPEG_QUALITY,
        }),
        timeoutMs
      );
      return result?.uri ?? null;
    } catch (e) {
      if (__DEV__) console.warn("[screenshot] thumbnail failed", e);
      return null;
    }
  };

  const first = await attempt(THUMBNAIL_TIMEOUT_MS);
  if (first) return first;
  return attempt(THUMBNAIL_RETRY_TIMEOUT_MS);
}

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

/** Crop a full-frame thumbnail to the on-screen zoom/pan window. */
export async function cropFrameToZoomPan(
  uri: string,
  zoom: number,
  panNx = 0,
  panNy = 0,
  boxW?: number,
  boxH?: number
): Promise<string | null> {
  if (!uri || !(zoom > 1.001)) return uri;
  try {
    const data = await Skia.Data.fromURI(uri);
    const img = Skia.Image.MakeImageFromEncoded(data);
    if (!img) return uri;
    const fw = img.width();
    const fh = img.height();
    const crop = visibleContainZoomCrop({
      videoW: fw,
      videoH: fh,
      boxW: boxW && boxW > 0 ? boxW : fw,
      boxH: boxH && boxH > 0 ? boxH : fh,
      zoom,
      panNx,
      panNy,
    });
    if (crop.sw >= fw - 1 && crop.sh >= fh - 1) return uri;

    const outW = Math.max(1, Math.round(crop.sw));
    const outH = Math.max(1, Math.round(crop.sh));
    const surface =
      Skia.Surface.MakeOffscreen(outW, outH) ?? Skia.Surface.Make(outW, outH);
    if (!surface) return uri;
    surface.getCanvas().drawImageRect(
      img,
      { x: crop.sx, y: crop.sy, width: crop.sw, height: crop.sh },
      { x: 0, y: 0, width: outW, height: outH },
      Skia.Paint()
    );
    const encoded = surface
      .makeImageSnapshot()
      .encodeToBytes(ImageFormat.JPEG, Math.round(SCREENSHOT_JPEG_QUALITY * 100));
    if (!encoded?.length) return uri;
    const outUri = `${FileSystem.cacheDirectory}nq-zoom-${Date.now()}.jpg`;
    await FileSystem.writeAsStringAsync(outUri, uint8ToBase64(encoded), {
      encoding: FileSystem.EncodingType.Base64,
    });
    return outUri;
  } catch (e) {
    if (__DEV__) console.warn("[screenshot] zoom crop failed", e);
    return uri;
  }
}

/**
 * Keep clip/composite output within the same byte and dimension budget as live
 * captures. Thumbnail APIs return source-sized frames and dual panes can make
 * a very wide composite even when each source is reasonable.
 */
export async function normalizeScreenshotUri(uri: string): Promise<string> {
  try {
    const data = await Skia.Data.fromURI(uri);
    const image = Skia.Image.MakeImageFromEncoded(data);
    if (!image) return uri;
    const sourceW = image.width();
    const sourceH = image.height();
    const longEdge = Math.max(sourceW, sourceH);
    if (longEdge <= SCREENSHOT_CAPTURE_MAX_WIDTH) return uri;
    const { width, height } = fitScreenshotDimensions(
      sourceW,
      sourceH,
      SCREENSHOT_CAPTURE_MAX_WIDTH
    );
    const surface =
      Skia.Surface.MakeOffscreen(width, height) ?? Skia.Surface.Make(width, height);
    if (!surface) return uri;
    surface.getCanvas().drawImageRect(
      image,
      { x: 0, y: 0, width: sourceW, height: sourceH },
      { x: 0, y: 0, width, height },
      Skia.Paint()
    );
    const encoded = surface
      .makeImageSnapshot()
      .encodeToBytes(ImageFormat.JPEG, Math.round(SCREENSHOT_JPEG_QUALITY * 100));
    if (!encoded?.length) return uri;
    const outUri = `${FileSystem.cacheDirectory}nq-screenshot-${Date.now()}.jpg`;
    await FileSystem.writeAsStringAsync(outUri, uint8ToBase64(encoded), {
      encoding: FileSystem.EncodingType.Base64,
    });
    return outUri;
  } catch (e) {
    if (__DEV__) console.warn("[screenshot] output normalization failed", e);
    return uri;
  }
}

export async function captureClipFrames(
  sources: { uri: string; progressSeconds: number }[]
): Promise<string[]> {
  const valid = sources.filter((s) => !!s.uri);
  if (valid.length === 0) return [];

  const frames = await Promise.all(
    valid.map((s) => captureClipFrameUri(s.uri, s.progressSeconds))
  );
  return frames.filter((f): f is string => !!f);
}
