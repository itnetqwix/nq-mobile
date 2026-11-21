import type { RefObject } from "react";
import { Platform, type ViewInstance } from "react-native";
import { captureRef } from "react-native-view-shot";
import type { View } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import type { MediaStream } from "react-native-webrtc";
import { withLessonCaptureInsecure } from "netqwix-meeting-native";

import { acceptNonBlankCapture } from "./captureQuality";
import {
  LIVE_CAPTURE_MAX_ATTEMPTS_ANDROID,
  LIVE_CAPTURE_MAX_ATTEMPTS_IOS,
  LIVE_CAPTURE_SETTLE_MS_ANDROID,
  LIVE_CAPTURE_SETTLE_MS_IOS,
  SCREENSHOT_CAPTURE_MAX_WIDTH,
  SCREENSHOT_JPEG_QUALITY,
} from "./screenshotCaptureBudgets";

const MIN_CAPTURE_BYTES = 6_000;
const LIVE_CAPTURE_WIDTH = SCREENSHOT_CAPTURE_MAX_WIDTH;
const LIVE_CAPTURE_JPEG_QUALITY = SCREENSHOT_JPEG_QUALITY;

/** Lean defaults — web canvas capture is one frame; don't spin for seconds. */
export const LIVE_CAPTURE_MAX_ATTEMPTS =
  Platform.OS === "android"
    ? LIVE_CAPTURE_MAX_ATTEMPTS_ANDROID
    : LIVE_CAPTURE_MAX_ATTEMPTS_IOS;
export const LIVE_CAPTURE_SETTLE_MS =
  Platform.OS === "android"
    ? LIVE_CAPTURE_SETTLE_MS_ANDROID
    : LIVE_CAPTURE_SETTLE_MS_IOS;

/**
 * view-shot 4.x only reads `useRenderInContext` (iOS) and
 * `handleGLSurfaceViewOnAndroid` (Android). RTCView / VideoView on Android are
 * SurfaceViews — without PixelCopy they capture as black holes.
 */
export const VIEW_SHOT_STRATEGIES: Record<string, unknown>[] =
  Platform.OS === "ios"
    ? [{}, { useRenderInContext: true }]
    : [{ handleGLSurfaceViewOnAndroid: true }];

function delay(ms: number) {
  return new Promise<void>((r) => setTimeout(r, ms));
}

/** True when the stream has at least one live, enabled video track. */
export function isMediaStreamVideoReady(stream: MediaStream | null | undefined): boolean {
  if (!stream?.getVideoTracks) return false;
  return stream.getVideoTracks().some(
    (t) => t.readyState === "live" && t.enabled !== false
  );
}

async function tryCaptureRef(
  ref: RefObject<ViewInstance | null>,
  options: Record<string, unknown>
): Promise<string | null> {
  if (!ref.current) return null;
  try {
    const uri = await captureRef(ref, {
      format: "jpg",
      quality: LIVE_CAPTURE_JPEG_QUALITY,
      result: "tmpfile",
      width: LIVE_CAPTURE_WIDTH,
      ...options,
    });
    const normalized = uri.split("?")[0];
    const info = await FileSystem.getInfoAsync(normalized);
    if (info.exists && "size" in info && typeof info.size === "number") {
      if (info.size >= MIN_CAPTURE_BYTES) {
        return acceptNonBlankCapture(uri);
      }
    }
  } catch (e) {
    if (__DEV__) console.warn("[meeting] live view-shot attempt failed", e);
  }
  return null;
}

/**
 * Multi-strategy capture for RTCView — try known-good strategies first with
 * minimal settle; bail as soon as a non-blank frame lands.
 */
export async function captureLiveVideoFrame(
  ref: RefObject<ViewInstance | null>,
  options?: { maxAttempts?: number; settleMs?: number }
): Promise<string | null> {
  return withLessonCaptureInsecure(async () => {
    const maxAttempts = options?.maxAttempts ?? LIVE_CAPTURE_MAX_ATTEMPTS;
    const settleMs = options?.settleMs ?? LIVE_CAPTURE_SETTLE_MS;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      await delay(settleMs + attempt * 24);
      for (const strategy of VIEW_SHOT_STRATEGIES) {
        const uri = await tryCaptureRef(ref, strategy);
        if (uri) return uri;
      }
    }
    return null;
  });
}
