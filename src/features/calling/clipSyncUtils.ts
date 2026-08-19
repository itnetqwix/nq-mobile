import { getClipPlaybackUrl, isLikelyPdf } from "../../lib/clipMediaUrl";

export type ClipRecord = Record<string, any>;

export type ClipPlaybackStatus = "ready" | "processing" | "failed";

export function clipIdOf(clip: ClipRecord | null | undefined): string | null {
  const id = clip?._id ?? clip?.id;
  if (id == null || id === "") return null;
  return String(id);
}

export function clipsFromSession(session: Record<string, any> | null | undefined): ClipRecord[] {
  if (!session) return [];
  const raw = session.trainee_clips ?? session.trainee_clip;
  if (Array.isArray(raw)) {
    return raw.filter(
      (item): item is ClipRecord =>
        !!item &&
        typeof item === "object" &&
        !Array.isArray(item) &&
        Boolean(item._id ?? item.id)
    );
  }
  if (raw && typeof raw === "object") return [raw];
  return [];
}

export type JoinReadinessClipLike = {
  _id: string;
  title?: string;
  thumbnail?: string | null;
  category?: string | null;
  file_name?: string | null;
};

export function clipRowFromJoinReadiness(c: JoinReadinessClipLike): ClipRecord {
  return {
    _id: c._id,
    title: c.title,
    thumbnail: c.thumbnail,
    category: c.category,
    file_name: c.file_name ?? undefined,
  };
}

/** Merge booking `trainee_clips` with join-readiness rows (fills ids / file_name). */
export function mergeSessionClips(
  session: Record<string, any> | null | undefined,
  readinessClips?: JoinReadinessClipLike[] | null
): ClipRecord[] {
  const fromSession = clipsFromSession(session);
  const fromReadiness = (readinessClips ?? []).map(clipRowFromJoinReadiness);
  const byId = new Map<string, ClipRecord>();

  for (const clip of fromSession) {
    const id = clipIdOf(clip);
    if (id) byId.set(id, clip);
  }
  for (const clip of fromReadiness) {
    const id = clipIdOf(clip);
    if (!id) continue;
    const existing = byId.get(id);
    if (!existing) {
      byId.set(id, clip);
      continue;
    }
    byId.set(id, {
      ...existing,
      ...clip,
      title: existing.title ?? clip.title,
      thumbnail: existing.thumbnail ?? clip.thumbnail,
      category: existing.category ?? clip.category,
      file_name: existing.file_name ?? clip.file_name,
    });
  }
  return Array.from(byId.values());
}

export function hasPlayableClipUrl(clip: ClipRecord): boolean {
  return clipPlaybackStatusOf(clip) === "ready" && Boolean(resolveClipPlayback(clip).url || getClipPlaybackUrl(clip));
}

export function playableBookingClips(
  session: Record<string, any> | null | undefined,
  readinessClips?: JoinReadinessClipLike[] | null
): ClipRecord[] {
  const clips = mergeSessionClips(session, readinessClips).filter(isPlayableVideoClip);
  return [...clips].sort((a, b) => {
    const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
  });
}

/** True when booking rows only carry clip ids — need a fresh scheduled-meetings fetch. */
export function sessionNeedsClipHydration(session: Record<string, any> | null | undefined): boolean {
  if (!session) return false;
  const idOnly =
    Array.isArray(session.trainee_clip) &&
    session.trainee_clip.length > 0 &&
    (!Array.isArray(session.trainee_clips) || session.trainee_clips.length === 0);
  if (idOnly) return true;
  const clips = clipsFromSession(session);
  if (clips.length === 0) {
    const rawIds = session.trainee_clip;
    return Array.isArray(rawIds) && rawIds.length > 0;
  }
  return clips.every((c) => !resolveClipPlayback(c).url);
}

export function isPlayableVideoClip(clip: ClipRecord): boolean {
  if (clipPlaybackStatusOf(clip) !== "ready") return false;
  const url = getClipPlaybackUrl(clip);
  if (!url) return false;
  const name = clip.file_name ?? clip.filename ?? clip.name ?? url;
  return !isLikelyPdf(String(name));
}

export function clipPlaybackStatusOf(clip: ClipRecord | null | undefined): ClipPlaybackStatus {
  const raw = String(clip?.playback_status ?? clip?.playbackStatus ?? "").trim().toLowerCase();
  if (raw === "processing" || raw === "failed") return raw;
  return "ready";
}

export function clipListHasProcessing(
  clips: Array<ClipRecord | null | undefined> | null | undefined
): boolean {
  return (clips ?? []).some((c) => clipPlaybackStatusOf(c) === "processing");
}

export function clipConvertPercent(clip: ClipRecord | null | undefined): number | null {
  const n = Number(clip?.playback_progress ?? clip?.playbackProgress);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function clipConvertLabel(clip: ClipRecord | null | undefined): string {
  const pct = clipConvertPercent(clip);
  if (pct == null || pct <= 0) return "Waiting to convert…";
  if (pct >= 100) return "Ready";
  return `Converting ${pct}%`;
}

export function nestedClipGroupsHaveProcessing(
  groups: Array<{ subcategories?: Array<{ clips?: ClipRecord[] }> }> | null | undefined
): boolean {
  return (groups ?? []).some((g) =>
    (g.subcategories ?? []).some((s) => clipListHasProcessing(s.clips))
  );
}

export function sharedClipGroupsHaveProcessing(
  groups: Array<{ clips?: ClipRecord[] }> | null | undefined
): boolean {
  return (groups ?? []).some((g) => clipListHasProcessing(g.clips));
}

export function clipPlaybackIssueText(clip: ClipRecord | null | undefined): {
  title: string;
  message: string;
} {
  const status = clipPlaybackStatusOf(clip);
  if (status === "processing") {
    return {
      title: "Video still converting",
      message:
        "This clip is still being converted for playback. It will play here as soon as conversion finishes.",
    };
  }
  if (status === "failed") {
    const err = String(clip?.playback_error ?? clip?.playbackError ?? "").trim();
    return {
      title: "Video conversion failed",
      message:
        err ||
        "This clip could not be converted for playback. Re-upload it as MP4 or MOV, or export it again from the original camera file.",
    };
  }
  return {
    title: "Video unavailable",
    message: "This clip is still processing or the file is missing. Pull to refresh and try again.",
  };
}

export function firstPlayableClip(clips: ClipRecord[]): ClipRecord | null {
  for (const c of clips) {
    if (isPlayableVideoClip(c)) return c;
  }
  return null;
}

export function resolveClipPlayback(clip: ClipRecord | null | undefined): {
  id: string | null;
  url: string | null;
} {
  if (!clip) return { id: null, url: null };
  const id = clipIdOf(clip);
  const url = getClipPlaybackUrl(clip) || null;
  return { id, url };
}

/** Normalize clips from socket so each item carries a resolvable playback URL. */
export function normalizeClipsFromSocket(videos: ClipRecord[]): ClipRecord[] {
  return videos.map((clip) => {
    const url = getClipPlaybackUrl(clip);
    if (!url) return clip;
    return {
      ...clip,
      playbackUrl: clip.playbackUrl ?? url,
      video_url: clip.video_url ?? url,
    };
  });
}

export function clipsFromSelectPayload(payload: any): ClipRecord[] {
  const videos = payload?.videos;
  if (Array.isArray(videos)) return videos.filter(Boolean);
  return [];
}

export function sameClipSelectionIds(current: ClipRecord[], next: ClipRecord[]): boolean {
  if (current.length !== next.length) return false;
  for (let i = 0; i < current.length; i += 1) {
    if (clipIdOf(current[i]) !== clipIdOf(next[i])) return false;
  }
  return true;
}

export function reconcileIncomingPeerClips(
  current: ClipRecord[],
  incoming: ClipRecord[],
  activeClipId?: string | null
): ClipRecord[] {
  if (incoming.length === 0) return [];
  if (current.length === 0) return incoming.slice(0, 2);
  if (sameClipSelectionIds(current, incoming)) return incoming.slice(0, 2);

  const byId = new Map<string, ClipRecord>();
  const ordered: ClipRecord[] = [];
  const pushUnique = (clip: ClipRecord | null | undefined) => {
    const id = clipIdOf(clip);
    if (!id || byId.has(id)) return;
    byId.set(id, clip!);
    ordered.push(clip!);
  };

  const activeCurrent =
    activeClipId != null
      ? current.find((clip) => clipIdOf(clip) === String(activeClipId)) ?? null
      : null;
  const activeIncoming =
    activeClipId != null
      ? incoming.find((clip) => clipIdOf(clip) === String(activeClipId)) ?? null
      : null;

  pushUnique(activeIncoming ?? activeCurrent);
  incoming.forEach(pushUnique);
  current.forEach(pushUnique);

  return ordered.slice(0, 2);
}

export function primaryClipFromList(clips: ClipRecord[]): ClipRecord | null {
  if (!clips.length) return null;

  /**
   * Deterministic "best clip" rule:
   * - Prefer playable (non-PDF + has URL)
   * - Prefer explicit URLs from the emitter (`playbackUrl` / `video_url`) over derived file keys
   * - Prefer mp4 (most compatible with Expo AV) over other containers
   */
  const score = (c: ClipRecord): number => {
    const url = getClipPlaybackUrl(c);
    const hasUrl = !!url;
    const playable = hasUrl && isPlayableVideoClip(c);
    const explicitUrl = !!(
      typeof c?.playbackUrl === "string" ||
      typeof c?.video_url === "string" ||
      typeof c?.videoUrl === "string" ||
      typeof c?.stream_url === "string"
    );
    const name = String(c?.file_name ?? c?.filename ?? c?.name ?? url ?? "");
    const isMp4 = /\.mp4(\?|$)/i.test(name) || /\.mp4(\?|$)/i.test(url);
    return (
      (playable ? 10_000 : 0) +
      (explicitUrl ? 1_000 : 0) +
      (isMp4 ? 100 : 0)
    );
  };

  const sorted = [...clips].sort((a, b) => score(b) - score(a));
  return sorted[0] ?? null;
}
