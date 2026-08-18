const CLIP_VIDEO_ALIASES: Record<string, string> = {
  "video/mp4": "video/mp4",
  "video/x-mp4": "video/mp4",
  "video/m4v": "video/mp4",
  "video/x-m4v": "video/mp4",
  "video/quicktime": "video/quicktime",
  "video/mov": "video/quicktime",
  "video/x-quicktime": "video/quicktime",
  "video/webm": "video/webm",
  "video/x-webm": "video/webm",
  "video/mpeg": "video/mpeg",
  "video/mpg": "video/mpeg",
  "video/x-mpeg": "video/mpeg",
  "video/x-msvideo": "video/x-msvideo",
  "video/avi": "video/x-msvideo",
  "video/x-matroska": "video/x-matroska",
  "video/mkv": "video/x-matroska",
  "video/3gpp": "video/3gpp",
  "video/3gp": "video/3gpp",
  "video/x-ms-wmv": "video/x-ms-wmv",
  "video/wmv": "video/x-ms-wmv",
  "video/x-flv": "video/x-flv",
  "video/flv": "video/x-flv",
  "video/ogg": "video/ogg",
  "video/mp2t": "video/mp2t",
  "video/vnd.dlna.mpeg-tts": "video/mp2t",
  "application/mp2t": "video/mp2t",
  "application/mxf": "application/mxf",
  "video/mxf": "application/mxf",
  "video/dv": "video/dv",
  "video/x-dv": "video/dv",
};

const CLIP_VIDEO_EXT: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  qt: "video/quicktime",
  webm: "video/webm",
  mpeg: "video/mpeg",
  mpg: "video/mpeg",
  avi: "video/x-msvideo",
  mkv: "video/x-matroska",
  "3gp": "video/3gpp",
  "3gpp": "video/3gpp",
  wmv: "video/x-ms-wmv",
  flv: "video/x-flv",
  ogv: "video/ogg",
  ogm: "video/ogg",
  ts: "video/mp2t",
  mts: "video/mp2t",
  m2ts: "video/mp2t",
  mxf: "application/mxf",
  dv: "video/dv",
  mod: "video/mp2t",
  tod: "video/mp2t",
  vob: "video/mpeg",
};

export const CLIP_VIDEO_FORMAT_HINT =
  "MP4, MOV, WebM, MPEG, AVI, MKV, WMV, 3GP, FLV, OGV, TS, MTS, M2TS, MXF, DV, MOD, TOD, or VOB";
export const CLIP_VIDEO_FORMAT_MESSAGE = `Unsupported video format. Use ${CLIP_VIDEO_FORMAT_HINT}.`;

function fileExt(name?: string | null): string {
  const base = String(name ?? "").split(/[/\\]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  if (dot < 0) return "";
  return base.slice(dot + 1).toLowerCase();
}

/** Canonical locker MIME, or null if this file cannot be uploaded. */
export function resolveCaptureVideoMime(
  mime?: string | null,
  fileName?: string | null
): string | null {
  const type = String(mime ?? "")
    .trim()
    .toLowerCase()
    .split(";")[0]
    .trim();
  if (CLIP_VIDEO_ALIASES[type]) return CLIP_VIDEO_ALIASES[type];
  const fromExt = CLIP_VIDEO_EXT[fileExt(fileName)];
  const mimeUnhelpful =
    !type ||
    type === "application/octet-stream" ||
    type === "application/x-mpegurl" ||
    type === "video" ||
    type === "video/*";
  if ((mimeUnhelpful || type.startsWith("video/") || type.startsWith("application/")) && fromExt) {
    return fromExt;
  }
  return null;
}

/** Normalize iOS/Android capture MIME for `/storage/clips/presign`. */
export function normalizeCaptureVideoMime(
  mime?: string | null,
  fileName?: string | null
): string {
  return resolveCaptureVideoMime(mime, fileName) ?? "video/mp4";
}

export type ClipPickIssue = { name: string; message: string };

export function describeRejectedCaptureVideo(opts: {
  mimeType?: string | null;
  fileName?: string | null;
  fileSizeBytes?: number | null;
  maxBytes: number;
}): string | null {
  const size = Number(opts.fileSizeBytes ?? 0);
  if (size > opts.maxBytes) {
    const mb = Math.round(opts.maxBytes / (1024 * 1024));
    return `Over ${mb} MB.`;
  }
  if (!resolveCaptureVideoMime(opts.mimeType, opts.fileName)) {
    return `Use ${CLIP_VIDEO_FORMAT_HINT}.`;
  }
  return null;
}

export function summarizeClipIssues(issues: ClipPickIssue[]): string {
  if (issues.length === 0) return "";
  const groups = new Map<string, string[]>();
  for (const issue of issues) {
    const names = groups.get(issue.message) ?? [];
    names.push(issue.name);
    groups.set(issue.message, names);
  }
  const parts: string[] = [];
  for (const [message, names] of groups) {
    const label =
      names.length === 1
        ? names[0]
        : names.length === 2
          ? `${names[0]} and ${names[1]}`
          : `${names[0]} and ${names.length - 1} more`;
    parts.push(`${label}: ${message}`);
  }
  return parts.join(" ");
}
