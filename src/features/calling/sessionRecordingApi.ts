import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";
import { putFileToPresignedUrl } from "../../lib/presignedPut";
import * as FileSystem from "expo-file-system/legacy";

export type SessionRecordingFormat = "webm" | "m4a" | "mp4";

function unwrap(body: unknown): Record<string, unknown> {
  const root = body as { data?: Record<string, unknown> };
  return (root?.data ?? body) as Record<string, unknown>;
}

export async function requestSessionRecordingUpload(payload: {
  sessions: string;
  trainee: string;
  format?: SessionRecordingFormat;
}): Promise<{ url: string; key: string }> {
  const res = await apiClient.post(API_ROUTES.report.addSessionRecording, {
    sessions: payload.sessions,
    trainee: payload.trainee,
    format: payload.format ?? "webm",
  });
  const body = unwrap(res.data);
  const url = body?.url;
  const key = body?.key;
  if (!url || typeof url !== "string") {
    throw new Error("Could not prepare session recording upload.");
  }
  return { url, key: typeof key === "string" ? key : "" };
}

export async function confirmSessionRecordingUpload(payload: {
  sessions: string;
  key: string;
  width?: number;
  height?: number;
  bitrate?: number;
  fps?: number;
  duration_seconds?: number;
  device_class?: "phone" | "tablet" | "desktop" | "unknown";
  capture_mode?: "tab" | "dom" | "tiles" | "view_shot" | "unknown";
  display_surface?: string | null;
}): Promise<void> {
  await apiClient.post(API_ROUTES.report.confirmSessionRecording, {
    sessions: payload.sessions,
    key: payload.key,
    width: payload.width,
    height: payload.height,
    bitrate: payload.bitrate,
    fps: payload.fps,
    duration_seconds: payload.duration_seconds,
    device_class: payload.device_class,
    capture_mode: payload.capture_mode ?? "view_shot",
    display_surface: payload.display_surface ?? null,
  });
}

export async function postRecordingConsent(payload: {
  sessions: string;
  accept: boolean;
  fail_reason?: string;
}): Promise<{ recording_status?: string; both_consented?: boolean }> {
  const res = await apiClient.post(API_ROUTES.report.recordingConsent, payload);
  return unwrap(res.data) as {
    recording_status?: string;
    both_consented?: boolean;
  };
}

export type RecordingQuality = "360p" | "720p" | "1080p" | "2k";

export type RecordingRendition = {
  quality: string;
  width?: number;
  height?: number;
  bytes?: number;
};

export type SessionRecordingPlaybackResult = {
  url: string;
  /** Quality actually resolved (may differ from requested if unavailable at that tier). */
  quality: RecordingQuality | null;
  /** All quality tiers available for this take, smallest first. */
  renditions: RecordingRendition[];
};

export async function resolveSessionRecordingPlaybackUrl(
  sessions: string,
  quality?: RecordingQuality,
  opts?: { sharePassword?: string | null; takeId?: string | null }
): Promise<SessionRecordingPlaybackResult> {
  const res = await apiClient.post(API_ROUTES.report.sessionRecordingUrl, {
    sessions,
    disposition: "inline",
    ...(quality ? { quality } : {}),
    ...(opts?.takeId ? { take_id: String(opts.takeId) } : {}),
    ...(opts?.sharePassword ? { share_password: String(opts.sharePassword) } : {}),
  });
  const body = unwrap(res.data);
  const url = body?.url;
  if (!url || typeof url !== "string") {
    throw new Error("Recording is not ready yet.");
  }
  return {
    url,
    quality: (body?.quality as RecordingQuality | null) ?? null,
    renditions: Array.isArray(body?.renditions)
      ? (body.renditions as RecordingRendition[])
      : [],
  };
}

export async function resolveSessionRecordingDownloadUrl(
  sessions: string,
  opts?: { sharePassword?: string | null; takeId?: string | null }
): Promise<string> {
  const res = await apiClient.post(API_ROUTES.report.sessionRecordingUrl, {
    sessions,
    disposition: "attachment",
    ...(opts?.takeId ? { take_id: String(opts.takeId) } : {}),
    ...(opts?.sharePassword ? { share_password: String(opts.sharePassword) } : {}),
  });
  const body = unwrap(res.data);
  const url = body?.url;
  if (!url || typeof url !== "string") {
    throw new Error("Recording download is not available.");
  }
  return url;
}

export async function shareSessionRecordingWithPartner(
  sessions: string,
  opts?: { sharePassword?: string | null; takeId?: string | null }
): Promise<void> {
  await apiClient.post(API_ROUTES.report.shareSessionRecording, {
    sessions,
    ...(opts?.takeId ? { take_id: String(opts.takeId) } : {}),
    ...(opts?.sharePassword ? { share_password: String(opts.sharePassword) } : {}),
  });
}

export async function hideSessionRecording(
  sessions: string,
  opts?: { takeId?: string | null }
): Promise<void> {
  await apiClient.post(API_ROUTES.report.hideSessionRecording, {
    sessions,
    ...(opts?.takeId ? { take_id: String(opts.takeId) } : {}),
  });
}

export async function uploadSessionRecordingFile(
  presignedUrl: string,
  localUri: string,
  format: SessionRecordingFormat = "webm"
): Promise<void> {
  const contentType =
    format === "m4a" ? "audio/mp4" : format === "mp4" ? "video/mp4" : "video/webm";
  const normalizedUri = localUri.trim().startsWith("file://")
    ? localUri.trim()
    : localUri.trim().startsWith("/")
      ? `file://${localUri.trim()}`
      : localUri.trim();
  const filePath = normalizedUri.split("?")[0];
  const info = await FileSystem.getInfoAsync(filePath);
  if (!info.exists) {
    throw new Error("Recording file is missing on this device.");
  }
  if ("size" in info && typeof info.size === "number" && info.size < 64) {
    throw new Error("Recording file was empty.");
  }
  await putFileToPresignedUrl(presignedUrl, normalizedUri, contentType);
}
