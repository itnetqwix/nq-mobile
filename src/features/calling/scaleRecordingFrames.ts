/**
 * Downscale stage snapshot URIs to the plan/device capture target before mux.
 */
import { Dimensions, Image, Platform } from "react-native";
import type { CaptureSize } from "./recordingQuality";
/** JPEG quality for recording frame downscale (balance size vs jetsam). */
export const RECORDING_FRAME_JPEG_QUALITY = 0.72;

function probeImageSize(uri: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    Image.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      () => resolve(null)
    );
  });
}

export async function scaleFrameUrisToCaptureSize(
  uris: string[],
  size: CaptureSize
): Promise<string[]> {
  if (!uris.length || size.width <= 0 || size.height <= 0) return uris;
  const targetLong = Math.max(size.width, size.height);
  const first = await probeImageSize(uris[0]!);
  if (first && Math.max(first.width, first.height) <= targetLong + 2) {
    return uris;
  }
  try {
    const { manipulateAsync, SaveFormat } = await import("expo-image-manipulator");
    const out: string[] = [];
    for (const uri of uris) {
      try {
        const resized = await manipulateAsync(
          uri,
          [{ resize: { width: size.width, height: size.height } }],
          { compress: RECORDING_FRAME_JPEG_QUALITY, format: SaveFormat.JPEG }
        );
        out.push(resized.uri);
      } catch {
        out.push(uri);
      }
    }
    return out;
  } catch {
    return uris;
  }
}

export function detectMobileDeviceClass(): "phone" | "tablet" | "desktop" | "unknown" {
  const { width, height } = Dimensions.get("window");
  const short = Math.min(width, height);
  if (Platform.OS === "ios" && Platform.isPad) {
    return "tablet";
  }
  if (short >= 600) return "tablet";
  return "phone";
}

export function detectMobileOrientation(): "portrait" | "landscape" {
  const { width, height } = Dimensions.get("window");
  return height >= width ? "portrait" : "landscape";
}

/** Physical screen pixels — native capture sources are pixels, so points would cap a 2K take near 850p. */
export function detectMobileScreenSize(): { width: number; height: number } {
  const { width, height, scale } = Dimensions.get("screen");
  const s = scale > 0 ? scale : 1;
  return { width: Math.round(width * s), height: Math.round(height * s) };
}
