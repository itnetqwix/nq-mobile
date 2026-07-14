/**
 * ClipPlayer — lesson clip with trainer pinch-zoom + pan (synced to trainee).
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";
import { useEventListener } from "expo";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { Ionicons } from "@expo/vector-icons";
import { clampPanForFrame, type PanPoint } from "../clipZoomPanUtils";
import {
  getObjectFitContainRect,
  resolveDisplayNaturalSize,
} from "../annotationCoords";
import {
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
  scrubThumbImageSource,
  type ScrubThumb,
  type ScrubThumbnailPump,
} from "../clipScrubThumbnailPump";
import {
  bumpScrubCounter,
  logScrub,
} from "../clipScrubDebug";
import { meetingTheme } from "../meetingTheme";

export type ClipPlayerHandle = {
  play: () => Promise<void> | void;
  pause: () => Promise<void> | void;
  seekTo: (seconds: number) => Promise<void> | void;
};

export type ZoomPanEmitMode = false | "throttle" | "immediate";

type Props = {
  uri: string;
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
  onFrameLayout?: (width: number, height: number) => void;
  /** Intrinsic video dimensions (for annotation UV mapping). */
  onNaturalSize?: (width: number, height: number) => void;
  /** Visible contain-rect inside this player frame (unzoomed — annotation layer mounts here). */
  onAnnotationVideoRect?: (rect: { x: number; y: number; width: number; height: number }) => void;
  /**
   * Media-anchored annotation UI, rendered inside the zoom/pan transform at the
   * unzoomed contain rect so strokes stay locked to the video (no double zoom).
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
  isPlaying,
  seekTargetMs,
  seekNonce,
  scrubbing = false,
  scrubVideoId = null,
  scrubAcceptLocked = false,
  scrubPaneIndex = 0,
  zoom = 1,
  pan,
  zoomGesturesEnabled = false,
  onZoomPanChange,
  onZoomPanEnd,
  onProgressSeconds,
  onDurationSeconds,
  onEnded,
  onReady,
  onFrameLayout,
  onNaturalSize,
  onAnnotationVideoRect,
  annotationOverlay,
}: Props) {
  const [initialLoading, setInitialLoading] = useState(true);
  const [playbackError, setPlaybackError] = useState(false);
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
  const pendingPlayRef = useRef(isPlaying);
  const pendingSeekMsRef = useRef<number | null>(null);
  const scrubbingRef = useRef(scrubbing);
  const seekRafRef = useRef<number | null>(null);
  const latestScrubMsRef = useRef<number | null>(null);
  const liveScrubMsRef = useRef<number | null>(null);
  /** Last applied seek (sec) — avoid Android `currentTime` getter (runBlocking). */
  const lastAppliedSeekSecRef = useRef<number | null>(null);
  /** Android chase-seek: in-flight seek + latest thumb target. */
  const androidChaseInFlightRef = useRef(false);
  const androidChaseMsRef = useRef<number | null>(null);
  const androidChaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const frameSize = useRef({ w: 0, h: 0 });
  const gesturingRef = useRef(false);
  const pinchStartZoom = useRef(1);
  const panAtGrant = useRef<PanPoint>({ x: 0, y: 0 });
  const liveZoom = useRef(1);
  const livePan = useRef<PanPoint>({ x: 0, y: 0 });
  const naturalSizeRef = useRef<{ width: number; height: number } | null>(null);
  /** Codec size before rotation heuristic — re-resolved when the player frame lays out. */
  const rawNaturalSizeRef = useRef<{ width: number; height: number } | null>(null);
  const [scrubThumb, setScrubThumb] = useState<ScrubThumb | null>(null);
  const scrubThumbPumpRef = useRef<ScrubThumbnailPump | null>(null);
  const applySeekRef = useRef<(ms: number, opts?: { force?: boolean }) => void>(
    () => undefined
  );
  const enableScrubModeRef = useRef<(enabled: boolean) => void>(() => undefined);
  const applyPlayStateRef = useRef<(playing: boolean) => void>(() => undefined);

  const player = useVideoPlayer(uri ? { uri } : null, (p) => {
    p.loop = false;
    p.timeUpdateEventInterval = CLIP_PLAYER_TIME_UPDATE_SEC;
    p.seekTolerance = { toleranceBefore: 0, toleranceAfter: 0 };
    p.scrubbingModeOptions = { scrubbingModeEnabled: false };
  });

  const reportAnnotationRect = useCallback(() => {
    const { w, h } = frameSize.current;
    const raw = rawNaturalSizeRef.current;
    if (w <= 0 || h <= 0 || !raw || raw.width <= 0 || raw.height <= 0) return;
    // Lock orientation after first resolve — re-running the contain-area heuristic
    // on dual→expand flips landscape↔portrait and shifts annotation UV mapping.
    let resolved = naturalSizeRef.current;
    if (!resolved) {
      resolved = resolveDisplayNaturalSize(w, h, raw.width, raw.height);
      naturalSizeRef.current = resolved;
      onNaturalSize?.(resolved.width, resolved.height);
    }
    const base = getObjectFitContainRect(w, h, resolved.width, resolved.height);
    if (!base) return;
    // Always report / mount on the unzoomed contain box — zoom is the parent transform.
    setBaseContainRect(base);
    onAnnotationVideoRect?.(base);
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
      // New codec size → allow orientation to be chosen once for this track.
      naturalSizeRef.current = null;
      const { w, h } = frameSize.current;
      if (w > 0 && h > 0) {
        reportAnnotationRect();
      } else {
        naturalSizeRef.current = { width: rawW, height: rawH };
        onNaturalSize?.(rawW, rawH);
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
    setInitialLoading(true);
    setPlaybackError(false);
    loadedRef.current = false;
    readyNotifiedRef.current = false;
    pendingPlayRef.current = isPlayingRef.current;
    pendingSeekMsRef.current = seekTargetMs ?? null;
    lastAppliedSeekSecRef.current = null;
    androidChaseInFlightRef.current = false;
    androidChaseMsRef.current = null;
    naturalSizeRef.current = null;
    rawNaturalSizeRef.current = null;
    setBaseContainRect(null);
    if (androidChaseTimerRef.current != null) {
      clearTimeout(androidChaseTimerRef.current);
      androidChaseTimerRef.current = null;
    }
  }, [uri, retryKey]);

  const applyPlayState = useCallback((playing: boolean) => {
    try {
      if (playing) player.play();
      else player.pause();
    } catch {
      /* retry when loaded */
    }
  }, [player]);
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

  const flushAndroidChaseSeek = useCallback(() => {
    if (androidChaseInFlightRef.current) return;
    const ms = androidChaseMsRef.current;
    if (ms == null) return;
    androidChaseMsRef.current = null;
    androidChaseInFlightRef.current = true;
    writeCurrentTime(ms);
    if (androidChaseTimerRef.current != null) {
      clearTimeout(androidChaseTimerRef.current);
    }
    androidChaseTimerRef.current = setTimeout(() => {
      androidChaseTimerRef.current = null;
      androidChaseInFlightRef.current = false;
      if (androidChaseMsRef.current != null) {
        flushAndroidChaseSeek();
      }
    }, ANDROID_SCRUB_CHASE_MS);
  }, [writeCurrentTime]);

  /**
   * Web portrait-calling parity: `video.currentTime = progress` on every drag tick.
   * Do not read `player.currentTime` here — Android getter uses runBlocking and
   * floods the main queue so seeks never paint while scrubbing.
   * Android: chase-seek + generateThumbnailsAsync overlay (Exo often won't paint
   * seek-while-paused under RN transforms).
   */
  const applySeek = useCallback(
    (ms: number, opts?: { force?: boolean }) => {
      liveScrubMsRef.current = ms;
      latestScrubMsRef.current = ms;
      if (scrubbingRef.current) {
        scrubThumbPumpRef.current?.request(Math.max(0, ms) / 1000);
      }
      const chase = shouldQueueAndroidScrubChase({
        platform: Platform.OS,
        scrubbing: scrubbingRef.current,
        force: opts?.force,
      });
      logScrub(
        "seek",
        chase ? "android-chase" : "apply",
        {
          ms: Math.round(ms),
          force: !!opts?.force,
          scrubbing: scrubbingRef.current,
          chase,
          platform: Platform.OS,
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
    [flushAndroidChaseSeek, scrubVideoId, writeCurrentTime]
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

  // Thumbnail pump — paints scrub frames when the decoder stays frozen while paused.
  useEffect(() => {
    const fallback = createUriScrubThumbFallback(uri);
    logScrub(
      "thumb",
      "pump-init",
      {
        uriScheme: uri.includes("://") ? uri.split("://")[0] : "none",
        hasUriFallback: !!fallback,
        videoId: scrubVideoId,
      },
      { force: true }
    );
    const pump = createScrubThumbnailPump({
      player,
      fallbackFetch: fallback,
      isActive: () => scrubbingRef.current,
      onThumb: (thumb) => {
        if (!scrubbingRef.current) {
          setScrubThumb(null);
          return;
        }
        if (thumb) {
          bumpScrubCounter(thumb.uri ? "thumbOkUri" : "thumbOkNative");
          logScrub(
            "ui",
            "thumb-paint",
            {
              atSec: Number(thumb.atSec.toFixed(3)),
              kind: thumb.uri ? "uri" : "native",
              videoId: scrubVideoId,
            },
            { key: scrubVideoId ?? "pane" }
          );
        } else {
          bumpScrubCounter("thumbFail");
          logScrub("thumb", "thumb-null", { videoId: scrubVideoId }, { force: true });
        }
        setScrubThumb(thumb);
      },
    });
    scrubThumbPumpRef.current = pump;
    // If the clip is already loaded, seed the filmstrip cache before first drag.
    try {
      const d = Number(player.duration);
      if (Number.isFinite(d) && d > 0) pump.prewarm(d);
    } catch {
      /* ignore */
    }
    return () => {
      pump.dispose();
      scrubThumbPumpRef.current = null;
      setScrubThumb(null);
    };
  }, [player, scrubVideoId, uri]);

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

      // Thumbs don't need the decoder — paint even before readyToPlay.
      if (!loadedRef.current) {
        pendingSeekMsRef.current = ms;
        liveScrubMsRef.current = ms;
        latestScrubMsRef.current = ms;
        if (event.scrubbing) {
          scrubThumbPumpRef.current?.request(progressSec);
        } else {
          scrubThumbPumpRef.current?.clear();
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
      }
      liveScrubMsRef.current = ms;
      latestScrubMsRef.current = ms;
      applySeekRef.current(ms, { force: !event.scrubbing });
      if (!event.scrubbing) {
        enableScrubModeRef.current(false);
        scrubThumbPumpRef.current?.clear();
        applyPlayStateRef.current(pendingPlayRef.current);
      }
    });
  }, [player, scrubAcceptLocked, scrubPaneIndex, scrubVideoId]);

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
  useEffect(() => {
    enableScrubModeRef.current(scrubbing);
    scrubbingRef.current = scrubbing;
    if (scrubbing) {
      applyPlayStateRef.current(false);
      let cancelled = false;
      let raf = 0;
      let lastQueued = Number.NaN;
      const tick = () => {
        if (cancelled) return;
        const next = liveScrubMsRef.current;
        if (next != null && next !== lastQueued) {
          lastQueued = next;
          applySeekRef.current(next);
        }
        raf = requestAnimationFrame(tick);
        seekRafRef.current = raf;
      };
      raf = requestAnimationFrame(tick);
      seekRafRef.current = raf;
      return () => {
        cancelled = true;
        cancelAnimationFrame(raf);
        if (seekRafRef.current === raf) seekRafRef.current = null;
      };
    }
    // Scrub ended — force the final frame (flush Android chase).
    scrubThumbPumpRef.current?.clear();
    androidChaseMsRef.current = null;
    androidChaseInFlightRef.current = false;
    if (androidChaseTimerRef.current != null) {
      clearTimeout(androidChaseTimerRef.current);
      androidChaseTimerRef.current = null;
    }
    const finalMs = latestScrubMsRef.current ?? liveScrubMsRef.current;
    liveScrubMsRef.current = null;
    if (seekRafRef.current != null) {
      cancelAnimationFrame(seekRafRef.current);
      seekRafRef.current = null;
    }
    if (finalMs != null) {
      applySeekRef.current(finalMs, { force: true });
      latestScrubMsRef.current = null;
    }
    try {
      player.seekTolerance = { toleranceBefore: 0, toleranceAfter: 0 };
    } catch {
      /* ignore */
    }
    if (loadedRef.current) {
      applyPlayStateRef.current(pendingPlayRef.current);
    }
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
    queueSeek(seekTargetMs, false);
  }, [queueSeek, seekTargetMs, seekNonce]);

  useEffect(() => {
    if (!loadedRef.current) return;
    flushPending();
  }, [flushPending, uri]);

  useEffect(() => {
    return () => {
      if (seekRafRef.current != null) cancelAnimationFrame(seekRafRef.current);
      if (androidChaseTimerRef.current != null) {
        clearTimeout(androidChaseTimerRef.current);
        androidChaseTimerRef.current = null;
      }
    };
  }, []);

  useEventListener(player, "statusChange", ({ status }) => {
    if (status === "error") {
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
      const size = player.videoTrack?.size;
      if (size && size.width > 0 && size.height > 0) {
        applyNaturalSize(size.width, size.height);
      }
    }
  });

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
  }, [applyNaturalSize, playbackError, player, retryKey, uri]);

  useEventListener(player, "timeUpdate", ({ currentTime }) => {
    // Don't fight the scrub thumb / remote scrub with stale decoder timestamps.
    if (scrubbingRef.current) return;
    if (onProgressSeconds) onProgressSeconds(currentTime || 0);
    if (player.duration > 0) onDurationSeconds?.(player.duration);
  });

  useEventListener(player, "playToEnd", () => {
    onEnded?.();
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
  }, []);

  if (playbackError) {
    return (
      <View style={styles.wrap}>
        <View style={styles.errorOverlay}>
          <Ionicons name="alert-circle-outline" size={28} color={meetingTheme.clipMuted} />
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
                key={`${uri}-${retryKey}`}
                player={player}
                style={[
                  styles.player,
                  // Mid-scrub: hide frozen decoder frame; still overlay is the paint path
                  // (web paints via currentTime; Exo often will not).
                  scrubThumb ? { opacity: 0 } : null,
                ]}
                contentFit="contain"
                nativeControls={false}
                // Android SurfaceView often won't repaint seek-while-paused under
                // parent transforms (zoom/pan). TextureView matches web frame updates.
                surfaceType={Platform.OS === "android" ? "textureView" : undefined}
                useExoShutter={false}
              />
              {annotationOverlay ? (
                <View
                  style={
                    baseContainRect && baseContainRect.width > 0
                      ? {
                          position: "absolute",
                          left: baseContainRect.x,
                          top: baseContainRect.y,
                          width: baseContainRect.width,
                          height: baseContainRect.height,
                          zIndex: 4,
                        }
                      : frameRect.width > 0
                        ? {
                            ...StyleSheet.absoluteFillObject,
                            zIndex: 4,
                          }
                        : { display: "none" }
                  }
                  pointerEvents="box-none"
                  collapsable={false}
                >
                  {annotationOverlay}
                </View>
              ) : null}
            </View>
          </View>
          {/* Outside zoom/pan — this IS the scrub paint (web currentTime equivalent). */}
          {(() => {
            const src = scrubThumbImageSource(scrubThumb);
            if (!src) return null;
            return (
              <Image
                source={src as never}
                style={styles.scrubPreview}
                contentFit="contain"
                recyclingKey={`scrub-${uri}-${Math.round((scrubThumb?.atSec ?? 0) * 25)}`}
                pointerEvents="none"
              />
            );
          })()}
        </View>
        {initialLoading ? (
          <View style={styles.loadingOverlay} pointerEvents="none">
            <ActivityIndicator size="small" color={meetingTheme.clipMuted} />
            <Text style={styles.loadingText}>Loading video…</Text>
          </View>
        ) : null}
      </View>
    </GestureDetector>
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
    ...StyleSheet.absoluteFillObject,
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
  player: {
    width: "100%",
    height: "100%",
    backgroundColor: meetingTheme.clipStage,
  },
  scrubPreview: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 6,
    backgroundColor: meetingTheme.clipStage,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: meetingTheme.clipLoadingOverlay,
    gap: 8,
  },
  loadingText: {
    color: meetingTheme.clipMuted,
    fontSize: 12,
    fontWeight: "600",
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
