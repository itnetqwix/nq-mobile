/**
 * Clip socket sync — web `ON_VIDEO_SELECT` (type: clips | clip) + play/pause/seek/hide.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";

import {
  buildFullscreenPayload,
  buildLockModeFields,
  CLIP_EVENTS,
  readLockMode,
  shouldApplyRemoteSocketEvent,
  type ClipUserInfo,
} from "./clipEvents";
import {
  buildPlayPauseEmitPayload,
  clipIdFromPayload,
  clipIndexFromLegacyNumber,
  isBothClipsPayload,
  playStateFromPayload,
  seekProgressFromPayload,
  sentAtFromPayload,
  skewSeconds,
} from "./clipSocketParity";
import {
  clipIdOf,
  clipsFromSelectPayload,
  normalizeClipsFromSocket,
  isPlayableVideoClip,
  primaryClipFromList,
  reconcileIncomingPeerClips,
  resolveClipPlayback,
  sameClipSelectionIds,
  type ClipRecord,
} from "./clipSyncUtils";
import { getClipPlaybackUrl } from "../../lib/clipMediaUrl";
import {
  clampPanForFrame,
  panFromNormalized,
  panToNormalized,
  type PanPoint,
} from "./clipZoomPanUtils";
import {
  buildLockedSeekSocketPayload,
  pausedBeaconIntervalMs,
  shouldApplyTraineeRemoteSeek,
  shouldEmitTrainerScrub,
  shouldHealPlayState,
  TRAINER_SCRUB_EMIT_MS,
} from "./clipSeekSync";
import { publishClipScrub } from "./clipScrubBus";
import { syncTrace } from "./clipSyncTrace";
import {
  LESSON_NETWORK_TIER_CONFIG,
  type LessonNetworkTier,
} from "./lessonNetworkTier";
import {
  normalizeClipPlaybackRate,
  nextClipPlaybackRate,
} from "./clipPlaybackRate";

type SeekHint = {
  videoId: string;
  progress: number;
  receivedAt: number;
  lockProgresses?: [number, number];
  scrubbing?: boolean;
} | null;

const TRAINEE_SCRUB_STATE_MS = 120;

type ZoomPan = {
  zoom: number;
  pan: PanPoint;
  panNx?: number;
  panNy?: number;
};

type ZoomPanEmitMode = false | "throttle" | "immediate";

export type HiddenVideosMap = {
  teacher: boolean;
  student: boolean;
};

export type VideoHideType = "teacher" | "student" | "live";

export type ClipLayoutMode = "default" | "clipFullscreen" | "stacked";

type Args = {
  socket: Socket | null;
  fromUserId: string;
  toUserId: string;
  sessionId?: string;
  isTrainer?: boolean;
  /** Adaptive network tier — throttles progress emits on fair/slow links. */
  networkTier?: LessonNetworkTier;
  /** Trainer: trainee broadcast new clips via ON_VIDEO_SELECT. */
  onPeerClipsShared?: () => void;
};

const EMPTY_HIDDEN: HiddenVideosMap = { teacher: false, student: false };

function applyVideoTypeHide(
  prev: HiddenVideosMap,
  videoType: string,
  hidden: boolean
): HiddenVideosMap {
  if (videoType === "live") {
    return { teacher: hidden, student: hidden };
  }
  if (videoType === "teacher") {
    return { ...prev, teacher: hidden };
  }
  if (videoType === "student") {
    return { ...prev, student: hidden };
  }
  return prev;
}

function applyClipsToState(
  clips: ClipRecord[],
  setSelectedClips: (c: ClipRecord[]) => void,
  setActiveClipId: (id: string | null) => void,
  setActiveClipUrl: (url: string | null) => void,
  setIsPlaying: (v: boolean) => void,
  setPlayingByClipId: (v: Record<string, boolean>) => void,
  setPlaybackRateByVideoId: (v: Record<string, number>) => void
) {
  setSelectedClips(clips);
  setPlaybackRateByVideoId({});
  if (clips.length === 0) {
    setActiveClipId(null);
    setActiveClipUrl(null);
    setIsPlaying(false);
    setPlayingByClipId({});
    return;
  }
  const primary = primaryClipFromList(clips);
  const { id, url } = resolveClipPlayback(primary);
  setActiveClipId(id);
  setActiveClipUrl(url);
  setIsPlaying(false);
  const playing: Record<string, boolean> = {};
  for (const c of clips) {
    const cid = clipIdOf(c);
    if (cid) playing[cid] = false;
  }
  setPlayingByClipId(playing);
}

export function useClipSync({
  socket,
  fromUserId,
  toUserId,
  sessionId,
  isTrainer = false,
  networkTier = "normal",
  onPeerClipsShared,
}: Args) {
  const networkTierRef = useRef(networkTier);
  networkTierRef.current = networkTier;
  const [selectedClips, setSelectedClips] = useState<ClipRecord[]>([]);
  const [activeClipId, setActiveClipId] = useState<string | null>(null);
  const [activeClipUrl, setActiveClipUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playingByClipId, setPlayingByClipId] = useState<Record<string, boolean>>({});
  const playingByClipIdRef = useRef(playingByClipId);
  playingByClipIdRef.current = playingByClipId;
  /** Trainee: last progress the trainer reported per clip, with the local receive time. */
  const remoteStampRef = useRef<Record<string, { progress: number; at: number }>>({});
  /** Trainee: trainer is mid-drag (last ON_VIDEO_TIME had scrubbing:true). */
  const remoteScrubbingRef = useRef(false);
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  /** Trainee: clips that finished locally — heartbeats must not restart them. */
  const locallyEndedRef = useRef<Record<string, boolean>>({});
  /** True from the first drag move until the commit — the first move pauses (see pauseAtScrubStart). */
  const scrubActiveRef = useRef(false);
  const [hiddenVideos, setHiddenVideos] = useState<HiddenVideosMap>(EMPTY_HIDDEN);
  const [seekHint, setSeekHint] = useState<SeekHint>(null);
  const [lockMode, setLockMode] = useState(false);
  /** Per-pane timeline anchor when dual clips are locked (seconds). */
  const [lockProgresses, setLockProgresses] = useState<[number, number]>([0, 0]);
  /** @deprecated Shared lock point — use lockProgresses when both panes differ. */
  const [lockPoint, setLockPoint] = useState(0);
  const [layoutMode, setLayoutMode] = useState<ClipLayoutMode>("default");
  const [clipFullscreen, setClipFullscreen] = useState(false);
  /** Which dual-clip pane is expanded (0 | 1), or null for split view. */
  const [clipFocusIndex, setClipFocusIndex] = useState<0 | 1 | null>(null);
  const [zoomPanByVideoId, setZoomPanByVideoId] = useState<Record<string, ZoomPan>>({});
  const [playbackRateByVideoId, setPlaybackRateByVideoId] = useState<
    Record<string, number>
  >({});
  const lastSeekEmit = useRef(0);
  const lastScrubSeekEmit = useRef(0);
  const lastPeriodicProgressEmit = useRef(0);
  const lastProgressByClipId = useRef<Record<string, number>>({});
  const lastLocalProgressRef = useRef<Record<string, number>>({});
  const clipFrameSizesRef = useRef<Record<string, { w: number; h: number }>>({});
  const pendingZoomPanEmitRef = useRef<
    Record<string, { zoom: number; pan: PanPoint }>
  >({});
  const zoomPanEmitTimerRef = useRef<
    Record<string, ReturnType<typeof setTimeout>>
  >({});
  const bookingPreloadedRef = useRef(false);
  const lockModeRef = useRef(false);
  const activeClipIdRef = useRef<string | null>(null);
  const selectedClipsRef = useRef<ClipRecord[]>([]);
  const onPeerClipsSharedRef = useRef<Args["onPeerClipsShared"]>(onPeerClipsShared);
  const pendingPlayAfterLockRef = useRef<boolean | null>(null);
  /** Play event arrived before clip list was ready (trainee load race). */
  const pendingRemotePlayRef = useRef<{
    both: boolean;
    videoId?: string;
    playing: boolean;
    progress?: number;
    lockProgresses?: [number, number];
  } | null>(null);

  const userInfo: ClipUserInfo = { from_user: fromUserId, to_user: toUserId };

  const applyPlayingMapForAllClips = useCallback((playing: boolean) => {
    if (!playing) {
      setPlayingByClipId({});
      return;
    }
    const playingMap: Record<string, boolean> = {};
    for (const clip of selectedClipsRef.current) {
      const id = clipIdOf(clip);
      if (id) playingMap[id] = true;
    }
    if (Object.keys(playingMap).length > 0) {
      setPlayingByClipId(playingMap);
    }
  }, []);

  const flushPendingRemotePlay = useCallback(() => {
    const pending = pendingRemotePlayRef.current;
    if (!pending || selectedClipsRef.current.length === 0) return;
    pendingRemotePlayRef.current = null;
    if (pending.both) {
      if (pending.lockProgresses) {
        setLockProgresses(pending.lockProgresses);
        setSeekHint({
          videoId: "",
          progress: pending.progress ?? pending.lockProgresses[0],
          receivedAt: Date.now(),
          lockProgresses: pending.lockProgresses,
          scrubbing: false,
        });
        publishClipScrub({
          videoId: "",
          progressSec: pending.progress ?? pending.lockProgresses[0],
          scrubbing: false,
          lockProgresses: pending.lockProgresses,
          both: true,
        });
      } else if (typeof pending.progress === "number") {
        setSeekHint({
          videoId: "",
          progress: pending.progress,
          receivedAt: Date.now(),
          scrubbing: false,
        });
        publishClipScrub({
          videoId: "",
          progressSec: pending.progress,
          scrubbing: false,
          both: true,
        });
      }
      setIsPlaying(pending.playing);
      if (pending.playing) {
        applyPlayingMapForAllClips(true);
      } else {
        setPlayingByClipId({});
      }
      return;
    }
    if (pending.videoId) {
      if (typeof pending.progress === "number") {
        lastProgressByClipId.current[pending.videoId] = pending.progress;
        setSeekHint({
          videoId: pending.videoId,
          progress: pending.progress,
          receivedAt: Date.now(),
          scrubbing: false,
        });
        publishClipScrub({
          videoId: pending.videoId,
          progressSec: pending.progress,
          scrubbing: false,
        });
      }
      if (pending.playing) {
        setPlayingByClipId({ [pending.videoId]: true });
        setActiveClipId(pending.videoId);
        setIsPlaying(true);
      } else {
        setPlayingByClipId((prev) => ({ ...prev, [pending.videoId!]: false }));
        setIsPlaying(false);
      }
    }
  }, [applyPlayingMapForAllClips]);

  useEffect(() => {
    selectedClipsRef.current = selectedClips;
    activeClipIdRef.current = activeClipId;
    if (selectedClips.length > 0) {
      flushPendingRemotePlay();
    }
  }, [activeClipId, selectedClips, flushPendingRemotePlay]);

  useEffect(() => {
    onPeerClipsSharedRef.current = onPeerClipsShared;
  }, [onPeerClipsShared]);

  const matchesSession = useCallback(
    (payload: { sessionId?: string }) => {
      if (!sessionId) return true;
      const sid = payload?.sessionId;
      return !sid || String(sid) === String(sessionId);
    },
    [sessionId]
  );

  // Hard reset clip state when call/session pair changes, so a previous call's
  // selected clips never leak into a fresh meeting with no booking clips.
  useEffect(() => {
    bookingPreloadedRef.current = false;
    lockModeRef.current = false;
    pendingPlayAfterLockRef.current = null;
    pendingRemotePlayRef.current = null;
    lastSeekEmit.current = 0;
    setSelectedClips([]);
    setActiveClipId(null);
    setActiveClipUrl(null);
    setIsPlaying(false);
    setPlayingByClipId({});
    setHiddenVideos(EMPTY_HIDDEN);
    setSeekHint(null);
    setLockMode(false);
    setLockProgresses([0, 0]);
    setLockPoint(0);
    setLayoutMode("default");
    setClipFullscreen(false);
    setClipFocusIndex(null);
    setZoomPanByVideoId({});
    setPlaybackRateByVideoId({});
    clipFrameSizesRef.current = {};
    pendingZoomPanEmitRef.current = {};
    Object.values(zoomPanEmitTimerRef.current).forEach(clearTimeout);
    zoomPanEmitTimerRef.current = {};
  }, [sessionId, fromUserId, toUserId]);

  useEffect(() => {
    if (!socket) return;

    // Trainer scrub arrives ~30/s; ClipPlayer seeks via clipScrubBus, so React state
    // only needs a trailing sample — per-message setState re-rendered MeetingSurface.
    let pendingScrub: { hint: NonNullable<SeekHint>; lock?: [number, number] } | null = null;
    let scrubTimer: ReturnType<typeof setTimeout> | null = null;
    const dropPendingScrub = () => {
      pendingScrub = null;
      if (scrubTimer) {
        clearTimeout(scrubTimer);
        scrubTimer = null;
      }
    };
    const flushPendingScrub = () => {
      scrubTimer = null;
      const next = pendingScrub;
      pendingScrub = null;
      if (!next) return;
      setSeekHint(next.hint);
      if (next.lock) setLockProgresses(next.lock);
    };

    const onSelect = (payload: any) => {
      if (!matchesSession(payload)) return;
      const type = payload?.type;

      if (type === "clips") {
        const incomingClips = normalizeClipsFromSocket(clipsFromSelectPayload(payload)).slice(0, 2);
        const fromPeer = String(payload?.userInfo?.from_user ?? "");
        const isPeerShare =
          isTrainer &&
          fromPeer &&
          fromPeer !== String(fromUserId) &&
          incomingClips.length > 0;
        const clips = isPeerShare
          ? reconcileIncomingPeerClips(
              selectedClipsRef.current,
              incomingClips,
              activeClipIdRef.current
            )
          : incomingClips;
        if (
          isPeerShare &&
          clips.length > 0
        ) {
          onPeerClipsSharedRef.current?.();
        }
        if (sameClipSelectionIds(selectedClipsRef.current, clips)) {
          setSelectedClips(clips);
          if (activeClipIdRef.current) {
            const activeClip = clips.find(
              (clip) => clipIdOf(clip) === String(activeClipIdRef.current)
            );
            const activeUrl = activeClip ? resolveClipPlayback(activeClip).url : null;
            if (activeUrl) {
              setActiveClipUrl(activeUrl);
            }
          }
          flushPendingRemotePlay();
          return;
        }
        applyClipsToState(
          clips,
          setSelectedClips,
          setActiveClipId,
          setActiveClipUrl,
          setIsPlaying,
          setPlayingByClipId,
          setPlaybackRateByVideoId
        );
        // A new clip set never inherits the previous pair's lock.
        lockModeRef.current = false;
        setLockMode(false);
        flushPendingRemotePlay();
        return;
      }

      // Live-stream focus (`type: "swap"`) is handled by useMeetingLayout — do not clear clips.
      if (type === "swap") return;

      const id = clipIdFromPayload(payload ?? {}) ?? (payload?.id != null ? String(payload.id) : null);
      if (id && type === "clip") {
        const url =
          typeof payload?.playbackUrl === "string" && payload.playbackUrl
            ? payload.playbackUrl
            : getClipPlaybackUrl({ _id: id, ...payload }) || null;
        setSelectedClips(payload?.videos ?? [{ _id: id, video_url: url }]);
        setActiveClipId(id);
        setActiveClipUrl(url);
        setIsPlaying(false);
        setPlayingByClipId({ [id]: false });
        return;
      }

      setSelectedClips([]);
      setActiveClipId(null);
      setActiveClipUrl(null);
      setIsPlaying(false);
      setPlayingByClipId({});
    };

    const isFromPeer = (payload: { userInfo?: ClipUserInfo }) => {
      const from = payload?.userInfo?.from_user;
      return !from || String(from) !== String(fromUserId);
    };

    const onPlayPause = (payload: any) => {
      if (!matchesSession(payload) || !isFromPeer(payload)) return;
      dropPendingScrub();
      locallyEndedRef.current = {};
      remoteScrubbingRef.current = false;
      const both = isBothClipsPayload(payload ?? {}, lockModeRef.current);
      const nextPlaying = playStateFromPayload(payload ?? {});
      syncTrace("rx", "PLAY_PAUSE", { isPlaying: nextPlaying, both, progress: payload?.progress, sentAt: payload?.sentAt, serverTs: payload?.serverTs });
      // Web coach always sends progress on play — seek before play (same process).
      const progressRaw = seekProgressFromPayload(payload ?? {}) ?? undefined;
      const skew = nextPlaying ? skewSeconds(sentAtFromPayload(payload ?? {})) : 0;
      const progress =
        typeof progressRaw === "number" ? progressRaw + skew : undefined;
      if (typeof progress === "number") {
        const stampVid = clipIdFromPayload(payload ?? {});
        if (stampVid) remoteStampRef.current[String(stampVid)] = { progress, at: Date.now() };
      }
      const lockRaw = payload?.lockProgresses;
      const lockFromPlay: [number, number] | undefined =
        Array.isArray(lockRaw) &&
        typeof lockRaw[0] === "number" &&
        typeof lockRaw[1] === "number"
          ? [
              (Number(lockRaw[0]) || 0) + skew,
              (Number(lockRaw[1]) || 0) + skew,
            ]
          : undefined;
      if (both) {
        if (selectedClipsRef.current.length === 0) {
          pendingRemotePlayRef.current = {
            both: true,
            playing: nextPlaying,
            progress,
            lockProgresses: lockFromPlay,
          };
          return;
        }
        // Seek + clear scrub before toggling play so expo-video doesn't stall.
        if (lockFromPlay) {
          setLockProgresses(lockFromPlay);
          setSeekHint({
            videoId: "",
            progress: progress ?? lockFromPlay[0],
            receivedAt: Date.now(),
            lockProgresses: lockFromPlay,
            scrubbing: false,
          });
          publishClipScrub({
            videoId: "",
            progressSec: progress ?? lockFromPlay[0],
            scrubbing: false,
            lockProgresses: lockFromPlay,
            both: true,
            playing: nextPlaying,
          });
        } else if (typeof progress === "number") {
          setSeekHint({
            videoId: "",
            progress,
            receivedAt: Date.now(),
            scrubbing: false,
          });
          publishClipScrub({
            videoId: "",
            progressSec: progress,
            scrubbing: false,
            both: true,
            playing: nextPlaying,
          });
        } else {
          setSeekHint((prev) =>
            prev ? { ...prev, scrubbing: false, receivedAt: Date.now() } : prev
          );
        }
        // Don't leave a stale pending play after applying while already locked.
        pendingPlayAfterLockRef.current = null;
        setIsPlaying(nextPlaying);
        if (!nextPlaying) {
          setPlayingByClipId({});
        } else {
          applyPlayingMapForAllClips(true);
        }
        return;
      }
      let vid = clipIdFromPayload(payload ?? {});
      if (!vid) {
        const idx = clipIndexFromLegacyNumber(payload ?? {});
        if (idx != null) {
          const clip = selectedClipsRef.current[idx];
          if (clip) vid = clipIdOf(clip);
        }
      }
      if (!vid) return;
      if (selectedClipsRef.current.length === 0) {
        pendingRemotePlayRef.current = {
          both: false,
          videoId: vid,
          playing: nextPlaying,
          progress,
        };
        return;
      }
      // Pause immediately; play seeks first then arms playing state.
      if (typeof progress === "number") {
        lastProgressByClipId.current[vid] = progress;
        setSeekHint({
          videoId: vid,
          progress,
          receivedAt: Date.now(),
          scrubbing: false,
        });
        publishClipScrub({
          videoId: vid,
          progressSec: progress,
          scrubbing: false,
          playing: nextPlaying,
        });
      } else {
        setSeekHint((prev) =>
          prev && String(prev.videoId) === String(vid)
            ? { ...prev, scrubbing: false, receivedAt: Date.now() }
            : prev
        );
      }
      if (nextPlaying) {
        setPlayingByClipId({ [vid]: true });
        setActiveClipId(vid);
        setIsPlaying(true);
      } else {
        setPlayingByClipId((prev) => ({
          ...prev,
          ...(vid ? { [vid]: false } : {}),
        }));
        setIsPlaying(false);
      }
    };

    const onTime = (payload: any) => {
      if (!matchesSession(payload) || !isFromPeer(payload)) return;
      const progressRaw = seekProgressFromPayload(payload ?? {});
      if (progressRaw == null) return;
      const lockFromPayload =
        Array.isArray(payload?.lockProgresses) && payload.lockProgresses.length >= 2
          ? ([
              Number(payload.lockProgresses[0]) || 0,
              Number(payload.lockProgresses[1]) || 0,
            ] as [number, number])
          : undefined;
      const both = payload?.both === true || !!lockFromPayload;
      let vid = clipIdFromPayload(payload ?? {});
      if (!vid) {
        const idx = clipIndexFromLegacyNumber(payload ?? {});
        if (idx != null) {
          const clip = selectedClipsRef.current[idx];
          if (clip) vid = clipIdOf(clip);
        }
      }
      // Locked dual can omit / blank videoId — still apply both panes.
      if (!vid && !both) return;
      if (vid) lastProgressByClipId.current[vid] = progressRaw;
      const isScrubbing = payload?.scrubbing === true;
      const playingHeartbeat = payload?.playing === true || payload?.heartbeat === true;
      // A seek / commit (not a heartbeat) means the trainer moved: a locally-ended clip may play again.
      if (!playingHeartbeat) locallyEndedRef.current = {};
      // Honor explicit scrubbing. Only invent scrub for peers that omit the flag
      // (legacy web) so expo-video paints frames while the trainer drags.
      const scrubLikeWeb =
        typeof payload?.scrubbing === "boolean"
          ? isScrubbing
          : !isTrainer && !playingHeartbeat;
      remoteScrubbingRef.current = scrubLikeWeb;
      if (!scrubLikeWeb) {
        syncTrace("rx", playingHeartbeat ? "TIME heartbeat" : "TIME commit", {
          progress: progressRaw,
          playing: payload?.playing,
          both,
          sentAt: payload?.sentAt,
          serverTs: payload?.serverTs,
        });
      }
      if (!scrubLikeWeb) {
        const at = Date.now();
        if (lockFromPayload) {
          selectedClipsRef.current.slice(0, 2).forEach((clip, i) => {
            remoteStampRef.current[String(clipIdOf(clip))] = { progress: lockFromPayload[i], at };
          });
        } else if (vid) {
          remoteStampRef.current[String(vid)] = { progress: progressRaw, at };
        }
      }
      // Locked dual scrub: always apply both panes — do not drop on single-clip drift.
      if (!isTrainer && !both && vid) {
        const localProgress = lastLocalProgressRef.current[vid];
        const driftSec =
          LESSON_NETWORK_TIER_CONFIG[networkTierRef.current].clipDriftResyncSec;
        if (
          !shouldApplyTraineeRemoteSeek({
            isScrubbing: scrubLikeWeb,
            playingHeartbeat,
            remoteProgress: progressRaw,
            localProgress,
            driftResyncSec: driftSec,
          })
        ) {
          return;
        }
      }
      if (lockFromPayload) {
        for (let i = 0; i < 2; i++) {
          const clip = selectedClipsRef.current[i];
          const id = clip ? clipIdOf(clip) : null;
          if (id) lastProgressByClipId.current[String(id)] = lockFromPayload[i];
        }
      }
      if (!isTrainer && !scrubLikeWeb && typeof payload?.playing === "boolean") {
        const endedIds = both
          ? selectedClipsRef.current.map(clipIdOf)
          : vid
            ? [vid]
            : [];
        const localPlaying = both
          ? isPlayingRef.current
          : !!(vid && playingByClipIdRef.current[vid]);
        const heal = shouldHealPlayState({
          scrubbing: false,
          remotePlaying: payload.playing,
          localPlaying,
          localClipEnded: endedIds.some((id) => locallyEndedRef.current[String(id)]),
        });
        if (heal !== null) {
          syncTrace("rx", "heal play state", { heal, localPlaying, progress: progressRaw, both });
          if (both) {
            setIsPlaying(heal);
            if (heal) applyPlayingMapForAllClips(true);
            else setPlayingByClipId({});
          } else if (vid) {
            setIsPlaying(heal);
            if (heal) setPlayingByClipId({ [vid]: true });
            else setPlayingByClipId((prev) => ({ ...prev, [vid]: false }));
          }
        }
      }
      publishClipScrub({
        videoId: both ? "" : vid ?? "",
        progressSec: progressRaw,
        scrubbing: scrubLikeWeb,
        lockProgresses: lockFromPayload,
        both,
      });
      const hint: NonNullable<SeekHint> = {
        videoId: both ? "" : vid ?? "",
        progress: progressRaw,
        receivedAt: Date.now(),
        scrubbing: scrubLikeWeb,
        ...(lockFromPayload ? { lockProgresses: lockFromPayload } : {}),
      };
      if (scrubLikeWeb) {
        pendingScrub = { hint, lock: lockFromPayload };
        if (!scrubTimer) scrubTimer = setTimeout(flushPendingScrub, TRAINEE_SCRUB_STATE_MS);
        return;
      }
      dropPendingScrub();
      setSeekHint(hint);
      if (lockFromPayload) {
        setLockProgresses(lockFromPayload);
      }
    };

    const onHide = (payload: any) => {
      if (!matchesSession(payload)) return;
      const videoType = payload?.videoType;
      if (!videoType) return;
      setHiddenVideos((prev) => applyVideoTypeHide(prev, String(videoType), true));
    };

    const onShow = (payload: any) => {
      if (!matchesSession(payload)) return;
      const videoType = payload?.videoType;
      if (!videoType) return;
      setHiddenVideos((prev) => applyVideoTypeHide(prev, String(videoType), false));
    };

    const onLockMode = (payload: any) => {
      if (!matchesSession(payload) || !isFromPeer(payload)) return;
      dropPendingScrub();
      const nextLocked = readLockMode(payload, false);
      lockModeRef.current = nextLocked;
      setLockMode(nextLocked);
      if (!nextLocked) {
        setLockProgresses([0, 0]);
        setLockPoint(0);
        pendingPlayAfterLockRef.current = null;
        return;
      }
      const fromPayload =
        Array.isArray(payload?.lockProgresses) && payload.lockProgresses.length >= 2
          ? ([
              Number(payload.lockProgresses[0]) || 0,
              Number(payload.lockProgresses[1]) || 0,
            ] as [number, number])
          : null;
      const lockFromPerClip = (): [number, number] => {
        const clips = selectedClipsRef.current;
        const read = (idx: 0 | 1) => {
          const clip = clips[idx];
          const id = clip ? clipIdOf(clip) : null;
          if (!id) return 0;
          const p = lastProgressByClipId.current[String(id)];
          return typeof p === "number" && Number.isFinite(p) ? p : 0;
        };
        return [read(0), read(1)];
      };
      const lockFromPayload =
        fromPayload ??
        (typeof payload?.lockPoint === "number" && Number.isFinite(payload.lockPoint)
          ? ([payload.lockPoint, payload.lockPoint] as [number, number])
          : lockFromPerClip());
      setLockProgresses(lockFromPayload);
      setLockPoint(lockFromPayload[0]);
      for (let i = 0; i < 2; i++) {
        const clip = selectedClipsRef.current[i];
        const id = clip ? clipIdOf(clip) : null;
        if (id) lastProgressByClipId.current[String(id)] = lockFromPayload[i];
      }
      setSeekHint({
        videoId: "",
        progress: lockFromPayload[0],
        receivedAt: Date.now(),
        lockProgresses: lockFromPayload,
        scrubbing: false,
      });
      publishClipScrub({
        videoId: "",
        progressSec: lockFromPayload[0],
        scrubbing: false,
        lockProgresses: lockFromPayload,
        both: true,
      });
      const pending = pendingPlayAfterLockRef.current;
      if (pending != null) {
        pendingPlayAfterLockRef.current = null;
        setIsPlaying(pending);
        if (pending) applyPlayingMapForAllClips(true);
        else setPlayingByClipId({});
      }
    };

    const onFullscreen = (payload: any) => {
      if (
        !shouldApplyRemoteSocketEvent(payload, {
          sessionId,
          myUserId: fromUserId,
          isTrainer,
        })
      ) {
        return;
      }
      const on = !!(payload?.isFullscreen ?? payload?.isMaximized);
      const mode = payload?.layoutMode as ClipLayoutMode | undefined;
      const idx = payload?.clipIndex;
      if (idx === 0 || idx === 1) {
        setClipFocusIndex(on ? idx : null);
      } else if (!on) {
        setClipFocusIndex(null);
      }
      setClipFullscreen(on);
      setLayoutMode(
        mode === "clipFullscreen" || mode === "stacked" || mode === "default"
          ? mode
          : on
            ? "clipFullscreen"
            : "default"
      );
    };

    const onZoomPan = (payload: any) => {
      if (
        !shouldApplyRemoteSocketEvent(payload, {
          sessionId,
          myUserId: fromUserId,
          isTrainer,
        })
      ) {
        return;
      }
      const videoId = String(payload?.videoId ?? payload?.clipId ?? "");
      if (!videoId) return;
      const zoomRaw = typeof payload?.zoom === "number" ? payload.zoom : NaN;
      const nextZoom = Number.isFinite(zoomRaw)
        ? Math.max(1, Math.min(5, zoomRaw))
        : 1;
      const frame = clipFrameSizesRef.current[videoId];
      let nextPan: PanPoint = { x: 0, y: 0 };
      if (
        frame &&
        typeof payload?.panNx === "number" &&
        typeof payload?.panNy === "number"
      ) {
        nextPan = panFromNormalized(
          payload.panNx,
          payload.panNy,
          frame.w,
          frame.h,
          nextZoom
        );
      } else {
        const pan = payload?.pan;
        if (pan && typeof pan.x === "number" && typeof pan.y === "number") {
          nextPan = frame
            ? clampPanForFrame({ x: pan.x, y: pan.y }, frame.w, frame.h, nextZoom)
            : { x: pan.x, y: pan.y };
        }
      }
      const panNorm =
        frame && nextZoom > 1
          ? panToNormalized(nextPan, frame.w, frame.h, nextZoom)
          : { panNx: 0, panNy: 0 };
      setZoomPanByVideoId((prev) => {
        const cur = prev[videoId] ?? { zoom: 1, pan: { x: 0, y: 0 } };
        return {
          ...prev,
          [videoId]: {
            zoom: Number.isFinite(zoomRaw) ? nextZoom : cur.zoom,
            pan: nextPan,
            panNx: panNorm.panNx,
            panNy: panNorm.panNy,
          },
        };
      });
    };

    const onPlaybackRate = (payload: any) => {
      if (
        !shouldApplyRemoteSocketEvent(payload, {
          sessionId,
          myUserId: fromUserId,
          isTrainer,
        })
      ) {
        return;
      }
      const videoId = String(payload?.videoId ?? "");
      if (!videoId) return;
      const rate = normalizeClipPlaybackRate(payload?.playbackRate);
      setPlaybackRateByVideoId((prev) => ({ ...prev, [videoId]: rate }));
    };

    socket.on(CLIP_EVENTS.ON_VIDEO_SELECT, onSelect);
    socket.on(CLIP_EVENTS.ON_VIDEO_PLAY_PAUSE, onPlayPause);
    socket.on(CLIP_EVENTS.ON_VIDEO_TIME, onTime);
    socket.on(CLIP_EVENTS.ON_VIDEO_HIDE, onHide);
    socket.on(CLIP_EVENTS.ON_VIDEO_SHOW, onShow);
    socket.on(CLIP_EVENTS.TOGGLE_LOCK_MODE, onLockMode);
    socket.on(CLIP_EVENTS.TOGGLE_FULL_SCREEN, onFullscreen);
    socket.on(CLIP_EVENTS.ON_VIDEO_ZOOM_PAN, onZoomPan);
    socket.on(CLIP_EVENTS.ON_VIDEO_PLAYBACK_RATE, onPlaybackRate);

    return () => {
      dropPendingScrub();
      socket.off(CLIP_EVENTS.ON_VIDEO_SELECT, onSelect);
      socket.off(CLIP_EVENTS.ON_VIDEO_PLAY_PAUSE, onPlayPause);
      socket.off(CLIP_EVENTS.ON_VIDEO_TIME, onTime);
      socket.off(CLIP_EVENTS.ON_VIDEO_HIDE, onHide);
      socket.off(CLIP_EVENTS.ON_VIDEO_SHOW, onShow);
      socket.off(CLIP_EVENTS.TOGGLE_LOCK_MODE, onLockMode);
      socket.off(CLIP_EVENTS.TOGGLE_FULL_SCREEN, onFullscreen);
      socket.off(CLIP_EVENTS.ON_VIDEO_ZOOM_PAN, onZoomPan);
      socket.off(CLIP_EVENTS.ON_VIDEO_PLAYBACK_RATE, onPlaybackRate);
    };
  }, [
    socket,
    sessionId,
    fromUserId,
    isTrainer,
    matchesSession,
    flushPendingRemotePlay,
    applyPlayingMapForAllClips,
  ]);

  const isClipPlaying = useCallback(
    (clipId: string | null | undefined) => {
      if (!clipId) return false;
      if (lockMode && selectedClips.length >= 2) return isPlaying;
      return !!playingByClipId[String(clipId)];
    },
    [isPlaying, lockMode, playingByClipId, selectedClips.length]
  );

  const clipFrameSizeOf = useCallback((videoId: string | null | undefined) => {
    if (!videoId) return undefined;
    return clipFrameSizesRef.current[String(videoId)];
  }, []);

  const registerClipFrameSize = useCallback((videoId: string, w: number, h: number) => {
    if (!videoId || w <= 0 || h <= 0) return;
    const id = String(videoId);
    clipFrameSizesRef.current[id] = { w, h };
    setZoomPanByVideoId((prev) => {
      const cur = prev[id];
      if (!cur) return prev;
      if (typeof cur.panNx === "number" && typeof cur.panNy === "number") {
        const pan = panFromNormalized(cur.panNx, cur.panNy, w, h, cur.zoom);
        if (pan.x === cur.pan.x && pan.y === cur.pan.y) return prev;
        return { ...prev, [id]: { ...cur, pan } };
      }
      if (cur.zoom <= 1) return prev;
      const pan = clampPanForFrame(cur.pan, w, h, cur.zoom);
      if (pan.x === cur.pan.x && pan.y === cur.pan.y) return prev;
      return { ...prev, [id]: { ...cur, pan } };
    });
  }, []);

  const emitZoomPan = useCallback(
    (videoId: string, zoom: number, pan: PanPoint) => {
      if (!socket || !sessionId || !videoId) return;
      const frame = clipFrameSizesRef.current[String(videoId)];
      const { panNx, panNy } = frame
        ? panToNormalized(pan, frame.w, frame.h, zoom)
        : { panNx: 0, panNy: 0 };
      socket.emit(CLIP_EVENTS.ON_VIDEO_ZOOM_PAN, {
        videoId,
        zoom,
        pan,
        panNx,
        panNy,
        userInfo,
        sessionId,
      });
    },
    [socket, sessionId, userInfo]
  );

  const flushZoomPanEmit = useCallback(
    (videoId: string) => {
      const id = String(videoId);
      if (zoomPanEmitTimerRef.current[id]) {
        clearTimeout(zoomPanEmitTimerRef.current[id]);
        delete zoomPanEmitTimerRef.current[id];
      }
      const pending = pendingZoomPanEmitRef.current[id];
      if (pending) {
        emitZoomPan(id, pending.zoom, pending.pan);
        delete pendingZoomPanEmitRef.current[id];
      }
    },
    [emitZoomPan]
  );

  const queueZoomPanEmit = useCallback(
    (videoId: string, zoom: number, pan: PanPoint) => {
      const id = String(videoId);
      pendingZoomPanEmitRef.current[id] = { zoom, pan };
      if (zoomPanEmitTimerRef.current[id]) return;
      zoomPanEmitTimerRef.current[id] = setTimeout(() => {
        const pending = pendingZoomPanEmitRef.current[id];
        if (pending) {
          emitZoomPan(id, pending.zoom, pending.pan);
          delete pendingZoomPanEmitRef.current[id];
        }
        delete zoomPanEmitTimerRef.current[id];
      }, 36);
    },
    [emitZoomPan]
  );

  const writeZoomPanState = useCallback(
    (videoId: string, zoom: number, pan: PanPoint) => {
      const id = String(videoId);
      const nextZoom = Math.max(1, Math.min(5, zoom));
      const frame = clipFrameSizesRef.current[id];
      let clamped = pan;
      if (nextZoom <= 1) {
        clamped = { x: 0, y: 0 };
      } else if (frame) {
        clamped = clampPanForFrame(pan, frame.w, frame.h, nextZoom);
      }
      const panNorm =
        frame && nextZoom > 1
          ? panToNormalized(clamped, frame.w, frame.h, nextZoom)
          : { panNx: 0, panNy: 0 };
      setZoomPanByVideoId((prev) => ({
        ...prev,
        [id]: {
          zoom: nextZoom,
          pan: clamped,
          panNx: panNorm.panNx,
          panNy: panNorm.panNy,
        },
      }));
      return { zoom: nextZoom, pan: clamped };
    },
    []
  );

  const emitPlaybackRate = useCallback(
    (videoId: string, rate: number) => {
      if (!socket || !sessionId || !videoId) return;
      const playbackRate = normalizeClipPlaybackRate(rate);
      socket.emit(CLIP_EVENTS.ON_VIDEO_PLAYBACK_RATE, {
        videoId,
        playbackRate,
        userInfo,
        sessionId,
      });
    },
    [socket, sessionId, userInfo]
  );

  const setPlaybackRate = useCallback(
    (videoId: string, rate: number) => {
      if (!isTrainer || !videoId) return;
      const id = String(videoId);
      const playbackRate = normalizeClipPlaybackRate(rate);
      setPlaybackRateByVideoId((prev) => ({ ...prev, [id]: playbackRate }));
      emitPlaybackRate(id, playbackRate);
    },
    [emitPlaybackRate, isTrainer]
  );

  const cyclePlaybackRate = useCallback(
    (videoId: string) => {
      if (!isTrainer || !videoId) return;
      const id = String(videoId);
      setPlaybackRateByVideoId((prev) => {
        const next = nextClipPlaybackRate(prev[id] ?? 1);
        emitPlaybackRate(id, next);
        return { ...prev, [id]: next };
      });
    },
    [emitPlaybackRate, isTrainer]
  );

  const bumpZoom = useCallback(
    (videoId: string, delta: number) => {
      if (!videoId) return;
      const id = String(videoId);
      const cur = zoomPanByVideoId[id] ?? { zoom: 1, pan: { x: 0, y: 0 } };
      const nextZoom = Math.max(1, Math.min(5, cur.zoom + delta));
      const frame = clipFrameSizesRef.current[id];
      let nextPan = cur.pan;
      if (nextZoom <= 1) {
        nextPan = { x: 0, y: 0 };
      } else if (frame) {
        nextPan = clampPanForFrame(cur.pan, frame.w, frame.h, nextZoom);
      }
      const applied = writeZoomPanState(id, nextZoom, nextPan);
      if (isTrainer) {
        emitZoomPan(id, applied.zoom, applied.pan);
      }
    },
    [emitZoomPan, isTrainer, writeZoomPanState, zoomPanByVideoId]
  );

  const setZoomPan = useCallback(
    (
      videoId: string,
      zoom: number,
      pan: PanPoint,
      options?: { emitSocket?: ZoomPanEmitMode }
    ) => {
      if (!videoId) return;
      const id = String(videoId);
      const applied = writeZoomPanState(id, zoom, pan);
      if (!isTrainer || options?.emitSocket === false) return;
      if (options?.emitSocket === "immediate") {
        flushZoomPanEmit(id);
        emitZoomPan(id, applied.zoom, applied.pan);
        return;
      }
      queueZoomPanEmit(id, applied.zoom, applied.pan);
    },
    [emitZoomPan, flushZoomPanEmit, isTrainer, queueZoomPanEmit, writeZoomPanState]
  );

  const setActiveClip = useCallback((clipId: string, playbackUrl?: string | null) => {
    setActiveClipId(clipId);
    if (playbackUrl != null) setActiveClipUrl(playbackUrl);
  }, []);

  const clearLockMode = useCallback(
    (emitSocket: boolean) => {
      lockModeRef.current = false;
      setLockMode(false);
      pendingPlayAfterLockRef.current = null;
      if (!emitSocket || !socket || !isTrainer) return;
      socket.emit(CLIP_EVENTS.TOGGLE_LOCK_MODE, {
        ...buildLockModeFields(false),
        lockPoint: 0,
        lockProgresses: [0, 0],
        userInfo,
        sessionId,
      });
    },
    [isTrainer, sessionId, socket, userInfo]
  );

  const emitSelectClips = useCallback(
    (clips: ClipRecord[], options?: { emitSocket?: boolean }) => {
      // Either side may drive clip selection (trainee shares booking clips to trainer on mobile).
      const shouldEmit = options?.emitSocket !== false && !!socket;
      const normalized = normalizeClipsFromSocket(clips)
        .filter(Boolean)
        /**
         * Ensure deterministic ordering so both devices agree on "best" clip(s)
         * even when lists include mixed sources (enthusiast + expert libraries).
         */
        .sort((a, b) => {
          const pa = isPlayableVideoClip(a) ? 1 : 0;
          const pb = isPlayableVideoClip(b) ? 1 : 0;
          if (pa !== pb) return pb - pa;
          const ea =
            typeof a?.playbackUrl === "string" || typeof a?.video_url === "string" ? 1 : 0;
          const eb =
            typeof b?.playbackUrl === "string" || typeof b?.video_url === "string" ? 1 : 0;
          if (ea !== eb) return eb - ea;
          const na = String(a?.file_name ?? a?.filename ?? a?.name ?? "");
          const nb = String(b?.file_name ?? b?.filename ?? b?.name ?? "");
          const ma = /\.mp4(\?|$)/i.test(na) ? 1 : 0;
          const mb = /\.mp4(\?|$)/i.test(nb) ? 1 : 0;
          return mb - ma;
        })
        .slice(0, 2);
      const selectionChanged = !sameClipSelectionIds(selectedClipsRef.current, normalized);
      applyClipsToState(
        normalized,
        setSelectedClips,
        setActiveClipId,
        setActiveClipUrl,
        setIsPlaying,
        setPlayingByClipId,
        setPlaybackRateByVideoId
      );
      // A new clip set never inherits the previous pair's lock.
      if (selectionChanged || normalized.length < 2) {
        clearLockMode(shouldEmit && lockModeRef.current);
      }
      if (!shouldEmit) return;
      socket!.emit(CLIP_EVENTS.ON_VIDEO_SELECT, {
        type: "clips",
        videos: normalized,
        userInfo,
        sessionId,
      });
    },
    [clearLockMode, socket, userInfo, sessionId]
  );

  const selectClip = useCallback(
    (clipId: string | null, playbackUrl?: string | null, clipObject?: ClipRecord | null) => {
      if (!clipId) {
        emitSelectClips([]);
        return;
      }
      const clip: ClipRecord =
        clipObject ??
        ({
          _id: clipId,
          video_url: playbackUrl ?? undefined,
        } as ClipRecord);
      const url = playbackUrl ?? getClipPlaybackUrl(clip) ?? null;
      emitSelectClips([{ ...clip, _id: clipId, video_url: url, playbackUrl: url }]);
    },
    [emitSelectClips]
  );

  const preloadBookingClips = useCallback(
    (clips: ClipRecord[], options?: { force?: boolean; emitSocket?: boolean }) => {
      if (bookingPreloadedRef.current && !options?.force) return;
      const playable = clips.filter((c) => isPlayableVideoClip(c) && resolveClipPlayback(c).url).slice(0, 2);
      if (playable.length === 0) return;
      bookingPreloadedRef.current = true;
      const shouldEmit = options?.emitSocket ?? isTrainer;
      emitSelectClips(playable, { emitSocket: shouldEmit });
    },
    [emitSelectClips, isTrainer]
  );

  /** Trainee mid-lesson share — persist is handled by the screen; this broadcasts. */
  const broadcastClipsMidLesson = useCallback(
    (clips: ClipRecord[]) => {
      bookingPreloadedRef.current = true;
      emitSelectClips(clips, { emitSocket: true });
    },
    [emitSelectClips]
  );

  const togglePlay = useCallback(
    (next?: boolean, videoIdOverride?: string | null, options?: { emitSocket?: boolean }) => {
      // Trainee may only run the local, no-emit variant (clearing stale play state at clip end).
      if (!isTrainer && options?.emitSocket !== false) return;
      if (!isTrainer && next === false) {
        const endedIds = lockMode ? selectedClips.map(clipIdOf) : [videoIdOverride ?? ""];
        for (const id of endedIds) if (id) locallyEndedRef.current[String(id)] = true;
      }
      const shouldEmit = isTrainer && options?.emitSocket !== false && !!socket;
      const bothLocked = lockMode && selectedClips.length >= 2;
      const vid =
        videoIdOverride ??
        activeClipId ??
        (selectedClips[0] ? clipIdOf(selectedClips[0]) : null);
      if (!vid && !bothLocked) return;
      if (bothLocked) {
        const nextState = typeof next === "boolean" ? next : !isPlaying;
        // Web emits progress + lockProgresses on play so peers seek then play.
        const p0 =
          lastProgressByClipId.current[
            selectedClips[0] ? String(clipIdOf(selectedClips[0])) : ""
          ] ?? lockProgresses[0];
        const p1 =
          lastProgressByClipId.current[
            selectedClips[1] ? String(clipIdOf(selectedClips[1])) : ""
          ] ?? lockProgresses[1];
        const lockSnap: [number, number] = [
          Number.isFinite(p0) ? p0 : lockProgresses[0],
          Number.isFinite(p1) ? p1 : lockProgresses[1],
        ];
        if (isTrainer && shouldEmit) {
          syncTrace("tx", "PLAY_PAUSE locked", { isPlaying: nextState, progress: lockSnap[0], lockProgresses: lockSnap });
          socket.emit(
            CLIP_EVENTS.ON_VIDEO_PLAY_PAUSE,
            buildPlayPauseEmitPayload({
              isPlaying: nextState,
              both: true,
              videoId: vid,
              userInfo,
              sessionId,
              progress: lockSnap[0],
              lockProgresses: lockSnap,
              sentAt: Date.now(),
            })
          );
        }
        setIsPlaying(nextState);
        if (!nextState) setPlayingByClipId({});
        else applyPlayingMapForAllClips(true);
        // Clear residual scrub so ClipPlayer will accept play after a drag. Keep
        // receivedAt: it is ClipPlayer's seek nonce, and bumping it re-seeks the
        // local player to this (stale) hint — the clip jumps back on pause/play.
        setSeekHint((prev) => (prev?.scrubbing ? { ...prev, scrubbing: false } : prev));
        return;
      }
      if (!vid) return;
      const current = playingByClipId[vid] ?? false;
      const nextState = typeof next === "boolean" ? next : !current;
      const progress = lastProgressByClipId.current[String(vid)];
      if (isTrainer && shouldEmit) {
        syncTrace("tx", "PLAY_PAUSE", { isPlaying: nextState, progress, videoId: vid });
        socket.emit(
          CLIP_EVENTS.ON_VIDEO_PLAY_PAUSE,
          buildPlayPauseEmitPayload({
            isPlaying: nextState,
            both: false,
            videoId: vid,
            userInfo,
            sessionId,
            progress: typeof progress === "number" ? progress : undefined,
            sentAt: Date.now(),
          })
        );
      }
      // Unlocked play must keep isPlaying in sync — heartbeats/progress gate on it.
      setIsPlaying(nextState);
      if (nextState) {
        setPlayingByClipId({ [vid]: true });
      } else {
        setPlayingByClipId((prev) => ({ ...prev, [vid]: false }));
      }
      setActiveClipId(vid);
      // Same as the locked path: clear scrubbing only, never bump the seek nonce.
      setSeekHint((prev) =>
        prev && prev.scrubbing && String(prev.videoId) === String(vid)
          ? { ...prev, scrubbing: false }
          : prev
      );
    },
    [
      activeClipId,
      isPlaying,
      isTrainer,
      lockMode,
      lockProgresses,
      applyPlayingMapForAllClips,
      playingByClipId,
      selectedClips,
      sessionId,
      socket,
      userInfo,
    ]
  );

  /** Mid-drag React state (seekHint / lockProgresses) only needs a refresh a few times a second. */
  const lastScrubStateAt = useRef(0);
  const trailingScrubTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trailingScrubPayload = useRef<Record<string, unknown> | null>(null);

  /** Throttled mid-drag emit with a trailing send, so the last position before a pause is never dropped. */
  const emitScrubMove = useCallback(
    (payload: Record<string, unknown>) => {
      if (!socket) return;
      const now = Date.now();
      if (shouldEmitTrainerScrub(now, lastScrubSeekEmit.current)) {
        lastScrubSeekEmit.current = now;
        trailingScrubPayload.current = null;
        socket.emit(CLIP_EVENTS.ON_VIDEO_TIME, payload);
        return;
      }
      trailingScrubPayload.current = payload;
      if (trailingScrubTimer.current) return;
      trailingScrubTimer.current = setTimeout(() => {
        trailingScrubTimer.current = null;
        const pending = trailingScrubPayload.current;
        trailingScrubPayload.current = null;
        if (!pending || !scrubActiveRef.current) return;
        lastScrubSeekEmit.current = Date.now();
        socket.emit(CLIP_EVENTS.ON_VIDEO_TIME, pending);
      }, TRAINER_SCRUB_EMIT_MS);
    },
    [socket]
  );

  /** A commit supersedes any queued mid-drag payload. */
  const cancelTrailingScrub = useCallback(() => {
    trailingScrubPayload.current = null;
    if (trailingScrubTimer.current) {
      clearTimeout(trailingScrubTimer.current);
      trailingScrubTimer.current = null;
    }
  }, []);

  /**
   * First move of a timeline drag: pause here and tell the peer once. Pausing at the *start*
   * (not on release) keeps the heartbeat from replaying a stale position mid-drag and means
   * tap-seeks / replay seeks never change play state. Unlocked dual only stops the dragged clip.
   */
  const pauseAtScrubStart = useCallback(
    (videoId: string | null, progress: number, lockProgresses?: [number, number]) => {
      if (lockProgresses) {
        setIsPlaying(false);
        setPlayingByClipId({});
      } else if (videoId) {
        const othersPlaying = Object.entries(playingByClipIdRef.current).some(
          ([id, on]) => on && id !== String(videoId)
        );
        setPlayingByClipId((prev) => ({ ...prev, [videoId]: false }));
        if (!othersPlaying) setIsPlaying(false);
      }
      if (!isTrainer || !socket) return;
      const payload = buildPlayPauseEmitPayload({
        isPlaying: false,
        both: !!lockProgresses,
        videoId,
        userInfo,
        sessionId,
        progress,
        ...(lockProgresses ? { lockProgresses } : {}),
        sentAt: Date.now(),
      });
      syncTrace("tx", "PLAY_PAUSE scrub-start", { isPlaying: false, progress, both: !!lockProgresses });
      socket.emit(CLIP_EVENTS.ON_VIDEO_PLAY_PAUSE, payload);
    },
    [isTrainer, sessionId, socket, userInfo]
  );

  const seek = useCallback(
    (progressSeconds: number, options?: { forceEmit?: boolean; videoId?: string }) => {
      if (!isTrainer) return;
      const bothLocked = lockMode && selectedClips.length >= 2;
      const vid = options?.videoId ?? activeClipId;
      if (!vid && !bothLocked) return;
      const now = Date.now();
      const isCommit = options?.forceEmit !== false;
      // PLAY / heartbeats read this — a stale value made the trainee seek back to the old position.
      if (vid) lastProgressByClipId.current[String(vid)] = progressSeconds;
      const startedScrub = !isCommit && !scrubActiveRef.current;
      if (startedScrub) {
        scrubActiveRef.current = true;
        pauseAtScrubStart(vid ?? null, progressSeconds);
      } else if (isCommit) {
        scrubActiveRef.current = false;
        cancelTrailingScrub();
      }
      // The scrub bus drives the local player; React state only needs the start, ~8Hz updates and the commit.
      const updateState = isCommit || startedScrub || now - lastScrubStateAt.current >= 120;
      if (updateState) {
        lastScrubStateAt.current = now;
        if (bothLocked) {
          const paneIdx = options?.videoId
            ? selectedClips.findIndex((c) => clipIdOf(c) === String(options.videoId))
            : -1;
          if (paneIdx === 0 || paneIdx === 1) {
            setLockProgresses((prev) => {
              const next: [number, number] = [...prev];
              next[paneIdx] = progressSeconds;
              return next;
            });
          }
        }
        setSeekHint({
          videoId: vid ?? "",
          progress: progressSeconds,
          receivedAt: now,
          scrubbing: !isCommit,
        });
      }
      // Same tick as web `video.currentTime = progress` before socket emit.
      publishClipScrub({
        videoId: vid ?? "",
        progressSec: progressSeconds,
        scrubbing: !isCommit,
      });
      if (!socket) return;
      const payload = {
        videoId: bothLocked ? (options?.videoId ?? vid ?? undefined) : (vid ?? undefined),
        progress: progressSeconds,
        both: false,
        scrubbing: !isCommit,
        userInfo,
        sessionId,
      };
      if (isCommit) {
        lastSeekEmit.current = now;
        lastScrubSeekEmit.current = now;
        syncTrace("tx", "TIME commit", { progress: progressSeconds, videoId: vid });
        socket.emit(CLIP_EVENTS.ON_VIDEO_TIME, payload);
        return;
      }
      emitScrubMove(payload);
    },
    [
      activeClipId,
      cancelTrailingScrub,
      emitScrubMove,
      isTrainer,
      lockMode,
      pauseAtScrubStart,
      selectedClips.length,
      sessionId,
      socket,
      userInfo,
    ]
  );

  /** Shared locked dual-clip timeline — updates both panes and syncs lockProgresses. */
  const seekLocked = useCallback(
    (progresses: [number, number], options?: { forceEmit?: boolean }) => {
      if (!isTrainer || !lockMode || selectedClips.length < 2) return;
      const [p0, p1] = progresses;
      const now = Date.now();
      const clip0 = selectedClips[0];
      const clip1 = selectedClips[1];
      const id0 = clip0 ? clipIdOf(clip0) : null;
      const id1 = clip1 ? clipIdOf(clip1) : null;
      const isCommit = options?.forceEmit !== false;
      if (id0) lastProgressByClipId.current[id0] = p0;
      if (id1) lastProgressByClipId.current[id1] = p1;
      const startedScrub = !isCommit && !scrubActiveRef.current;
      if (startedScrub) {
        scrubActiveRef.current = true;
        pauseAtScrubStart(id0 ?? id1 ?? null, p0, [p0, p1]);
      } else if (isCommit) {
        scrubActiveRef.current = false;
        cancelTrailingScrub();
      }
      // The scrub bus drives the local players; React state only needs the start, ~8Hz updates and the commit.
      if (isCommit || startedScrub || now - lastScrubStateAt.current >= 120) {
        lastScrubStateAt.current = now;
        setLockProgresses([p0, p1]);
        setLockPoint(p0);
        setSeekHint({
          videoId: id0 ?? id1 ?? "",
          progress: p0,
          receivedAt: now,
          lockProgresses: [p0, p1],
          scrubbing: !isCommit,
        });
      }
      publishClipScrub({
        videoId: id0 ?? id1 ?? "",
        progressSec: p0,
        scrubbing: !isCommit,
        lockProgresses: [p0, p1],
        both: true,
      });
      if (!socket) return;
      const payload = buildLockedSeekSocketPayload({
        videoId: id0 ?? id1 ?? "",
        progress: p0,
        lockProgresses: [p0, p1],
        scrubbing: !isCommit,
        userInfo,
        sessionId,
      });
      if (isCommit) {
        lastSeekEmit.current = now;
        lastScrubSeekEmit.current = now;
        syncTrace("tx", "TIME commit locked", { progress: p0, lockProgresses: [p0, p1] });
        socket.emit(CLIP_EVENTS.ON_VIDEO_TIME, payload);
        return;
      }
      emitScrubMove(payload);
    },
    [
      cancelTrailingScrub,
      emitScrubMove,
      isTrainer,
      lockMode,
      pauseAtScrubStart,
      selectedClips,
      sessionId,
      socket,
      userInfo,
    ]
  );

  /** Local-only pause (no emit): used when live focus swaps so no clip autoplays behind it. */
  const pauseAllLocal = useCallback(() => {
    setIsPlaying(false);
    setPlayingByClipId({});
  }, []);

  const setVideoHidden = useCallback(
    (videoType: VideoHideType, hidden: boolean) => {
      setHiddenVideos((prev) => applyVideoTypeHide(prev, videoType, hidden));
      if (!isTrainer || !socket) return;
      socket.emit(hidden ? CLIP_EVENTS.ON_VIDEO_HIDE : CLIP_EVENTS.ON_VIDEO_SHOW, {
        videoType,
        userInfo,
        sessionId,
      });
    },
    [isTrainer, socket, userInfo, sessionId]
  );

  const toggleLockMode = useCallback(
    (opts?: {
      lockPoint?: number;
      progresses?: [number, number];
      durations?: [number, number];
    }) => {
      const next = !lockMode;
      let nextLockProgresses: [number, number] = lockProgresses;
      if (next && opts) {
        if (opts.progresses) {
          nextLockProgresses = opts.progresses;
        } else if (typeof opts.lockPoint === "number") {
          nextLockProgresses = [opts.lockPoint, opts.lockPoint];
        }
        setLockProgresses(nextLockProgresses);
        setLockPoint(nextLockProgresses[0]);
        setSeekHint({
          videoId: "",
          progress: nextLockProgresses[0],
          receivedAt: Date.now(),
          lockProgresses: nextLockProgresses,
          scrubbing: false,
        });
        publishClipScrub({
          videoId: "",
          progressSec: nextLockProgresses[0],
          scrubbing: false,
          lockProgresses: nextLockProgresses,
          both: true,
        });
      }
      lockModeRef.current = next;
      setLockMode(next);
      if (!next) {
        setLockProgresses([0, 0]);
        setLockPoint(0);
        pendingPlayAfterLockRef.current = null;
      }
      if (!isTrainer || !socket) return;
      socket.emit(CLIP_EVENTS.TOGGLE_LOCK_MODE, {
        ...buildLockModeFields(next),
        lockPoint: nextLockProgresses[0],
        lockProgresses: nextLockProgresses,
        userInfo,
        sessionId,
      });
    },
    [isTrainer, lockMode, lockPoint, lockProgresses, socket, userInfo, sessionId]
  );

  const setClipFocus = useCallback(
    (index: 0 | 1 | null) => {
      const next = index;
      const on = next != null;
      setClipFocusIndex(next);
      setClipFullscreen(on);
      setLayoutMode(on ? "clipFullscreen" : "default");
      if (!isTrainer || !socket) return;
      socket.emit(
        CLIP_EVENTS.TOGGLE_FULL_SCREEN,
        buildFullscreenPayload({
          on,
          clipIndex: next,
          userInfo,
          sessionId,
          layoutMode: on ? "clipFullscreen" : "default",
        })
      );
    },
    [isTrainer, socket, userInfo, sessionId]
  );

  const toggleClipFullscreen = useCallback(
    (clipIndex?: 0 | 1) => {
      if (clipIndex === 0 || clipIndex === 1) {
        const next = clipFocusIndex === clipIndex ? null : clipIndex;
        setClipFocus(next);
        return;
      }
      const next = !clipFullscreen;
      setClipFullscreen(next);
      setClipFocusIndex(null);
      setLayoutMode(next ? "clipFullscreen" : "default");
      if (!isTrainer || !socket) return;
      socket.emit(
        CLIP_EVENTS.TOGGLE_FULL_SCREEN,
        buildFullscreenPayload({ on: next, userInfo, sessionId })
      );
    },
    [clipFocusIndex, clipFullscreen, isTrainer, setClipFocus, socket, userInfo, sessionId]
  );

  const setLayout = useCallback(
    (mode: ClipLayoutMode) => {
      setLayoutMode(mode);
      const fs = mode === "clipFullscreen";
      setClipFullscreen(fs);
      if (!isTrainer || !socket) return;
      socket.emit(
        CLIP_EVENTS.TOGGLE_FULL_SCREEN,
        buildFullscreenPayload({
          on: fs,
          layoutMode: mode,
          userInfo,
          sessionId,
        })
      );
    },
    [isTrainer, socket, userInfo, sessionId]
  );

  const hideLiveCamera = useCallback(
    (hidden: boolean) => {
      setVideoHidden("live", hidden);
    },
    [setVideoHidden]
  );

  /** Re-broadcast clip UI state after trainer reconnects so trainee stays in sync. */
  const replayClipSocketState = useCallback(() => {
    if (!socket?.connected || !sessionId || !isTrainer) return;
    if (selectedClips.length > 0) {
      socket.emit(CLIP_EVENTS.ON_VIDEO_SELECT, {
        type: "clips",
        videos: selectedClips,
        userInfo,
        sessionId,
      });
    }
    Object.entries(zoomPanByVideoId).forEach(([videoId, zp]) => {
      emitZoomPan(videoId, zp.zoom, zp.pan);
    });
    Object.entries(playbackRateByVideoId).forEach(([videoId, rate]) => {
      emitPlaybackRate(videoId, rate);
    });
    if (lockMode) {
      socket.emit(CLIP_EVENTS.TOGGLE_LOCK_MODE, {
        ...buildLockModeFields(true),
        lockPoint: lockProgresses[0],
        lockProgresses,
        userInfo,
        sessionId,
      });
    }
    if (lockMode && selectedClips.length >= 2) {
      socket.emit(
        CLIP_EVENTS.ON_VIDEO_PLAY_PAUSE,
        buildPlayPauseEmitPayload({
          isPlaying,
          both: true,
          userInfo,
          sessionId,
          progress: lockProgresses[0],
          lockProgresses,
          sentAt: Date.now(),
        })
      );
    } else {
      // Replay paused clips too, otherwise a rejoiner keeps playing a clip the trainer paused.
      Object.entries(playingByClipId).forEach(([videoId, playing]) => {
        const progress = lastProgressByClipId.current[String(videoId)];
        socket.emit(
          CLIP_EVENTS.ON_VIDEO_PLAY_PAUSE,
          buildPlayPauseEmitPayload({
            isPlaying: !!playing,
            both: false,
            videoId,
            userInfo,
            sessionId,
            progress: typeof progress === "number" ? progress : undefined,
            sentAt: Date.now(),
          })
        );
      });
    }
    if (clipFocusIndex === 0 || clipFocusIndex === 1) {
      socket.emit(
        CLIP_EVENTS.TOGGLE_FULL_SCREEN,
        buildFullscreenPayload({
          on: true,
          clipIndex: clipFocusIndex,
          userInfo,
          sessionId,
        })
      );
    }
    if (lockMode && selectedClips.length >= 2) {
      selectedClips.slice(0, 2).forEach((clip) => {
        const id = clipIdOf(clip);
        const progress = id ? lastProgressByClipId.current[String(id)] : undefined;
        if (typeof progress !== "number" || !id) return;
        socket.emit(CLIP_EVENTS.ON_VIDEO_TIME, {
          videoId: id,
          progress,
          both: false,
          userInfo,
          sessionId,
        });
      });
    } else {
      Object.entries(lastProgressByClipId.current).forEach(([videoId, progress]) => {
        if (videoId.startsWith("__") || typeof progress !== "number") return;
        socket.emit(CLIP_EVENTS.ON_VIDEO_TIME, {
          videoId,
          progress,
          both: false,
          userInfo,
          sessionId,
        });
      });
    }
  }, [
    clipFocusIndex,
    emitPlaybackRate,
    emitZoomPan,
    isPlaying,
    isTrainer,
    lockMode,
    lockPoint,
    lockProgresses,
    playbackRateByVideoId,
    playingByClipId,
    selectedClips,
    sessionId,
    socket,
    userInfo,
    zoomPanByVideoId,
  ]);

  const hideLocalCamera =
    hiddenVideos.teacher && hiddenVideos.student
      ? true
      : hiddenVideos.teacher || hiddenVideos.student;

  /** Both roles: track local playhead so trainee drift gates can fire. */
  const noteLocalProgress = useCallback(
    (videoId: string | null, progressSeconds: number) => {
      if (!videoId || !Number.isFinite(progressSeconds)) return;
      lastLocalProgressRef.current[String(videoId)] = progressSeconds;
    },
    []
  );

  /**
   * Trainer: periodic playback position broadcast while clips play.
   * Trainee: only notes local progress (no emit).
   */
  const syncPlaybackProgress = useCallback(
    (videoId: string | null, progressSeconds: number) => {
      if (!videoId || !Number.isFinite(progressSeconds)) return;
      lastLocalProgressRef.current[String(videoId)] = progressSeconds;
      if (!isTrainer || !socket || !sessionId) return;
      lastProgressByClipId.current[String(videoId)] = progressSeconds;
      if (!isPlaying) return;
      const now = Date.now();
      const minMs =
        LESSON_NETWORK_TIER_CONFIG[networkTierRef.current].clipProgressEmitMs;
      if (now - lastPeriodicProgressEmit.current < minMs) return;
      lastPeriodicProgressEmit.current = now;
      socket.emit(CLIP_EVENTS.ON_VIDEO_TIME, {
        videoId: String(videoId),
        progress: progressSeconds,
        both: false,
        scrubbing: false,
        playing: true,
        heartbeat: true,
        userInfo,
        sessionId,
      });
    },
    [isPlaying, isTrainer, sessionId, socket, userInfo]
  );

  /**
   * After a mid-play stall recovers: soft-seek to last trainer progress and
   * re-arm play if the session is still playing (no auto-pause on peer).
   */
  const softResyncAfterStall = useCallback(() => {
    if (isTrainer || !isPlayingRef.current) return;
    // Trainer is mid-drag: live scrub events own the playhead, and play must stay paused.
    if (remoteScrubbingRef.current) return;
    const driftSec = LESSON_NETWORK_TIER_CONFIG[networkTierRef.current].clipDriftResyncSec;
    /** Where the trainer is *now*: last known progress advanced by the time since it was reported. */
    const estimateRemote = (id: string | null) => {
      if (!id) return undefined;
      const stamp = remoteStampRef.current[String(id)];
      if (stamp) return stamp.progress + (Date.now() - stamp.at) / 1000;
      return lastProgressByClipId.current[String(id)];
    };
    const clips = selectedClipsRef.current;
    if (lockModeRef.current && clips.length >= 2) {
      const id0 = clipIdOf(clips[0]);
      const id1 = clipIdOf(clips[1]);
      if (locallyEndedRef.current[String(id0)] || locallyEndedRef.current[String(id1)]) return;
      const p0 = estimateRemote(id0);
      const p1 = estimateRemote(id1);
      if (typeof p0 !== "number" || typeof p1 !== "number") return;
      const l0 = lastLocalProgressRef.current[String(id0)];
      const l1 = lastLocalProgressRef.current[String(id1)];
      const drifted =
        typeof l0 !== "number" ||
        typeof l1 !== "number" ||
        Math.abs(p0 - l0) > driftSec ||
        Math.abs(p1 - l1) > driftSec;
      if (drifted) {
        const lockProgresses: [number, number] = [p0, p1];
        setLockProgresses(lockProgresses);
        setSeekHint({
          videoId: "",
          progress: p0,
          receivedAt: Date.now(),
          lockProgresses,
          scrubbing: false,
        });
        publishClipScrub({
          videoId: "",
          progressSec: p0,
          scrubbing: false,
          lockProgresses,
          both: true,
        });
      }
      applyPlayingMapForAllClips(true);
      return;
    }
    const vid = activeClipIdRef.current ?? (clips[0] ? clipIdOf(clips[0]) : null);
    if (!vid || locallyEndedRef.current[String(vid)]) return;
    const progress = estimateRemote(vid);
    if (typeof progress !== "number") return;
    const local = lastLocalProgressRef.current[String(vid)];
    // Re-arm play always; only seek when we really drifted (a blind seek to an old position
    // made the trainee visibly jump backwards after every stall).
    if (typeof local !== "number" || Math.abs(progress - local) > driftSec) {
      setSeekHint({
        videoId: vid,
        progress,
        receivedAt: Date.now(),
        scrubbing: false,
      });
      publishClipScrub({
        videoId: vid,
        progressSec: progress,
        scrubbing: false,
      });
    }
    setPlayingByClipId({ [vid]: true });
    setIsPlaying(true);
  }, [applyPlayingMapForAllClips, isTrainer]);

  /**
   * Latest values for the heartbeat interval. The interval itself must not depend on
   * `selectedClips` / `userInfo` identity — they change on re-render and kept resetting the timer.
   */
  const heartbeatCtxRef = useRef({
    activeClipId,
    isPlaying,
    lockMode,
    selectedClips,
    userInfo,
  });
  heartbeatCtxRef.current = { activeClipId, isPlaying, lockMode, selectedClips, userInfo };
  const hasSelectedClips = selectedClips.length > 0;

  /**
   * Trainer: playback state heartbeat. While playing it corrects trainee drift; while paused
   * it is a slow `playing:false` beacon so a lost PAUSE (or a trainee that never got the PLAY)
   * heals itself instead of staying wrong until the next button press.
   */
  useEffect(() => {
    if (!isTrainer || !socket || !sessionId || !hasSelectedClips) return;
    const tick = () => {
      // Mid-drag the trainee is already following live scrub events.
      if (scrubActiveRef.current) return;
      const { activeClipId: activeId, isPlaying: playing, lockMode: locked, selectedClips: clips, userInfo: info } =
        heartbeatCtxRef.current;
      if (locked && clips.length >= 2) {
        const id0 = clips[0] ? clipIdOf(clips[0]) : null;
        const id1 = clips[1] ? clipIdOf(clips[1]) : null;
        const p0 = id0 ? lastProgressByClipId.current[String(id0)] : undefined;
        const p1 = id1 ? lastProgressByClipId.current[String(id1)] : undefined;
        if (typeof p0 !== "number" || typeof p1 !== "number" || !id0) return;
        // Web trainee expects lockProgresses on dual-lock heartbeats (same process).
        socket.emit(CLIP_EVENTS.ON_VIDEO_TIME, {
          videoId: id0,
          progress: p0,
          both: true,
          playing,
          heartbeat: true,
          scrubbing: false,
          lockMode: true,
          lockProgresses: [p0, p1] as [number, number],
          userInfo: info,
          sessionId,
        });
        return;
      }
      const vid = activeId ?? (clips[0] ? clipIdOf(clips[0]) : null);
      const progress = vid ? lastProgressByClipId.current[String(vid)] : undefined;
      if (typeof progress !== "number") return;
      socket.emit(CLIP_EVENTS.ON_VIDEO_TIME, {
        videoId: vid ?? undefined,
        progress,
        both: false,
        playing,
        heartbeat: true,
        scrubbing: false,
        lockMode: locked,
        userInfo: info,
        sessionId,
      });
    };
    const heartbeatMs =
      LESSON_NETWORK_TIER_CONFIG[networkTierRef.current].clipHeartbeatEmitMs;
    const id = setInterval(tick, isPlaying ? heartbeatMs : pausedBeaconIntervalMs(heartbeatMs));
    return () => clearInterval(id);
  }, [hasSelectedClips, isPlaying, isTrainer, sessionId, socket]);

  /** Cold rejoin — apply Redis media snapshot without re-emitting sockets. */
  const applyMediaSnapshot = useCallback(
    (media: {
      selectedClips?: ClipRecord[];
      progressByClipId?: Record<string, number>;
      lockProgresses?: [number, number] | number[];
      playingByClipId?: Record<string, boolean>;
      isPlaying?: boolean;
      lockMode?: boolean;
      zoomPanByVideoId?: Record<string, ZoomPan>;
      playbackRateByVideoId?: Record<string, number>;
    }) => {
      const clips = normalizeClipsFromSocket(media.selectedClips ?? [])
        .filter((c) => isPlayableVideoClip(c) && resolveClipPlayback(c).url)
        .slice(0, 2);
      if (clips.length) {
        bookingPreloadedRef.current = true;
        applyClipsToState(
          clips,
          setSelectedClips,
          setActiveClipId,
          setActiveClipUrl,
          setIsPlaying,
          setPlayingByClipId,
          setPlaybackRateByVideoId
        );
      }

      const lockModeNext = !!media.lockMode;
      setLockMode(lockModeNext);
      lockModeRef.current = lockModeNext;

      const lockProg = media.lockProgresses;
      if (
        Array.isArray(lockProg) &&
        typeof lockProg[0] === "number" &&
        typeof lockProg[1] === "number"
      ) {
        const next: [number, number] = [Number(lockProg[0]), Number(lockProg[1])];
        setLockProgresses(next);
        setLockPoint(next[0]);
      }

      const byId = media.progressByClipId ?? {};
      for (const [id, p] of Object.entries(byId)) {
        if (typeof p === "number" && Number.isFinite(p)) {
          lastProgressByClipId.current[id] = p;
        }
      }

      if (media.zoomPanByVideoId) {
        setZoomPanByVideoId(media.zoomPanByVideoId);
      }
      if (media.playbackRateByVideoId) {
        setPlaybackRateByVideoId(media.playbackRateByVideoId);
      }

      const playingMap = media.playingByClipId ?? {};
      if (Object.keys(playingMap).length) {
        setPlayingByClipId(playingMap);
      }
      const playing = !!media.isPlaying;
      setIsPlaying(playing);

      if (lockModeNext && clips.length >= 2) {
        const p0 =
          lastProgressByClipId.current[String(clipIdOf(clips[0]) ?? "")] ?? 0;
        const p1 =
          lastProgressByClipId.current[String(clipIdOf(clips[1]) ?? "")] ?? 0;
        const lockSnap: [number, number] = [
          Number.isFinite(p0) ? p0 : 0,
          Number.isFinite(p1) ? p1 : 0,
        ];
        setLockProgresses(lockSnap);
        setSeekHint({
          videoId: String(clipIdOf(clips[0]) ?? ""),
          progress: lockSnap[0],
          receivedAt: Date.now(),
          lockProgresses: lockSnap,
          scrubbing: false,
        });
      } else {
        clips.forEach((clip) => {
          const id = clipIdOf(clip);
          if (!id) return;
          const progress = lastProgressByClipId.current[String(id)];
          if (typeof progress !== "number" || !Number.isFinite(progress)) return;
          setSeekHint({
            videoId: String(id),
            progress,
            receivedAt: Date.now(),
            scrubbing: false,
          });
        });
      }
    },
    []
  );

  const markBookingPreloaded = useCallback(() => {
    bookingPreloadedRef.current = true;
  }, []);

  return {
    selectedClips,
    activeClipId,
    activeClipUrl,
    isPlaying,
    playingByClipId,
    isClipPlaying,
    zoomPanByVideoId,
    playbackRateByVideoId,
    registerClipFrameSize,
    clipFrameSizeOf,
    flushZoomPanEmit,
    bumpZoom,
    setZoomPan,
    setPlaybackRate,
    cyclePlaybackRate,
    hiddenVideos,
    hideLocalCamera,
    seekHint,
    lockMode,
    lockPoint,
    lockProgresses,
    layoutMode,
    clipFullscreen,
    clipFocusIndex,
    setClipFocus,
    selectClip,
    setActiveClip,
    emitSelectClips,
    broadcastClipsMidLesson,
    preloadBookingClips,
    togglePlay,
    seek,
    seekLocked,
    setVideoHidden,
    hideLiveCamera,
    toggleLockMode,
    toggleClipFullscreen,
    setLayout,
    replayClipSocketState,
    syncPlaybackProgress,
    noteLocalProgress,
    softResyncAfterStall,
    pauseAllLocal,
    applyMediaSnapshot,
    markBookingPreloaded,
  };
}
