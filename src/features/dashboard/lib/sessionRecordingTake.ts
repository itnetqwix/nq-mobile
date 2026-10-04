/**
 * Pick / list session-recording takes for the locker UI (multi-take).
 */

export type ViewerRecordingTake = {
  _id?: string | null;
  owner_id?: string;
  status?: string;
  bytes?: number;
  ready_at?: string | null;
  created_at?: string | null;
  take_index?: number;
  has_file?: boolean;
  is_owner?: boolean;
  failed_reason?: string | null;
  capture_mode?: string | null;
  duration_seconds?: number | null;
  /** Quality labels only (e.g. "720p") — no S3 keys, see sessionRecordingPrivacy.ts. */
  qualities?: string[];
  share_expires_at?: string | null;
  share_password_required?: boolean;
  /** Owner only: live anonymous watch link. */
  public_share_url?: string | null;
  public_share_expires_at?: string | null;
};

function takeCreatedMs(t: ViewerRecordingTake): number {
  const raw = t.created_at ?? t.ready_at ?? null;
  const ms = raw ? new Date(raw).getTime() : NaN;
  return Number.isFinite(ms) ? ms : 0;
}

export function listViewerRecordingTakes<T extends ViewerRecordingTake>(
  takes: T[] | null | undefined,
  _viewerId?: string | null
): T[] {
  const list = Array.isArray(takes) ? takes : [];
  if (!list.length) return [];
  return [...list].sort((a, b) => {
    const ai = Number(a.take_index) || 0;
    const bi = Number(b.take_index) || 0;
    if (ai && bi && ai !== bi) return ai - bi;
    return takeCreatedMs(a) - takeCreatedMs(b);
  });
}

export function pickViewerRecordingTake<T extends ViewerRecordingTake>(
  takes: T[] | null | undefined,
  viewerId?: string | null
): T | null {
  const list = listViewerRecordingTakes(takes, viewerId);
  if (!list.length) return null;
  const me = String(viewerId || "").trim();
  if (me) {
    const owned = list.filter(
      (t) => t.is_owner === true || String(t.owner_id || "") === me
    );
    if (owned.length) {
      const ready = [...owned]
        .reverse()
        .find((t) => t.status === "ready" && t.has_file !== false);
      return ready || owned[owned.length - 1] || null;
    }
  }
  return list[list.length - 1] ?? null;
}

export function recordingTakeLabel(
  take: ViewerRecordingTake | null | undefined
): string {
  const n = Number(take?.take_index) || 0;
  return n > 0 ? `Take ${n}` : "Take";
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
