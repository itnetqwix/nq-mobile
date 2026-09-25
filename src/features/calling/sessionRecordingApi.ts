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
  multipart?: boolean;
}): Promise<{
  url?: string;
  key: string;
  uploadId?: string;
  multipart?: boolean;
}> {
  const res = await apiClient.post(API_ROUTES.report.addSessionRecording, {
    sessions: payload.sessions,
    trainee: payload.trainee,
    format: payload.format ?? "webm",
    ...(payload.multipart ? { multipart: true } : {}),
  });
  const body = unwrap(res.data);
  const key = typeof body.key === "string" ? body.key : "";
  if (body.multipart === true && typeof body.uploadId === "string") {
    return { key, uploadId: body.uploadId, multipart: true };
  }
  const url = body?.url;
  if (!url || typeof url !== "string") {
    throw new Error("Could not prepare session recording upload.");
  }
  return { url, key, multipart: false };
}

const MULTIPART_PART_BYTES = 5 * 1024 * 1024;

function contentTypeForFormat(format: SessionRecordingFormat): string {
  return format === "m4a"
    ? "audio/mp4"
    : format === "mp4"
      ? "video/mp4"
      : "video/webm";
}

/** Parallel multipart upload of a finished local recording file (post-mux). */
export async function uploadSessionRecordingMultipart(opts: {
  sessions: string;
  trainee: string;
  localUri: string;
  format: SessionRecordingFormat;
  meta?: {
    width?: number;
    height?: number;
    bitrate?: number;
    fps?: number;
    duration_seconds?: number;
    device_class?: "phone" | "tablet" | "desktop" | "unknown";
    capture_mode?:
      | "tab"
      | "dom"
      | "tiles"
      | "view_shot"
      | "native_screen"
      | "unknown";
    display_surface?: string | null;
  };
}): Promise<boolean> {
  const init = await requestSessionRecordingUpload({
    sessions: opts.sessions,
    trainee: opts.trainee,
    format: opts.format,
    multipart: true,
  });
  if (!init.multipart || !init.uploadId || !init.key) {
    return false;
  }
  const contentType = contentTypeForFormat(opts.format);
  const fileRes = await fetch(opts.localUri);
  const blob = await fileRes.blob();
  if (blob.size < 64) {
    throw new Error("Recording was empty.");
  }
  const parts: Array<{ ETag: string; PartNumber: number }> = [];
  const totalParts = Math.max(1, Math.ceil(blob.size / MULTIPART_PART_BYTES));

  const uploadOne = async (partNumber: number, slice: Blob) => {
    const partRes = await apiClient.post(API_ROUTES.report.sessionRecordingPartUrl, {
      sessions: opts.sessions,
      key: init.key,
      uploadId: init.uploadId,
      partNumber,
    });
    const partBody = unwrap(partRes.data);
    const url = partBody?.url;
    if (!url || typeof url !== "string") {
      throw new Error("Could not prepare upload part.");
    }
    const put = await fetch(url, {
      method: "PUT",
      body: slice,
      headers: { "Content-Type": contentType },
    });
    if (!put.ok) {
      throw new Error(`Part upload failed (${put.status}).`);
    }
    const etag = (put.headers.get("ETag") || put.headers.get("etag") || "").replace(
      /"/g,
      ""
    );
    if (!etag) throw new Error("Part upload missing ETag.");
    return { ETag: etag, PartNumber: partNumber };
  };

  const CONCURRENCY = 3;
  for (let startPart = 1; startPart <= totalParts; startPart += CONCURRENCY) {
    const batch: Promise<{ ETag: string; PartNumber: number }>[] = [];
    for (
      let partNumber = startPart;
      partNumber < startPart + CONCURRENCY && partNumber <= totalParts;
      partNumber += 1
    ) {
      const start = (partNumber - 1) * MULTIPART_PART_BYTES;
      const end = Math.min(start + MULTIPART_PART_BYTES, blob.size);
      batch.push(uploadOne(partNumber, blob.slice(start, end)));
    }
    const done = await Promise.all(batch);
    parts.push(...done);
  }
  parts.sort((a, b) => a.PartNumber - b.PartNumber);

  await apiClient.post(API_ROUTES.report.confirmSessionRecording, {
    sessions: opts.sessions,
    key: init.key,
    uploadId: init.uploadId,
    parts,
    width: opts.meta?.width,
    height: opts.meta?.height,
    bitrate: opts.meta?.bitrate,
    fps: opts.meta?.fps,
    duration_seconds: opts.meta?.duration_seconds,
    device_class: opts.meta?.device_class,
    capture_mode: opts.meta?.capture_mode ?? "view_shot",
    display_surface: opts.meta?.display_surface ?? null,
  });
  return true;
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
  capture_mode?:
    | "tab"
    | "dom"
    | "tiles"
    | "view_shot"
    | "native_screen"
    | "unknown";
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
