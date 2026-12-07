import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";
import { putFileToPresignedUrl } from "../../lib/presignedPut";
import * as FileSystem from "expo-file-system/legacy";
import { File, Paths } from "expo-file-system";
import { uploadAllParts, withRetry } from "./recordingUploadParts";
import {
  resumePendingTakes,
  updatePendingTake,
  type PendingRecordingTake,
} from "./pendingRecordingQueue";
import { parseRecordingFraming, type RecordingFraming } from "../../components/media/videoZoom";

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
  /** Unfinished take this attempt supersedes (server drops it). */
  replaceTakeId?: string | null;
}): Promise<{
  url?: string;
  key: string;
  uploadId?: string;
  multipart?: boolean;
  takeId: string | null;
}> {
  const res = await apiClient.post(API_ROUTES.report.addSessionRecording, {
    sessions: payload.sessions,
    trainee: payload.trainee,
    format: payload.format ?? "webm",
    ...(payload.multipart ? { multipart: true } : {}),
    ...(payload.replaceTakeId ? { replace_take_id: payload.replaceTakeId } : {}),
  });
  const body = unwrap(res.data);
  const key = typeof body.key === "string" ? body.key : "";
  const takeId = typeof body.take_id === "string" ? body.take_id : null;
  if (body.multipart === true && typeof body.uploadId === "string") {
    return { key, uploadId: body.uploadId, multipart: true, takeId };
  }
  const url = body?.url;
  if (!url || typeof url !== "string") {
    throw new Error("Could not prepare session recording upload.");
  }
  return { url, key, multipart: false, takeId };
}

const MULTIPART_PART_BYTES = 8 * 1024 * 1024;
const MULTIPART_CONCURRENCY = 4;

function normalizeFileUri(localUri: string): string {
  const u = localUri.trim();
  return u.startsWith("file://") ? u : u.startsWith("/") ? `file://${u}` : u;
}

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
  onProgress?: (fraction: number) => void;
  replaceTakeId?: string | null;
  /** Called with the new server take before any bytes upload. */
  onTakeCreated?: (takeId: string | null) => Promise<void> | void;
}): Promise<boolean> {
  const init = await requestSessionRecordingUpload({
    sessions: opts.sessions,
    trainee: opts.trainee,
    format: opts.format,
    multipart: true,
    replaceTakeId: opts.replaceTakeId,
  });
  await opts.onTakeCreated?.(init.takeId);
  if (!init.multipart || !init.uploadId || !init.key) {
    return false;
  }
  const contentType = contentTypeForFormat(opts.format);
  const source = new File(normalizeFileUri(opts.localUri));
  const totalBytes = source.size ?? 0;
  if (totalBytes < 64) {
    throw new Error("Recording was empty.");
  }

  // Read one part-sized slice at a time into a temp part file and PUT it natively —
  // loading the whole take (hundreds of MB) into JS crashed long lessons.
  const uploadOne = async (partNumber: number, start: number, end: number) => {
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
    const partFile = new File(Paths.cache, `nq-rec-part-${init.uploadId}-${partNumber}`);
    const handle = source.open();
    try {
      handle.offset = start;
      partFile.write(await handle.readBytes(end - start));
    } finally {
      handle.close();
    }
    try {
      const put = await FileSystem.uploadAsync(url, partFile.uri, {
        httpMethod: "PUT",
        uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
        // iOS finishes in-flight parts when the app is backgrounded.
        sessionType: FileSystem.FileSystemSessionType.BACKGROUND,
        headers: { "Content-Type": contentType },
      });
      if (put.status < 200 || put.status >= 300) {
        throw new Error(`Part upload failed (${put.status}).`);
      }
      const headers = put.headers ?? {};
      const etag = String(headers.ETag ?? headers.etag ?? headers.Etag ?? "").replace(
        /"/g,
        ""
      );
      if (!etag) throw new Error("Part upload missing ETag.");
      return { ETag: etag, PartNumber: partNumber };
    } finally {
      try {
        partFile.delete();
      } catch {
        /* ignore */
      }
    }
  };

  const parts = await uploadAllParts({
    totalBytes,
    partBytes: MULTIPART_PART_BYTES,
    concurrency: MULTIPART_CONCURRENCY,
    uploadPart: uploadOne,
    onProgress: (done, total) => opts.onProgress?.(done / total),
  });

  await withRetry(() => apiClient.post(API_ROUTES.report.confirmSessionRecording, {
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
  }), 2);
  return true;
}

/** Multipart first, single PUT when the backend declines multipart. */
export async function uploadRecordingTake(
  take: PendingRecordingTake,
  opts?: {
    onProgress?: (fraction: number) => void;
    onTakeCreated?: (takeId: string | null) => Promise<void> | void;
  }
): Promise<void> {
  const meta = (take.meta ?? {}) as Parameters<
    typeof uploadSessionRecordingMultipart
  >[0]["meta"];
  // Every attempt replaces the previous unfinished server take, so retries and
  // resumes never pile up orphan takes the cron later marks "failed".
  let replaceTakeId = take.takeId ?? null;
  const remember = async (takeId: string | null) => {
    if (!takeId) return;
    replaceTakeId = takeId;
    take.takeId = takeId;
    await updatePendingTake(take.localUri, { takeId }).catch(() => undefined);
    await opts?.onTakeCreated?.(takeId);
  };
  let usedMultipart = false;
  try {
    usedMultipart = await uploadSessionRecordingMultipart({
      sessions: take.sessions,
      trainee: take.trainee,
      localUri: take.localUri,
      format: take.format,
      meta,
      onProgress: opts?.onProgress,
      replaceTakeId,
      onTakeCreated: remember,
    });
  } catch (err) {
    // Parts failed after the server take was opened. Single PUT below
    // replaces that 0-byte shell instead of leaving upload_abandoned.
    const empty =
      err instanceof Error && err.message === "Recording was empty.";
    if (empty || !replaceTakeId) throw err;
  }
  if (usedMultipart) return;
  // Presigned PUT URLs expire after 60s, so every attempt asks for a new one.
  const key = await withRetry(async () => {
    const res = await requestSessionRecordingUpload({
      sessions: take.sessions,
      trainee: take.trainee,
      format: take.format,
      replaceTakeId,
    });
    await remember(res.takeId);
    if (!res.url) throw new Error("Could not prepare session recording upload.");
    await uploadSessionRecordingFile(res.url, take.localUri, take.format);
    return res.key;
  });
  if (key) {
    await confirmSessionRecordingUpload({ sessions: take.sessions, key, ...meta });
  }
}

export function deleteLocalRecording(uri: string): Promise<void> {
  return FileSystem.deleteAsync(normalizeFileUri(uri), { idempotent: true });
}

export function resumePendingRecordingUploads(
  upload: (take: PendingRecordingTake) => Promise<void> = uploadRecordingTake
) {
  return resumePendingTakes({
    upload,
    fileExists: async (uri) =>
      (await FileSystem.getInfoAsync(normalizeFileUri(uri))).exists,
    deleteFile: deleteLocalRecording,
  });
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
  /** Null for takes recorded without framing data. */
  framing: RecordingFraming | null;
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
    framing: parseRecordingFraming(body?.framing),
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

/** Anonymous watch link (`/r/{token}`); returns the existing link when one is live. */
export async function createSessionRecordingPublicLink(
  sessions: string,
  takeId: string
): Promise<{ url: string; expiresAt: string | null }> {
  const res = await apiClient.post(API_ROUTES.report.sessionRecordingPublicLink, {
    sessions,
    take_id: takeId,
  });
  const body = unwrap(res.data);
  if (typeof body?.url !== "string") throw new Error("Could not create a share link.");
  return {
    url: body.url,
    expiresAt: typeof body.expires_at === "string" ? body.expires_at : null,
  };
}

/** Owner by take, or lesson partner by the link token (from the push notification). */
export async function revokeSessionRecordingPublicLink(
  target: { sessions: string; takeId: string } | { token: string }
): Promise<void> {
  await apiClient.post(
    API_ROUTES.report.sessionRecordingPublicLinkRevoke,
    "token" in target
      ? { token: target.token }
      : { sessions: target.sessions, take_id: target.takeId }
  );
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
  const normalizedUri = normalizeFileUri(localUri);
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
