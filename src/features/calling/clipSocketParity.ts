/**
 * Normalize clip socket payloads from web (`netqwix_frontend_v2`) and mobile.
 * Emit shape must stay identical so trainer web ↔ trainee app (and vice versa)
 * share one play/scrub process.
 */

import type { ClipUserInfo } from "./clipEvents";

/** RTT compensation only — wall-clock drift must not seek past clip end (web parity). */
export const MAX_PLAY_SKEW_SEC = 0.35;

/** Seconds to advance remote play progress for network delay since `sentAt`. */
export function skewSeconds(sentAt: number | null | undefined): number {
  if (typeof sentAt !== "number" || !Number.isFinite(sentAt)) return 0;
  return Math.min(MAX_PLAY_SKEW_SEC, Math.max(0, (Date.now() - sentAt) / 1000));
}

export function sentAtFromPayload(payload: Record<string, unknown>): number | undefined {
  const raw = payload.sentAt;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  return undefined;
}

export type PlayPauseEmitArgs = {
  isPlaying: boolean;
  both: boolean;
  videoId?: string | null;
  userInfo: ClipUserInfo;
  sessionId?: string;
  /** Authoritative clip time so receivers seek before play (web parity). */
  progress?: number;
  lockProgresses?: [number, number];
  sentAt?: number;
};

/** Emit shape understood by web useMeetingClipSync and mobile useClipSync. */
export function buildPlayPauseEmitPayload(args: PlayPauseEmitArgs): Record<string, unknown> {
  const {
    isPlaying,
    both,
    videoId,
    userInfo,
    sessionId,
    progress,
    lockProgresses,
    sentAt,
  } = args;
  const sync =
    typeof progress === "number" && Number.isFinite(progress)
      ? { progress, sentAt: sentAt ?? Date.now() }
      : typeof sentAt === "number"
        ? { sentAt }
        : {};
  const lock =
    Array.isArray(lockProgresses) &&
    typeof lockProgresses[0] === "number" &&
    typeof lockProgresses[1] === "number"
      ? { lockProgresses }
      : {};
  if (both) {
    return {
      both: true,
      number: "all",
      isPlaying,
      isPlayingAll: isPlaying,
      userInfo,
      sessionId,
      ...sync,
      ...lock,
    };
  }
  return {
    both: false,
    videoId: videoId ?? undefined,
    isPlaying,
    userInfo,
    sessionId,
    ...sync,
    ...lock,
  };
}

export function clipIndexFromLegacyNumber(payload: Record<string, unknown>): 0 | 1 | null {
  const n = payload.number;
  if (n === "one" || n === 1 || n === "1") return 0;
  if (n === "two" || n === 2 || n === "2") return 1;
  return null;
}

export function clipIdFromPayload(payload: Record<string, unknown>): string | null {
  const raw =
    payload.videoId ??
    payload.id ??
    payload.clipId ??
    payload.clip_id;
  if (raw == null || raw === "") return null;
  return String(raw);
}

export function isBothClipsPayload(payload: Record<string, unknown>, lockMode: boolean): boolean {
  if (lockMode) return true;
  if (payload.both === true) return true;
  if (payload.number === "all" || payload.number === "both") return true;
  return false;
}

export function playStateFromPayload(payload: Record<string, unknown>): boolean {
  if (typeof payload.isPlaying === "boolean") return payload.isPlaying;
  if (typeof payload.isPlayingAll === "boolean") return payload.isPlayingAll;
  if (payload.action === "play") return true;
  if (payload.action === "pause") return false;
  return false;
}

export function seekProgressFromPayload(payload: Record<string, unknown>): number | null {
  const raw =
    payload.progress ??
    payload.clickedTime ??
    payload.time ??
    payload.currentTime;
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  return raw;
}

export function isRemotePeerEvent(
  payload: { userInfo?: ClipUserInfo; sessionId?: string },
  opts: { sessionId?: string; myUserId: string }
): boolean {
  if (
    opts.sessionId &&
    payload.sessionId != null &&
    String(payload.sessionId) !== String(opts.sessionId)
  ) {
    return false;
  }
  const from = payload?.userInfo?.from_user;
  if (from && String(from) === String(opts.myUserId)) return false;
  return true;
}
