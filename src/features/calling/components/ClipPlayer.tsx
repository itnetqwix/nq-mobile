/**
 * ClipPlayer — lesson clip with trainer pinch-zoom + pan (synced to trainee).
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS, useSharedValue } from "react-native-reanimated";
import { useEventListener } from "expo";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import * as VideoThumbnails from "expo-video-thumbnails";
import { Skia, type SkImage } from "@shopify/react-native-skia";
import { brandImages } from "../../../constants/images";
import { clampPanForFrame, type PanPoint } from "../clipZoomPanUtils";
import {
  getObjectFitContainRect,
  resolveDisplayNaturalSize,
} from "../annotationCoords";
import {
  ANDROID_SCRUB_CHASE_LAND_SEC,
  ANDROID_SCRUB_CHASE_MAX_WAIT_MS,
  ANDROID_SCRUB_CHASE_MS,
  CLIP_PLAYER_TIME_UPDATE_SEC,
  SCRUB_SEEK_TOLERANCE_SEC,
  shouldApplyScrubSeekSec,
  shouldQueueAndroidScrubChase,
} from "../clipSeekSync";
import { subscribeClipScrub } from "../clipScrubBus";
import {
  createScrubThumbnailPump,
  createUriScrubThumbFallback,
  FILMSTRIP_MAX_CACHE,
  type ScrubThumbnailPump,
  type StripEntry,
} from "../clipScrubThumbnailPump";
import { ensureClipCached, getCachedClipUri } from "../clipScrubLocalCache";
import {
  getLiveLessonCrashContext,
  sampleHeapBreadcrumb,
  subscribeLowMemory,
} from "../liveLessonCrashContext";
import {
  getKnownClipDisplaySize,
  pickTrueDisplaySize,
  resolveClipDisplaySize,
  type DisplaySize,
} from "../clipDisplaySize";
import { bumpScrubCounter, logScrub } from "../clipScrubDebug";
import { syncTrace } from "../clipSyncTrace";
import {
  clipUriScheme,
  isRemoteClipMediaUri,
  normalizeClipMediaUri,
} from "../clipPlayerUri";
import { meetingTheme } from "../meetingTheme";
import { ClipScrubSkiaOverlay } from "./ClipScrubSkiaOverlay";
import { ClipSpeedBadge } from "./ClipSpeedBadge";
import { Icon } from "@/components/ui";

/** Smaller strip while the screen recorder is live: it shares graphics memory with the decoder. */
const FILMSTRIP_CAP_WHILE_RECORDING = 20;
function filmstripCap(): number {
  return getLiveLessonCrashContext().recordingLive
    ? Math.min(FILMSTRIP_MAX_CACHE, FILMSTRIP_CAP_WHILE_RECORDING)
    : FILMSTRIP_MAX_CACHE;
}

/** Filmstrip owns paint once enough ~20fps cells exist; else Exo chase. */
const STILL_ONLY_MIN_STRIP = 8;
/** Delay before downloading remote clip for scrub filmstrip (avoids dual-clip + WebRTC saturation). */
const REMOTE_SCRUB_CACHE_PREWARM_MS = 1500;
export const CLIP_INITIAL_LOAD_TIMEOUT_MS = 25_000;

export type ClipPlayerHandle = {
  play: () => Promise<void> | void;
  pause: () => Promise<void> | void;
  seekTo: (seconds: number) => Promise<void> | void;
};

export type ZoomPanEmitMode = false | "throttle" | "immediate";

type Props = {
  uri?: string | null;
  /** Locker thumbnail shown while the video first buffers. */
  posterUri?: string | null;
  isPlaying: boolean;
  seekTargetMs?: number | null;
  /** Changes whenever a remote/local seek is requested — forces re-seek even at same ms. */
  seekNonce?: number | null;
  /** Live timeline drag — enables expo-video scrubbing optimizations. */
  scrubbing?: boolean;
  /**
   * When set, listens to `publishClipScrub` for web-parity immediate seeks
   * (bypasses React seekHint lag on trainer + trainee).
   */
  scrubVideoId?: string | null;
  /** When true, also applies locked dual scrub events (`both` / lockProgresses). */
  scrubAcceptLocked?: boolean;
  /** Pane index for locked dual lockProgresses[pane]. */
  scrubPaneIndex?: 0 | 1;
  /**
   * Defaults to muted: in a lesson the clip's audio leaves the speaker and
   * comes straight back in through the live mic. Solo surfaces opt back in.
   */
  muted?: boolean;
  zoom?: number;
  pan?: PanPoint;
  /** Trainer can pinch-zoom and drag within the clip frame. */
  zoomGesturesEnabled?: boolean;
  onZoomPanChange?: (zoom: number, pan: PanPoint, emit?: ZoomPanEmitMode) => void;
  /** Fired when pinch/pan ends — flushes throttled socket sync. */
  onZoomPanEnd?: () => void;
  onProgressSeconds?: (seconds: number) => void;
  onDurationSeconds?: (seconds: number) => void;
  onEnded?: () => void;
  onReady?: () => void;
  /** Absolute buffered end time in seconds + duration (expo-video bufferedPosition). */
  onBufferedSeconds?: (bufferedSeconds: number, durationSeconds: number) => void;
  /** Mid-play stall (after first ready) — debounced ~500ms like web. */
  onMidPlayBuffering?: (stalling: boolean) => void;
  onFrameLayout?: (width: number, height: number) => void;
  /** Intrinsic video dimensions (for annotation UV mapping). */
  onNaturalSize?: (width: number, height: number) => void;
  /** Visible contain-rect inside this player frame (unzoomed). */
  onAnnotationVideoRect?: (rect: { x: number; y: number; width: number; height: number }) => void;
  /** Trainer-controlled playback speed (synced per clip). */
  playbackRate?: number;
  showSpeedBadge?: boolean;
  onCyclePlaybackRate?: () => void;
  /**
   * When false, skip remote full-clip download for scrub filmstrip (lets first
   * VIDEO_READY buffer win the link). Defaults true for practice / solo.
   */
  scrubPrewarmEnabled?: boolean;
  /**
   * Annotation UI fills the player frame inside the zoom/pan transform so
   * zoomed video that overflows the letterbox is still drawable. Strokes use
   * contain UV (no double zoom).
   */
  annotationOverlay?: React.ReactNode;
};

const MIN_ZOOM = 1;
const MAX_ZOOM = 5;

function clampZoom(z: number) {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
}

export function ClipPlayer({
  uri,
  posterUri = null,
  isPlaying,
  seekTargetMs,
  seekNonce,
  scrubbing = false,
  scrubVideoId = null,
  scrubAcceptLocked = false,
  scrubPaneIndex = 0,
  muted = true,
  zoom = 1,
  pan,
  zoomGesturesEnabled = false,
  onZoomPanChange,
  onZoomPanEnd,
  onProgressSeconds,
  onDurationSeconds,
  onEnded,
  onReady,
  onBufferedSeconds,
  onMidPlayBuffering,
  onFrameLayout,
  onNaturalSize,
  onAnnotationVideoRect,
  annotationOverlay,
  playbackRate = 1,
  showSpeedBadge = false,
  onCyclePlaybackRate,
  scrubPrewarmEnabled = true,
}: Props) {
  const remoteUri = normalizeClipMediaUri(uri);
  // Prefer lobby/join disk cache when warm — otherwise stream https immediately.
  const mediaUri = useMemo(
    () => getCachedClipUri(remoteUri) ?? remoteUri,
    [remoteUri]
  );
  const [initialLoading, setInitialLoading] = useState(true);
  const [midPlayBuffering, setMidPlayBuffering] = useState(false);
  const [playbackError, setPlaybackError] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  const resolvedPoster = useMemo(() => {
    const raw = typeof posterUri === "string" ? posterUri.trim() : "";
    if (!raw || posterFailed) return null;
    return raw;
  }, [posterUri, posterFailed]);

  useEffect(() => {
    setPosterFailed(false);
  }, [posterUri]);

  // Reset loading when the clip identity changes, not when the disk cache warms.
  useEffect(() => {
    setInitialLoading(true);
    setPlaybackError(false);
  }, [remoteUri]);
  const [baseContainRect, setBaseContainRect] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  /** Full player rect — used until natural size arrives so annotate isn't stuck in a tiny box. */
  const [frameRect, setFrameRect] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [retryKey, setRetryKey] = useState(0);
  const loadedRef = useRef(false);
  const readyNotifiedRef = useRef(false);
  const midPlayWaitingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const midPlayBufferingRef = useRef(false);
  const onMidPlayBufferingRef = useRef(onMidPlayBuffering);
  onMidPlayBufferingRef.current = onMidPlayBuffering;
  const pendingPlayRef = useRef(isPlaying);
  const pendingSeekMsRef = useRef<number | null>(null);
  const scrubbingRef = useRef(scrubbing);
  const latestScrubMsRef = useRef<number | null>(null);
  const liveScrubMsRef = useRef<number | null>(null);
  /** Last applied seek (sec) — avoid Android `currentTime` getter (runBlocking). */
  const lastAppliedSeekSecRef = useRef<number | null>(null);
  const lastAppliedSeekAtRef = useRef(0);
  /** Android chase-seek: in-flight seek + latest thumb target. */
  const androidChaseInFlightRef = useRef(false);
  const androidChaseTargetSecRef = useRef(0);
  const androidChaseStartedAtRef = useRef(0);
  const androidChaseMsRef = useRef<number | null>(null);
  const androidChaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Bumped on scrub-end so a late chase timer cannot write after force commit. */
  const androidChaseGenRef = useRef(0);
  const frameSize = useRef({ w: 0, h: 0 });
  const gesturingRef = useRef(false);
  const pinchStartZoom = useRef(1);
  const panAtGrant = useRef<PanPoint>({ x: 0, y: 0 });
  const liveZoom = useRef(1);
  const livePan = useRef<PanPoint>({ x: 0, y: 0 });
  const naturalSizeRef = useRef<{ width: number; height: number } | null>(null);
  /** Codec size before rotation heuristic — re-resolved when the player frame lays out. */
  const rawNaturalSizeRef = useRef<{ width: number; height: number } | null>(null);
  /** Rotation-correct size from a decoded still — authoritative over the frame-based guess. */
  const stillSizeRef = useRef<DisplaySize | null>(null);
  const scrubThumbPumpRef = useRef<ScrubThumbnailPump | null>(null);
  const scrubSecSV = useSharedValue(0);
  const scrubActiveSV = useSharedValue(0);
  const [skiaStrip, setSkiaStrip] = useState<{
    images: SkImage[];
    times: number[];
  }>({ images: [], times: [] });
  const [scrubSkiaPaint, setScrubSkiaPaint] = useState(false);
  /**
   * The native layer can report readyToPlay and advance the clock while painting nothing
   * (decoder starved, layer detached) — the pane then shows only the empty stage colour.
   * `onFirstFrameRender` is the only signal that pixels reached the screen.
   */
  const [frameRendered, setFrameRendered] = useState(false);
  const [viewNonce, setViewNonce] = useState(0);
  const frameRemountsRef = useRef(0);
  const skiaByUriRef = useRef(new Map<string, SkImage>());
  const skiaDecodeGenRef = useRef(0);
  const applySeekRef = useRef<(ms: number, opts?: { force?: boolean }) => void>(
    () => undefined
  );
  const enableScrubModeRef = useRef<(enabled: boolean) => void>(() => undefined);
  const applyPlayStateRef = useRef<(playing: boolean) => void>(() => undefined);

  // Bind the player to the remote clip identity, not the cache URI. Warming
  // https → file:// used to recreate AVPlayerViewController mid-lesson
  // (clip_player_remount hang, MOBILE-APPLICATION-14).
  const player = useVideoPlayer(remoteUri ? { uri: remoteUri } : null, (p) => {
    p.loop = false;
    p.muted = muted;
    p.timeUpdateEventInterval = CLIP_PLAYER_TIME_UPDATE_SEC;
    p.seekTolerance = { toleranceBefore: 0, toleranceAfter: 0 };
    p.scrubbingModeOptions = { scrubbingModeEnabled: false };
  });

  // The initializer only runs at creation, so track later flips too.
  useEffect(() => {
    player.muted = muted;
  }, [player, muted]);

  useEffect(() => {
    const rate = Number.isFinite(playbackRate) ? playbackRate : 1;
    if (Math.abs(player.playbackRate - rate) > 0.001) {
      player.playbackRate = rate;
    }
  }, [player, playbackRate]);

  const reportAnnotationRect = useCallback(() => {
    const { w, h } = frameSize.current;
    const raw = rawNaturalSizeRef.current ?? stillSizeRef.current;
    if (w <= 0 || h <= 0 || !raw || raw.width <= 0 || raw.height <= 0) return;
    // A decoded still knows the real orientation, so every device (and web) lands on
    // the same aspect. Until it arrives, fall back to the frame-based guess — which
    // flips with pane shape and can pick the wrong orientation, so it is last resort.
    const resolved =
      pickTrueDisplaySize(raw, stillSizeRef.current) ??
      resolveDisplayNaturalSize(w, h, raw.width, raw.height);
    const prev = naturalSizeRef.current;
    if (
      !prev ||
      prev.width !== resolved.width ||
      prev.height !== resolved.height
    ) {
      naturalSizeRef.current = resolved;
      onNaturalSize?.(resolved.width, resolved.height);
    }
    const base = getObjectFitContainRect(w, h, resolved.width, resolved.height);
    if (!base) return;
    onAnnotationVideoRect?.(base);
    setBaseContainRect(base);
  }, [onAnnotationVideoRect, onNaturalSize]);

  const applyNaturalSize = useCallback(
    (rawW: number, rawH: number) => {
      if (rawW <= 16 || rawH <= 16) return;
      const prev = rawNaturalSizeRef.current;
      if (prev && prev.width === rawW && prev.height === rawH) {
        reportAnnotationRect();
        return;
      }
      rawNaturalSizeRef.current = { width: rawW, height: rawH };
      naturalSizeRef.current = null;
      const { w, h } = frameSize.current;
      if (w > 0 && h > 0) {
        reportAnnotationRect();
      } else {
        const early =
          pickTrueDisplaySize({ width: rawW, height: rawH }, stillSizeRef.current) ?? {
            width: rawW,
            height: rawH,
          };
        naturalSizeRef.current = early;
        onNaturalSize?.(early.width, early.height);
      }
    },
    [onNaturalSize, reportAnnotationRect]
  );

  const propZoom = clampZoom(Number.isFinite(zoom) ? zoom : 1);
  const propPanX = typeof pan?.x === "number" ? pan.x : 0;
  const propPanY = typeof pan?.y === "number" ? pan.y : 0;

  const [displayZoom, setDisplayZoom] = useState(propZoom);
  const [displayPan, setDisplayPan] = useState<PanPoint>({ x: propPanX, y: propPanY });

  useEffect(() => {
    liveZoom.current = propZoom;
    livePan.current = { x: propPanX, y: propPanY };
    if (!gesturingRef.current) {
      setDisplayZoom(propZoom);
      setDisplayPan({ x: propPanX, y: propPanY });
    }
    reportAnnotationRect();
  }, [propZoom, propPanX, propPanY, reportAnnotationRect]);

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  useEffect(() => {
    if (mediaUri && mediaUri !== remoteUri) {
      void player.replaceAsync({ uri: mediaUri }).catch(() => undefined);
    }
  }, [mediaUri, remoteUri, player]);

  useEffect(() => {
    // remoteUri/retryKey drive VideoView's `key` below, so every bump here is a
    // native player remount (MOBILE-APPLICATION-C: AVPlayerViewController hang).
    sampleHeapBreadcrumb("clip_player_remount", { videoId: scrubVideoId, retryKey });
    setInitialLoading(true);
    setFrameRendered(false);
    setViewNonce(0);
    frameRemountsRef.current = 0;
    setPlaybackError(false);
    setMidPlayBuffering(false);
    midPlayBufferingRef.current = false;
    onMidPlayBufferingRef.current?.(false);
    if (midPlayWaitingTimerRef.current) {
      clearTimeout(midPlayWaitingTimerRef.current);
      midPlayWaitingTimerRef.current = null;
    }
    loadedRef.current = false;
    readyNotifiedRef.current = false;
    pendingPlayRef.current = isPlayingRef.current;
    pendingSeekMsRef.current = seekTargetMs ?? null;
    lastAppliedSeekSecRef.current = null;
    androidChaseInFlightRef.current = false;
    androidChaseMsRef.current = null;
    naturalSizeRef.current = null;
    rawNaturalSizeRef.current = null;
    stillSizeRef.current = getKnownClipDisplaySize(mediaUri);
    setBaseContainRect(null);
    if (androidChaseTimerRef.current != null) {
      clearTimeout(androidChaseTimerRef.current);
      androidChaseTimerRef.current = null;
    }
  }, [remoteUri, retryKey]);

  // Read the clip's real orientation from a decoded still (see clipDisplaySize.ts).
  // Declared after the reset effect above so it runs after the cache lookup there.
  const reportAnnotationRectRef = useRef(reportAnnotationRect);
  reportAnnotationRectRef.current = reportAnnotationRect;
  useEffect(() => {
    if (!mediaUri || stillSizeRef.current) return;
    let alive = true;
    void resolveClipDisplaySize(mediaUri, async (uri) => {
      const source = getCachedClipUri(uri) ?? uri;
      const still = await Promise.race([
        VideoThumbnails.getThumbnailAsync(source, { time: 0, quality: 0.1 }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 6_000)),
      ]);
      return still ? { width: still.width, height: still.height } : null;
    }).then((size) => {
      if (!alive || !size) return;
      stillSizeRef.current = size;
      reportAnnotationRectRef.current();
    });
    return () => {
      alive = false;
    };
  }, [mediaUri, retryKey]);

  const applyPlayState = useCallback((playing: boolean) => {
    syncTrace("player", playing ? "play()" : "pause()", {
      videoId: scrubVideoId,
      loaded: loadedRef.current,
      scrubbing: scrubbingRef.current,
    });
    try {
      if (playing) player.play();
      else player.pause();
    } catch {
      /* retry when loaded */
    }
  }, [player, scrubVideoId]);
  applyPlayStateRef.current = applyPlayState;

  const writeCurrentTime = useCallback(
    (ms: number, opts?: { force?: boolean }) => {
      try {
        const t = Math.max(0, ms) / 1000;
        if (
          !opts?.force &&
          !shouldApplyScrubSeekSec(t, lastAppliedSeekSecRef.current)
        ) {
          bumpScrubCounter("seekSkip");
          logScrub(
            "seek",
            "skip-same",
            {
              t: Number(t.toFixed(3)),
              last: lastAppliedSeekSecRef.current,
              force: !!opts?.force,
            },
            { key: scrubVideoId ?? "pane" }
          );
          return false;
        }
        // Same-position force (commit): micro-nudge then settle so the decoder refreshes.
        if (
          opts?.force &&
          lastAppliedSeekSecRef.current != null &&
          Math.abs(lastAppliedSeekSecRef.current - t) < 0.001
        ) {
          player.currentTime = Math.max(0, t + (t > 0.02 ? -0.02 : 0.02));
        }
        player.currentTime = t;
        lastAppliedSeekSecRef.current = t;
        lastAppliedSeekAtRef.current = Date.now();
        bumpScrubCounter("seekApply");
        logScrub(
          "seek",
          "write-currentTime",
          {
            t: Number(t.toFixed(3)),
            force: !!opts?.force,
            scrubbing: scrubbingRef.current,
            loaded: loadedRef.current,
            videoId: scrubVideoId,
          },
          { key: scrubVideoId ?? "pane" }
        );
        return true;
      } catch (e) {
        bumpScrubCounter("seekWriteFail");
        logScrub(
          "seek",
          "write-fail",
          { error: String(e), ms },
          { force: true }
        );
        return false;
      }
    },
    [player, scrubVideoId]
  );

  const flushAndroidChaseRef = useRef<() => void>(() => {});

  /** Seek landed (or timed out): release the in-flight slot and chase the newest target, if any. */
  const finishAndroidChase = useCallback(() => {
    if (androidChaseTimerRef.current != null) {
      clearTimeout(androidChaseTimerRef.current);
      androidChaseTimerRef.current = null;
    }
    androidChaseInFlightRef.current = false;
    // Scrub-end bumps the generation and clears the target — nothing left to chase.
    if (androidChaseMsRef.current == null) return;
    const gen = androidChaseGenRef.current;
    const wait = Math.max(
      0,
      ANDROID_SCRUB_CHASE_MS - (Date.now() - androidChaseStartedAtRef.current)
    );
    if (wait === 0) {
      flushAndroidChaseRef.current();
      return;
    }
    androidChaseTimerRef.current = setTimeout(() => {
      androidChaseTimerRef.current = null;
      if (gen !== androidChaseGenRef.current) return;
      flushAndroidChaseRef.current();
    }, wait);
  }, []);

  /**
   * One seek in flight at a time, newest target wins (web `queueVideoSeek` parity). The slot is
   * released when the player reports the target frame, with a max wait as fallback — a fixed
   * 33ms timer re-issued seeks long before a remote ExoPlayer seek completed and restarted the
   * decoder on every tick.
   */
  const flushAndroidChaseSeek = useCallback(() => {
    if (androidChaseInFlightRef.current) return;
    const ms = androidChaseMsRef.current;
    if (ms == null) return;
    // Consume current target; newer ticks overwrite androidChaseMsRef while in-flight.
    androidChaseMsRef.current = null;
    androidChaseInFlightRef.current = true;
    androidChaseTargetSecRef.current = Math.max(0, ms) / 1000;
    androidChaseStartedAtRef.current = Date.now();
    if (androidChaseTimerRef.current != null) {
      clearTimeout(androidChaseTimerRef.current);
    }
    writeCurrentTime(ms);
    androidChaseTimerRef.current = setTimeout(() => {
      androidChaseTimerRef.current = null;
      finishAndroidChase();
    }, ANDROID_SCRUB_CHASE_MAX_WAIT_MS);
  }, [finishAndroidChase, writeCurrentTime]);
  flushAndroidChaseRef.current = flushAndroidChaseSeek;

  /**
   * Android mid-scrub: filmstrip when warm; otherwise Exo chase.
   * (scrub-v3 still-only with strip:0 froze the pane — that was the hang.)
   */
  const applySeek = useCallback(
    (ms: number, opts?: { force?: boolean }) => {
      liveScrubMsRef.current = ms;
      latestScrubMsRef.current = ms;
      if (scrubbingRef.current) {
        scrubThumbPumpRef.current?.request(Math.max(0, ms) / 1000);
      }
      const strip = scrubThumbPumpRef.current?.cacheSize?.() ?? 0;
      const chase = shouldQueueAndroidScrubChase({
        platform: Platform.OS,
        scrubbing: scrubbingRef.current,
        force: opts?.force,
      });
      // Warm strip → stills only (Skia paint). Cold strip → chase (never freeze).
      if (chase && strip >= STILL_ONLY_MIN_STRIP && !opts?.force) {
        androidChaseMsRef.current = null;
        androidChaseInFlightRef.current = false;
        if (androidChaseTimerRef.current != null) {
          clearTimeout(androidChaseTimerRef.current);
          androidChaseTimerRef.current = null;
        }
        const progressSec = Math.max(0, ms) / 1000;
        scrubSecSV.value = progressSec;
        scrubActiveSV.value = 1;
        setScrubSkiaPaint((prev) => (prev ? prev : true));
        logScrub(
          "seek",
          "android-still-only",
          {
            ms: Math.round(ms),
            strip,
            build: "scrub-v7",
            videoId: scrubVideoId,
          },
          { key: `${scrubVideoId ?? "pane"}-apply` }
        );
        return;
      }
      logScrub(
        "seek",
        chase ? "android-chase" : "apply",
        {
          ms: Math.round(ms),
          force: !!opts?.force,
          scrubbing: scrubbingRef.current,
          chase,
          strip,
          platform: Platform.OS,
          build: "scrub-v7",
          videoId: scrubVideoId,
        },
        { key: `${scrubVideoId ?? "pane"}-apply` }
      );
      if (chase) {
        androidChaseMsRef.current = ms;
        flushAndroidChaseSeek();
        return;
      }
      androidChaseMsRef.current = null;
      writeCurrentTime(ms, opts);
    },
    [flushAndroidChaseSeek, scrubActiveSV, scrubSecSV, scrubVideoId, writeCurrentTime]
  );

  const enableScrubMode = useCallback(
    (enabled: boolean) => {
      try {
        player.scrubbingModeOptions = {
          scrubbingModeEnabled: enabled,
          increaseCodecOperatingRate: true,
          enableDynamicScheduling: true,
          useDecodeOnlyFlag: true,
          allowSkippingMediaCodecFlush: true,
        };
        player.seekTolerance = enabled
          ? {
              toleranceBefore: SCRUB_SEEK_TOLERANCE_SEC,
              toleranceAfter: SCRUB_SEEK_TOLERANCE_SEC,
            }
          : { toleranceBefore: 0, toleranceAfter: 0 };
      } catch {
        /* older native builds */
      }
    },
    [player]
  );

  applySeekRef.current = applySeek;
  enableScrubModeRef.current = enableScrubMode;

  // Filmstrip pump — URI strip → Skia decode; mid-scrub paints via SharedValue.
  useEffect(() => {
    if (!mediaUri) {
      scrubThumbPumpRef.current?.dispose();
      scrubThumbPumpRef.current = null;
      return;
    }
    const fallback = createUriScrubThumbFallback(mediaUri);
    const decodeGen = ++skiaDecodeGenRef.current;
    for (const img of skiaByUriRef.current.values()) {
      try {
        img.dispose();
      } catch {
        /* already freed */
      }
    }
    skiaByUriRef.current.clear();
    setSkiaStrip({ images: [], times: [] });
    scrubActiveSV.value = 0;
    setScrubSkiaPaint(false);

    /**
     * Single-flight: the pump notifies every ~50ms while stills arrive. Overlapping
     * runs each saw the same URIs as "not decoded yet" (the check precedes the await)
     * and re-fetched them, ~25 file:// fetches/s through the Hermes heap until
     * MOBILE-APPLICATION-1 (Hermes OOM). Keep one decoder; later updates coalesce.
     */
    let decoding = false;
    let queuedEntries: StripEntry[] | null = null;
    /**
     * Stills that failed to read/decode are remembered: iOS purges Library/Caches under
     * memory pressure, and a missing file is otherwise re-fetched on every ~50ms strip
     * update, forever (MOBILE-APPLICATION-1/B/G: ~25 file:// reads/s until Hermes OOM).
     */
    const failedUris = new Set<string>();
    /** Hard ceiling on reads per mount — a stuck loop must degrade the filmstrip, not kill the lesson. */
    let fetchBudget = FILMSTRIP_MAX_CACHE * 3;
    const shedMemory = () => {
      skiaDecodeGenRef.current += 1;
      fetchBudget = 0;
      queuedEntries = null;
      for (const img of skiaByUriRef.current.values()) {
        try {
          img.dispose();
        } catch {
          /* already freed */
        }
      }
      skiaByUriRef.current.clear();
      setSkiaStrip({ images: [], times: [] });
      setScrubSkiaPaint(false);
    };
    const memorySub = AppState.addEventListener("memoryWarning", () => {
      logScrub("thumb", "memory-warning-shed", { count: skiaByUriRef.current.size }, { force: true });
      shedMemory();
    });
    // iOS often aborts the app without a memoryWarning; shed on low measured headroom too.
    const unsubLowMemory = subscribeLowMemory(() => {
      logScrub("thumb", "low-headroom-shed", { count: skiaByUriRef.current.size }, { force: true });
      shedMemory();
    });
    const applyStripEntries = (entries: StripEntry[]) => {
      if (skiaDecodeGenRef.current !== decodeGen) return;
      if (fetchBudget <= 0) return;
      queuedEntries = entries;
      if (decoding) return;
      decoding = true;
      void (async () => {
        try {
          while (queuedEntries && skiaDecodeGenRef.current === decodeGen) {
            const batch = queuedEntries;
            queuedEntries = null;
            await decodeStripEntries(batch);
          }
        } finally {
          decoding = false;
        }
      })();
    };

    const decodeStripEntries = (entries: StripEntry[]): Promise<void> =>
      (async () => {
        const keepUris = new Set(entries.map((e) => e.uri));
        for (const [uri, img] of [...skiaByUriRef.current.entries()]) {
          if (keepUris.has(uri)) continue;
          try {
            img.dispose();
          } catch {
            /* already freed */
          }
          skiaByUriRef.current.delete(uri);
        }

        let grew = false;
        for (const entry of entries) {
          if (skiaByUriRef.current.has(entry.uri) || failedUris.has(entry.uri)) continue;
          if (skiaByUriRef.current.size >= filmstripCap()) break;
          if (fetchBudget <= 0) {
            logScrub("thumb", "fetch-budget-exhausted", { count: skiaByUriRef.current.size }, { force: true });
            break;
          }
          fetchBudget -= 1;
          try {
            const data = await Skia.Data.fromURI(entry.uri);
            if (skiaDecodeGenRef.current !== decodeGen) return;
            const img = Skia.Image.MakeImageFromEncoded(data);
            if (!img) {
              failedUris.add(entry.uri);
              continue;
            }
            skiaByUriRef.current.set(entry.uri, img);
            grew = true;
          } catch {
            failedUris.add(entry.uri);
          }
          // Yield so GC and the WebRTC/JS-bridge work can run between reads.
          await new Promise<void>((r) => setTimeout(r, 16));
          if (skiaDecodeGenRef.current !== decodeGen) return;
        }
        if (!grew && skiaByUriRef.current.size === 0) return;
        const times: number[] = [];
        const images: SkImage[] = [];
        for (const entry of entries) {
          const img = skiaByUriRef.current.get(entry.uri);
          if (!img) continue;
          times.push(entry.atSec);
          images.push(img);
        }
        if (images.length === 0) return;
        setSkiaStrip((prev) => {
          if (prev.images.length === images.length && !grew) return prev;
          return { images, times };
        });
        logScrub(
          "thumb",
          "skia-strip",
          { count: images.length, grew, build: "scrub-v8" },
          { key: scrubVideoId ?? "pane" }
        );
      })();

    logScrub(
      "thumb",
      "pump-init",
      {
        uriScheme: clipUriScheme(mediaUri),
        hasUriFallback: !!fallback,
        build: "scrub-v8",
        videoId: scrubVideoId,
      },
      { force: true }
    );
    const pump = createScrubThumbnailPump({
      player,
      fallbackFetch: fallback,
      mediaUri,
      isActive: () => scrubbingRef.current,
      onThumb: () => {
        /* paint is Skia + SharedValue — no React expo-Image */
      },
      onStripUpdate: applyStripEntries,
    });
    scrubThumbPumpRef.current = pump;
    const kickPrewarm = () => {
      try {
        const d = Number(player.duration);
        if (Number.isFinite(d) && d > 0) pump.prewarm(d);
      } catch {
        /* ignore */
      }
    };
    kickPrewarm();
    // ponytail: do NOT download the whole clip here — dual-clip + WebRTC already
    // saturate the link. Delayed remote prewarm (below) + first-scrub kick instead.
    return () => {
      memorySub.remove();
      unsubLowMemory();
      pump.dispose();
      scrubThumbPumpRef.current = null;
      skiaDecodeGenRef.current += 1;
      for (const img of skiaByUriRef.current.values()) {
        try {
          img.dispose();
        } catch {
          /* already freed */
        }
      }
      skiaByUriRef.current.clear();
      setSkiaStrip({ images: [], times: [] });
      scrubActiveSV.value = 0;
      setScrubSkiaPaint(false);
    };
  }, [player, scrubVideoId, mediaUri]);

  // Trainee/follower: warm remote scrub filmstrip only after first buffer ready
  // so full-clip download does not starve VIDEO_READY / WebRTC.
  useEffect(() => {
    if (!scrubPrewarmEnabled || initialLoading) return;
    if (!scrubVideoId || !isRemoteClipMediaUri(mediaUri)) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void ensureClipCached(mediaUri).then((local) => {
        if (cancelled || !local || scrubThumbPumpRef.current == null) return;
        logScrub("thumb", "remote-prewarm-cache-ready", {}, { force: true });
        try {
          const d = Number(player.duration);
          if (Number.isFinite(d) && d > 0) {
            scrubThumbPumpRef.current.prewarm(d);
          }
        } catch {
          /* ignore */
        }
      });
    }, REMOTE_SCRUB_CACHE_PREWARM_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    mediaUri,
    player,
    scrubVideoId,
    scrubPrewarmEnabled,
    initialLoading,
  ]);

  // Web portrait-calling parity: apply currentTime in the same tick as drag / socket.
  useEffect(() => {
    if (!scrubVideoId && !scrubAcceptLocked) {
      logScrub(
        "reject",
        "no-scrub-subscription",
        { scrubVideoId, scrubAcceptLocked },
        { force: true }
      );
      return;
    }
    return subscribeClipScrub((event) => {
      let progressSec: number | null = null;
      let rejectReason: string | null = null;
      if (event.lockProgresses && (event.both || scrubAcceptLocked)) {
        progressSec = event.lockProgresses[scrubPaneIndex] ?? event.progressSec;
      } else if (event.both && scrubAcceptLocked) {
        progressSec = event.progressSec;
      } else if (scrubVideoId) {
        const vid = event.videoId ?? "";
        if (vid && vid !== scrubVideoId) {
          rejectReason = `videoId-mismatch want=${scrubVideoId} got=${vid}`;
        } else if (!vid && !event.both) {
          rejectReason = "empty-videoId-without-both";
        } else {
          progressSec = event.progressSec;
        }
      } else {
        rejectReason = "no-scrubVideoId";
      }
      if (rejectReason) {
        bumpScrubCounter("busReject");
        logScrub(
          "reject",
          rejectReason,
          { scrubbing: event.scrubbing, videoId: scrubVideoId },
          { key: scrubVideoId ?? "pane" }
        );
        return;
      }
      if (progressSec == null || !Number.isFinite(progressSec)) return;
      const ms = Math.max(0, progressSec) * 1000;
      const wasScrubbing = scrubbingRef.current;
      scrubbingRef.current = event.scrubbing;

      logScrub(
        "bus",
        "player-accept",
        {
          progressSec: Number(progressSec.toFixed(3)),
          scrubbing: event.scrubbing,
          loaded: loadedRef.current,
          wasScrubbing,
          videoId: scrubVideoId,
          pane: scrubPaneIndex,
        },
        { key: scrubVideoId ?? `pane-${scrubPaneIndex}` }
      );

      // Keep latest target even before readyToPlay — thumbs can paint without decoder.
      if (!loadedRef.current) {
        pendingSeekMsRef.current = ms;
        liveScrubMsRef.current = ms;
        latestScrubMsRef.current = ms;
        if (event.scrubbing) {
          scrubThumbPumpRef.current?.request(progressSec);
        }
        return;
      }

      if (event.scrubbing && !wasScrubbing) {
        enableScrubModeRef.current(true);
        try {
          player.pause();
        } catch {
          /* ignore */
        }
        // Defer full-file scrub cache until the trainer actually scrubs.
        if (isRemoteClipMediaUri(mediaUri)) {
          void ensureClipCached(mediaUri).then((local) => {
            if (!local || scrubThumbPumpRef.current == null) return;
            logScrub("thumb", "local-cache-ready-kick", {}, { force: true });
            try {
              const d = Number(player.duration);
              if (Number.isFinite(d) && d > 0) {
                scrubThumbPumpRef.current?.prewarm(d);
              }
            } catch {
              /* ignore */
            }
          });
        }
      }
      liveScrubMsRef.current = ms;
      latestScrubMsRef.current = ms;
      applySeekRef.current(ms, { force: !event.scrubbing });
      if (!event.scrubbing) {
        enableScrubModeRef.current(false);
        // Explicit play state on the commit beats a stale local `isPlaying` (stop on this frame).
        if (typeof event.playing === "boolean") pendingPlayRef.current = event.playing;
        // Overlay clear owned by scrubbing-end handoff (avoids blink before force paint).
        applyPlayStateRef.current(pendingPlayRef.current);
      }
    });
  }, [player, scrubAcceptLocked, scrubPaneIndex, scrubVideoId, mediaUri]);

  const flushPending = useCallback(() => {
    if (!loadedRef.current) return;
    if (pendingSeekMsRef.current != null) {
      const ms = pendingSeekMsRef.current;
      pendingSeekMsRef.current = null;
      void applySeek(ms, { force: true });
    }
    if (!scrubbingRef.current) {
      void applyPlayState(pendingPlayRef.current);
    }
  }, [applyPlayState, applySeek]);

  const queueSeek = useCallback(
    (ms: number, coalesce: boolean) => {
      if (!loadedRef.current) {
        pendingSeekMsRef.current = ms;
        return;
      }
      liveScrubMsRef.current = ms;
      latestScrubMsRef.current = ms;
      // Always apply now (web onChange). Coalesce only skips identical targets via applySeek.
      void applySeek(ms, { force: !coalesce });
    },
    [applySeek]
  );

  useEffect(() => {
    pendingPlayRef.current = isPlaying;
    if (!loadedRef.current || scrubbingRef.current) return;
    void applyPlayState(isPlaying);
  }, [applyPlayState, isPlaying]);

  // ONLY keyed on `scrubbing` — other dep changes used to re-enter the "scrub ended"
  // path and disable scrubbingMode mid-drag (frames froze).
  // Mid-scrub seeks: bus → applySeek only (no RAF re-apply; that duplicated chase).
  useEffect(() => {
    enableScrubModeRef.current(scrubbing);
    scrubbingRef.current = scrubbing;
    if (scrubbing) {
      applyPlayStateRef.current(false);
      if (midPlayBufferingRef.current) setMidPlayStall(false);
      // Full-file scrub cache — only when scrubbing starts (not on clip mount).
      if (isRemoteClipMediaUri(mediaUri)) {
        void ensureClipCached(mediaUri).then((local) => {
          if (!local || scrubThumbPumpRef.current == null) return;
          try {
            const d = Number(player.duration);
            if (Number.isFinite(d) && d > 0) {
              scrubThumbPumpRef.current?.prewarm(d);
            }
          } catch {
            /* ignore */
          }
        });
      }
      return;
    }
    // Scrub ended — invalidate chase, force one accurate seek, then drop overlay.
    androidChaseGenRef.current += 1;
    androidChaseMsRef.current = null;
    androidChaseInFlightRef.current = false;
    if (androidChaseTimerRef.current != null) {
      clearTimeout(androidChaseTimerRef.current);
      androidChaseTimerRef.current = null;
    }
    const finalMs = latestScrubMsRef.current ?? liveScrubMsRef.current;
    liveScrubMsRef.current = null;
    if (finalMs != null) {
      // The commit already went through the scrub bus with force — don't seek the same frame again.
      const lastApplied = lastAppliedSeekSecRef.current;
      const alreadyApplied =
        lastApplied != null &&
        Math.abs(lastApplied * 1000 - finalMs) < 10 &&
        Date.now() - lastAppliedSeekAtRef.current < 1500;
      if (!alreadyApplied) applySeekRef.current(finalMs, { force: true });
      latestScrubMsRef.current = null;
    }
    // Keep the still overlay until the decoder shows the released frame (or ~400ms), so the
    // pre-scrub frame never flashes between the thumbnail strip and the real video.
    const releasedAt = Date.now();
    const targetSec = finalMs != null ? Math.max(0, finalMs) / 1000 : null;
    const clearOverlay = () => {
      scrubThumbPumpRef.current?.clear();
      scrubActiveSV.value = 0;
      setScrubSkiaPaint(false);
    };
    let clearTimer: ReturnType<typeof setTimeout> | null = null;
    const pollOverlay = () => {
      const elapsed = Date.now() - releasedAt;
      const landed =
        targetSec == null ||
        Math.abs((player.currentTime || 0) - targetSec) <= ANDROID_SCRUB_CHASE_LAND_SEC;
      if ((landed && elapsed >= 90) || elapsed >= 400) {
        clearOverlay();
        return;
      }
      clearTimer = setTimeout(pollOverlay, 30);
    };
    clearTimer = setTimeout(pollOverlay, 90);
    try {
      player.seekTolerance = { toleranceBefore: 0, toleranceAfter: 0 };
    } catch {
      /* ignore */
    }
    if (loadedRef.current) {
      applyPlayStateRef.current(pendingPlayRef.current);
    }
    return () => {
      if (clearTimer != null) clearTimeout(clearTimer);
    };
    // ponytail: intentionally omit `player` — remount mid-drag was clearing thumbs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrubbing]);

  useEffect(() => {
    if (seekTargetMs == null) return;
    // Mid-scrub: scrub bus owns player seeks (web `currentTime = progress` parity).
    // Applying React seekTargetMs here races ExoPlayer and desyncs thumb ↔ frame.
    if (scrubbingRef.current) {
      pendingSeekMsRef.current = seekTargetMs;
      return;
    }
    if (!loadedRef.current) {
      pendingSeekMsRef.current = seekTargetMs;
      return;
    }
    pendingSeekMsRef.current = null;
    // The scrub bus already applied this exact target (PLAY/PAUSE/commit publish both) — a
    // second force-seek only adds a ±0.02s nudge, a rebuffer and a visible hitch.
    const lastApplied = lastAppliedSeekSecRef.current;
    if (
      lastApplied != null &&
      Math.abs(lastApplied * 1000 - seekTargetMs) < 10 &&
      Date.now() - lastAppliedSeekAtRef.current < 1500 &&
      Math.abs((player.currentTime || 0) * 1000 - seekTargetMs) < 250
    ) {
      return;
    }
    queueSeek(seekTargetMs, false);
  }, [player, queueSeek, seekTargetMs, seekNonce]);

  useEffect(() => {
    if (!loadedRef.current) return;
    flushPending();
  }, [flushPending, mediaUri]);

  useEffect(() => {
    return () => {
      androidChaseGenRef.current += 1;
      if (androidChaseTimerRef.current != null) {
        clearTimeout(androidChaseTimerRef.current);
        androidChaseTimerRef.current = null;
      }
    };
  }, []);

  const onBufferedSecondsRef = useRef(onBufferedSeconds);
  onBufferedSecondsRef.current = onBufferedSeconds;

  const reportBuffered = useCallback(() => {
    const buffered = player.bufferedPosition;
    if (typeof buffered === "number" && buffered >= 0 && player.duration > 0) {
      onBufferedSecondsRef.current?.(buffered, player.duration);
    }
  }, [player]);

  const setMidPlayStall = useCallback((stalling: boolean) => {
    if (midPlayBufferingRef.current === stalling) return;
    midPlayBufferingRef.current = stalling;
    setMidPlayBuffering(stalling);
    onMidPlayBufferingRef.current?.(stalling);
  }, []);

  useEffect(() => {
    if (isPlaying) return;
    if (midPlayWaitingTimerRef.current) {
      clearTimeout(midPlayWaitingTimerRef.current);
      midPlayWaitingTimerRef.current = null;
    }
    setMidPlayStall(false);
  }, [isPlaying, setMidPlayStall]);

  const evaluateMidPlayBuffer = useCallback(() => {
    if (!loadedRef.current || playbackError) return;
    if (scrubbingRef.current) return;
    const buffered = player.bufferedPosition;
    const current = player.currentTime || 0;
    if (typeof buffered !== "number" || !Number.isFinite(buffered)) return;
    const ahead = buffered - current;
    const wantsPlay = pendingPlayRef.current;
    const duration = player.duration;
    // Nothing left to buffer: a fully-buffered clip (or its last frames) is not a stall.
    const atEnd =
      duration > 0 && (buffered >= duration - 0.25 || current >= duration - 0.35);
    // Stall: intended play but little/no buffer ahead of playhead.
    if (wantsPlay && !atEnd && ahead < 0.25) {
      if (midPlayWaitingTimerRef.current) return;
      const startedAt = current;
      midPlayWaitingTimerRef.current = setTimeout(() => {
        midPlayWaitingTimerRef.current = null;
        if (!loadedRef.current || scrubbingRef.current) return;
        const b = player.bufferedPosition;
        const c = player.currentTime || 0;
        const a = typeof b === "number" && Number.isFinite(b) ? b - c : 0;
        // A real stall freezes the playhead; low buffer while it still advances is just a tight buffer.
        const advanced = c - startedAt >= 0.05;
        if (pendingPlayRef.current && a < 0.25 && !advanced) {
          setMidPlayStall(true);
        }
      }, 500);
      return;
    }
    if (midPlayWaitingTimerRef.current) {
      clearTimeout(midPlayWaitingTimerRef.current);
      midPlayWaitingTimerRef.current = null;
    }
    if (midPlayBufferingRef.current && (atEnd || ahead >= 0.5)) {
      setMidPlayStall(false);
    }
  }, [playbackError, player, setMidPlayStall]);

  useEffect(() => {
    return () => {
      if (midPlayWaitingTimerRef.current) {
        clearTimeout(midPlayWaitingTimerRef.current);
        midPlayWaitingTimerRef.current = null;
      }
    };
  }, []);

  useEventListener(player, "statusChange", ({ status }) => {
    if (status === "error") {
      if (midPlayWaitingTimerRef.current) {
        clearTimeout(midPlayWaitingTimerRef.current);
        midPlayWaitingTimerRef.current = null;
      }
      setMidPlayStall(false);
      setInitialLoading(false);
      setPlaybackError(true);
      return;
    }
    if (status === "readyToPlay") {
      if (!loadedRef.current) {
        loadedRef.current = true;
        if (!readyNotifiedRef.current) {
          readyNotifiedRef.current = true;
          onReady?.();
        }
        setInitialLoading(false);
        flushPending();
      } else if (initialLoading) {
        setInitialLoading(false);
        flushPending();
      }
      if (player.duration > 0) {
        onDurationSeconds?.(player.duration);
        scrubThumbPumpRef.current?.prewarm(player.duration);
      }
      // Paused start: timeUpdate may not fire — report buffer so VIDEO_READY can unlock.
      reportBuffered();
      const size = player.videoTrack?.size;
      if (size && size.width > 0 && size.height > 0) {
        applyNaturalSize(size.width, size.height);
      }
    }
  });

  // Ready but never painted: rebuild the native surface (bounded) instead of leaving a blank pane.
  useEffect(() => {
    if (!mediaUri || initialLoading || playbackError || frameRendered) return;
    // Remounting AVPlayer mid-lesson hung the UI (MOBILE-APPLICATION-14).
    if (getLiveLessonCrashContext().lessonId) return;
    const timer = setTimeout(() => {
      const attempt = frameRemountsRef.current;
      logScrub(
        "thumb",
        "first-frame-missing",
        { videoId: scrubVideoId, attempt, retryKey },
        { force: true }
      );
      if (attempt >= 2) return;
      frameRemountsRef.current = attempt + 1;
      sampleHeapBreadcrumb("clip_view_remount", { videoId: scrubVideoId, attempt: attempt + 1 });
      setViewNonce((n) => n + 1);
    }, 2_500);
    return () => clearTimeout(timer);
  }, [frameRendered, initialLoading, mediaUri, playbackError, retryKey, scrubVideoId, viewNonce]);

  useEffect(() => {
    if (!mediaUri || !initialLoading) return;
    const timer = setTimeout(() => {
      setMidPlayStall(false);
      setInitialLoading(false);
      setPlaybackError(true);
    }, CLIP_INITIAL_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [initialLoading, mediaUri, retryKey, setMidPlayStall]);

  useEventListener(player, "videoTrackChange", ({ videoTrack }) => {
    const size = videoTrack?.size;
    if (size && size.width > 0 && size.height > 0) {
      applyNaturalSize(size.width, size.height);
    }
  });

  // Some Android builds report videoTrack.size after the first readyToPlay — poll briefly.
  useEffect(() => {
    if (playbackError) return;
    let ticks = 0;
    const id = setInterval(() => {
      ticks += 1;
      const size = player.videoTrack?.size;
      if (size && size.width > 16 && size.height > 16) {
        applyNaturalSize(size.width, size.height);
        clearInterval(id);
        return;
      }
      if (ticks >= 20) clearInterval(id);
    }, 250);
    return () => clearInterval(id);
  }, [applyNaturalSize, playbackError, player, retryKey, mediaUri]);

  // Buffer can grow while paused — keep reporting until we have a usable ahead window.
  useEffect(() => {
    if (playbackError || !onBufferedSeconds) return;
    let ticks = 0;
    const id = setInterval(() => {
      ticks += 1;
      reportBuffered();
      if (ticks >= 40) clearInterval(id);
    }, 250);
    return () => clearInterval(id);
  }, [playbackError, player, retryKey, mediaUri, onBufferedSeconds, reportBuffered]);

  const onProgressSecondsRef = useRef(onProgressSeconds);
  onProgressSecondsRef.current = onProgressSeconds;
  const onDurationSecondsRef = useRef(onDurationSeconds);
  onDurationSecondsRef.current = onDurationSeconds;
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;

  useEventListener(player, "timeUpdate", ({ currentTime }) => {
    // Don't fight the scrub thumb / remote scrub with stale decoder timestamps.
    if (scrubbingRef.current) return;
    onProgressSecondsRef.current?.(currentTime || 0);
    if (player.duration > 0) onDurationSecondsRef.current?.(player.duration);
    reportBuffered();
    evaluateMidPlayBuffer();
  });

  // Chase completion: lets the next mid-drag seek start as soon as the previous one landed.
  // Separate from the listener above, which ignores events while scrubbing.
  useEventListener(player, "timeUpdate", ({ currentTime }) => {
    if (!androidChaseInFlightRef.current) return;
    if (
      Math.abs((currentTime || 0) - androidChaseTargetSecRef.current) <=
      ANDROID_SCRUB_CHASE_LAND_SEC
    ) {
      finishAndroidChase();
    }
  });

  useEventListener(player, "playToEnd", () => {
    if (midPlayWaitingTimerRef.current) {
      clearTimeout(midPlayWaitingTimerRef.current);
      midPlayWaitingTimerRef.current = null;
    }
    // End first so a stall-recovery resync never re-arms play on a clip that just finished.
    onEndedRef.current?.();
    setMidPlayStall(false);
  });

  const onLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const { width, height } = e.nativeEvent.layout;
      frameSize.current = { w: width, h: height };
      if (width > 0 && height > 0) {
        setFrameRect({ width, height });
        onFrameLayout?.(width, height);
        reportAnnotationRect();
      }
    },
    [onFrameLayout, reportAnnotationRect]
  );

  const clampPanForFrameLocal = useCallback(
    (next: PanPoint, zoomLevel: number) => {
      const { w, h } = frameSize.current;
      if (w <= 0 || h <= 0) return next;
      return clampPanForFrame(next, w, h, zoomLevel);
    },
    []
  );

  const applyZoomPan = useCallback(
    (nextZoom: number, nextPan: PanPoint, emit: ZoomPanEmitMode = "throttle") => {
      const z = clampZoom(nextZoom);
      let p = clampPanForFrameLocal(nextPan, z);
      if (z <= 1) {
        p = { x: 0, y: 0 };
      }
      liveZoom.current = z;
      livePan.current = p;
      setDisplayZoom(z);
      setDisplayPan(p);
      onZoomPanChange?.(z, p, emit);
      reportAnnotationRect();
    },
    [clampPanForFrameLocal, onZoomPanChange, reportAnnotationRect]
  );

  const endGesture = useCallback(() => {
    gesturingRef.current = false;
    onZoomPanEnd?.();
  }, [onZoomPanEnd]);

  const pinchBegin = useCallback(() => {
    gesturingRef.current = true;
    pinchStartZoom.current = liveZoom.current;
  }, []);

  const panBegin = useCallback(() => {
    gesturingRef.current = true;
    panAtGrant.current = { ...livePan.current };
  }, []);

  const onPinchUpdate = useCallback(
    (scale: number) => {
      const nextZoom = clampZoom(pinchStartZoom.current * scale);
      const nextPan = clampPanForFrameLocal(livePan.current, nextZoom);
      applyZoomPan(nextZoom, nextPan, "throttle");
    },
    [applyZoomPan, clampPanForFrameLocal]
  );

  const onPanUpdate = useCallback(
    (translationX: number, translationY: number) => {
      const zoomNow = liveZoom.current || 1;
      if (zoomNow <= 1.001) return;
      // Pan is outside the scale layer — gesture deltas are already in frame space.
      const next = {
        x: panAtGrant.current.x + translationX,
        y: panAtGrant.current.y + translationY,
      };
      applyZoomPan(zoomNow, next, "throttle");
    },
    [applyZoomPan]
  );

  // Match web: don't fight scrub with pinch/pan mid-drag.
  const pinchGesture = useMemo(() => {
    if (!zoomGesturesEnabled || scrubbing || !onZoomPanChange) {
      return Gesture.Pinch().enabled(false);
    }
    return Gesture.Pinch()
      .onBegin(() => {
        runOnJS(pinchBegin)();
      })
      .onUpdate((e) => {
        runOnJS(onPinchUpdate)(e.scale);
      })
      .onFinalize(() => {
        runOnJS(endGesture)();
      });
  }, [
    endGesture,
    onPinchUpdate,
    onZoomPanChange,
    pinchBegin,
    scrubbing,
    zoomGesturesEnabled,
  ]);

  const panGesture = useMemo(() => {
    if (!zoomGesturesEnabled || scrubbing || !onZoomPanChange) {
      return Gesture.Pan().enabled(false);
    }
    return Gesture.Pan()
      .maxPointers(1)
      .minPointers(1)
      .activeOffsetX([-4, 4])
      .activeOffsetY([-4, 4])
      .onBegin(() => {
        runOnJS(panBegin)();
      })
      .onUpdate((e) => {
        runOnJS(onPanUpdate)(e.translationX, e.translationY);
      })
      .onFinalize(() => {
        runOnJS(endGesture)();
      });
  }, [endGesture, onPanUpdate, onZoomPanChange, panBegin, scrubbing, zoomGesturesEnabled]);

  const clipGestures = useMemo(
    () => Gesture.Simultaneous(pinchGesture, panGesture),
    [pinchGesture, panGesture]
  );

  const handleRetry = useCallback(() => {
    setPlaybackError(false);
    setInitialLoading(true);
    setRetryKey((k) => k + 1);
    void player.replaceAsync({ uri: mediaUri }).catch(() => {
      setInitialLoading(false);
      setPlaybackError(true);
    });
  }, [mediaUri, player]);

  if (!mediaUri) {
    return (
      <View style={styles.wrap}>
        <View style={styles.errorOverlay}>
          <Icon
            name="alert-circle-outline"
            size={28}
            color={meetingTheme.clipMuted}
          />
          <Text style={styles.errorTitle}>Video unavailable</Text>
          <Text style={styles.errorBody}>
            This clip does not have a playable video source.
          </Text>
        </View>
      </View>
    );
  }

  if (playbackError) {
    return (
      <View style={styles.wrap}>
        <View style={styles.errorOverlay}>
          <Icon name="alert-circle-outline" size={28} color={meetingTheme.clipMuted} />
          <Text style={styles.errorTitle}>Clip unavailable</Text>
          <Text style={styles.errorBody}>This clip could not be loaded. Check your connection and try again.</Text>
          <Pressable onPress={handleRetry} style={styles.retryBtn} accessibilityRole="button">
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <GestureDetector gesture={clipGestures}>
      {/* Pan outside scale so clampPanForFrame max = frame*(z-1)/2 stays correct. */}
      <View style={styles.wrap} onLayout={onLayout} collapsable={false}>
        {initialLoading ? (
          <ClipPosterLayer uri={resolvedPoster} onError={() => setPosterFailed(true)} />
        ) : null}
        <View style={styles.clipMask} collapsable={false}>
          <View
            style={[
              styles.panLayer,
              {
                transform: [
                  { translateX: displayPan.x },
                  { translateY: displayPan.y },
                ],
              },
            ]}
          >
            <View
              style={[
                styles.transformLayer,
                { transform: [{ scale: displayZoom }] },
              ]}
            >
              <VideoView
                key={`${remoteUri}-${retryKey}-${viewNonce}`}
                player={player}
                onFirstFrameRender={() => setFrameRendered(true)}
                style={[
                  styles.player,
                  initialLoading ? { opacity: 0 } : null,
                  // Hide frozen decoder only when Skia strip can paint.
                  scrubSkiaPaint && skiaStrip.images.length > 0
                    ? { opacity: 0 }
                    : null,
                ]}
                contentFit="contain"
                nativeControls={false}
                // Android SurfaceView often won't repaint seek-while-paused under
                // parent transforms (zoom/pan). TextureView matches web frame updates.
                surfaceType={Platform.OS === "android" ? "textureView" : undefined}
                useExoShutter={false}
              />
            </View>
          </View>
          {/* Native VideoView surfaces can consume multi-touch on some devices.
              Keep a transparent gesture target above the video but below
              annotations and the stage controls. */}
          {zoomGesturesEnabled ? (
            <View style={styles.gestureSurface} pointerEvents="box-only" />
          ) : null}
          {/* Outside scale: full frame (incl. letterbox/pillarbox bars) so the trainer can
              annotate beside the picture; the canvas maps to content UV itself. */}
          {annotationOverlay && frameRect.width > 0 && frameRect.height > 0 ? (
            <View
              style={[StyleSheet.absoluteFill, { zIndex: 4 }]}
              pointerEvents="box-none"
              collapsable={false}
            >
              {annotationOverlay}
            </View>
          ) : null}
          <ClipScrubSkiaOverlay
            images={skiaStrip.images}
            times={skiaStrip.times}
            scrubSec={scrubSecSV}
            active={scrubActiveSV}
          />
        </View>
        {initialLoading ? (
          <View
            style={[
              styles.loadingChipWrap,
              resolvedPoster ? styles.loadingChipWrapBottom : styles.loadingChipWrapCenter,
            ]}
            pointerEvents="none"
          >
            <View style={styles.loadingChip}>
              <ActivityIndicator size="small" color="#fff" />
              <Text style={styles.loadingChipText}>
                {resolvedPoster ? "Preparing video…" : "Loading video…"}
              </Text>
            </View>
          </View>
        ) : midPlayBuffering ? (
          <View style={[styles.loadingChipWrap, styles.loadingChipWrapCenter]} pointerEvents="none">
            <View style={styles.loadingChip}>
              <ActivityIndicator size="small" color="#fff" />
              <Text style={styles.loadingChipText}>Buffering…</Text>
            </View>
          </View>
        ) : null}
        {showSpeedBadge ? (
          <ClipSpeedBadge
            rate={playbackRate}
            interactive={!!onCyclePlaybackRate}
            onCycle={onCyclePlaybackRate}
          />
        ) : null}
      </View>
    </GestureDetector>
  );
}

function ClipPosterLayer({
  uri,
  onError,
}: {
  uri: string | null;
  onError: () => void;
}) {
  return (
    <View style={styles.posterLayer} pointerEvents="none">
      {uri ? (
        <Image
          source={{ uri }}
          style={styles.posterImage}
          contentFit="contain"
          onError={onError}
          accessibilityLabel="Clip thumbnail"
        />
      ) : (
        <Image
          source={brandImages.defaultVideoThumb}
          style={styles.posterImage}
          contentFit="contain"
          accessibilityLabel="Clip thumbnail"
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    backgroundColor: meetingTheme.clipStage,
    overflow: "hidden",
  },
  /** Absolute mask — Android often fails to clip scaled flex children without this. */
  clipMask: {
    ...StyleSheet.absoluteFill,
    overflow: "hidden",
  },
  panLayer: {
    width: "100%",
    height: "100%",
  },
  transformLayer: {
    width: "100%",
    height: "100%",
    backgroundColor: meetingTheme.clipStage,
  },
  gestureSurface: {
    ...StyleSheet.absoluteFill,
    zIndex: 3,
  },
  player: {
    width: "100%",
    height: "100%",
    backgroundColor: meetingTheme.clipStage,
  },
  posterLayer: {
    ...StyleSheet.absoluteFill,
    zIndex: 1,
    backgroundColor: "#0b0d14",
    alignItems: "center",
    justifyContent: "center",
  },
  posterImage: {
    width: "100%",
    height: "100%",
  },
  loadingChipWrap: {
    ...StyleSheet.absoluteFill,
    zIndex: 5,
    alignItems: "center",
    pointerEvents: "none",
  },
  loadingChipWrapCenter: {
    justifyContent: "center",
  },
  loadingChipWrapBottom: {
    justifyContent: "flex-end",
    paddingBottom: 14,
  },
  loadingChip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "rgba(8, 12, 28, 0.78)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.16)",
  },
  loadingChipText: {
    color: "rgba(255,255,255,0.94)",
    fontSize: 12,
    fontWeight: "700",
  },
  errorOverlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    gap: 8,
    backgroundColor: meetingTheme.clipErrorBg,
  },
  errorTitle: {
    color: meetingTheme.clipErrorTitle,
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
  },
  errorBody: {
    color: meetingTheme.clipMuted,
    fontSize: 12,
    textAlign: "center",
    lineHeight: 17,
  },
  retryBtn: {
    marginTop: 4,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: meetingTheme.clipRetryBg,
  },
  retryText: {
    color: meetingTheme.white,
    fontSize: 13,
    fontWeight: "700",
  },
});
