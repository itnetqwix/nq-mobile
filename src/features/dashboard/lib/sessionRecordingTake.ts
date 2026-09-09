/**
 * Pick the take the current viewer should play/show on Session recordings.
 * Prefer owned take, else first shared take in the sanitized list.
 */
export type ViewerRecordingTake = {
  owner_id?: string;
  status?: string;
  bytes?: number;
  ready_at?: string | null;
  has_file?: boolean;
  is_owner?: boolean;
  failed_reason?: string | null;
  capture_mode?: string | null;
  /** Quality labels only (e.g. "720p") — no S3 keys, see sessionRecordingPrivacy.ts. */
  qualities?: string[];
  share_expires_at?: string | null;
  share_password_required?: boolean;
};

export function pickViewerRecordingTake<T extends ViewerRecordingTake>(
  takes: T[] | null | undefined,
  viewerId?: string | null
): T | null {
  const list = Array.isArray(takes) ? takes : [];
  if (!list.length) return null;
  const me = String(viewerId || "").trim();
  if (me) {
    const owned = list.find(
      (t) => t.is_owner === true || String(t.owner_id || "") === me
    );
    if (owned) return owned;
  }
  return list[0] ?? null;
}

export function recordingCardKind(
  take: ViewerRecordingTake | null
): "video" | "none" {
  const status = String(take?.status || "");
  if (status === "processing" || status === "uploading" || status === "failed") {
    return "none";
  }
  return "video";
}

export function recordingStatusLabel(take: ViewerRecordingTake | null): string {
  const status = String(take?.status || "");
  if (status === "processing" || status === "uploading") return "Processing";
  if (status === "failed") return "Failed";
  return "Video";
}
