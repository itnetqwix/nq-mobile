/**
 * Private per-user live-lesson recording (native capture + actor Plus+).
 * Finalize only on stop / timer ended — never on extension pause.
 *
 * LiveKit lessons (`media === "livekit"`) use server egress as the locker take.
 * Native / view-shot capture below is the P2P fallback only — bypassed when
 * `serverEgress` is set, and kill-switchable via INSTANT_RECORDING_CAPTURE_ENABLED.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, AppState, Platform } from "react-native";
import type { Socket } from "socket.io-client";

import {
  INSTANT_LESSON_SOCKET_EVENTS,
  SESSION_RECORDING_SOCKET_EVENTS,
} from "../../lib/sessions/sessionContract";
import {
  acquireLessonCaptureInsecureHold,
  releaseLessonCaptureInsecureHold,
  isNativeLessonRecordAvailable,
  startNativeLessonRecord,
  stopNativeLessonRecord,
  takeLastNativeRecordFailure,
  lessonRecordingFileHasAudio,
} from "netqwix-meeting-native";
import { recordRecordingFailure } from "../../lib/sentry";
import { logRecordingEvent, setRecordingLogSession } from "./recordingEventLog";
import {
  startInstantLessonAudioCapture,
  type InstantRecordingCaptureHandle,
} from "./instantLessonRecordingCapture";

const FRAME_PROBE_ATTEMPTS = 5;
const FRAME_PROBE_GAP_MS = 300;
const AUTO_RETRY_MAX = 3;
const AUTO_RETRY_MS = 1500;
const PEER_RECORDING_NOTICE_MS = 2000;
import { muxLessonRecordingUpload } from "./lessonRecordingCompose";
import {
  LESSON_STAGE_FRAME_FPS_CAP,
  LESSON_STAGE_FRAME_SAMPLER_ENABLED,
  startLessonStageFrameSampler,
  type LessonStageFrameSamplerHandle,
} from "./lessonStageFrameSampler";
import { fetchSessionJoinReadiness } from "./sessionLiveApi";
import {
  postRecordingConsent,
  type SessionRecordingFormat,
} from "./sessionRecordingApi";
import type { PendingRecordingTake } from "./pendingRecordingQueue";
import {
  enqueueRecordingUpload,
  reserveRecordingTake,
  retryRecordingUpload,
} from "./recordingUploadManager";
import {
  selectSessionUploads,
  useRecordingUploadStore,
} from "../../stores/recordingUploadStore";
import {
  recordingQualityLabel,
  recordingQualityLabelFromLongEdge,
  resolveCaptureSize,
  allowedCaptureTiers,
  longEdgeForTier,
  type CaptureSize,
  type RecordingQualityTiers,
} from "./recordingQuality";
import {
  detectMobileDeviceClass,
  detectMobileOrientation,
  detectMobileScreenSize,
  scaleFrameUrisToCaptureSize,
} from "./scaleRecordingFrames";
import type { StageFrameCaptureOpts } from "./useMeetingScreenshot";
import * as FileSystem from "expo-file-system/legacy";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { FLAGS, useFeatureFlag } from "../../lib/featureFlags";

/**
 * Legacy device-owned capture (ReplayKit / MediaProjection / view-shot).
 *
 * Keep the implementation as the P2P rollback until LiveKit is production-ready
 * on every client. LiveKit sessions bypass this path and hide its Record toolbar.
 * Flip to `false` only after every environment has completed the server-recording cutover.
 */
export const INSTANT_RECORDING_CAPTURE_ENABLED = true;

const CAPTURE_QUALITY_PREF_KEY = "nq.recording.captureQuality.";

async function hasPlayableVideoFile(
  localUri: string,
  format: SessionRecordingFormat
): Promise<boolean> {
  if (format !== "mp4") return false;
  try {
    const info = await FileSystem.getInfoAsync(localUri, { size: true } as any);
    if (!info.exists || !("size" in info) || Number(info.size) < 64) return false;
    // Size-only: decoding a thumbnail here ran during lesson teardown and
    // coincided with Hermes OOM (MOBILE-APPLICATION-1).
    return true;
  } catch {
    return false;
  }
}

export type RecordingUiState =
  | "idle"
  | "starting"
  | "recording"
  | "paused"
  | "finalizing";

type RecordingGate = {
  can_record: boolean;
  can_record_reason?: "ok" | "plan" | "quota";
  plan_id?: string;
  recording_max_height?: number;
  recording_quality_label?: string | null;
  recording_bitrate?: number;
  recording_fps?: number;
  recording_quality_options?: RecordingQualityTiers[];
};

type Args = {
  socket: Socket | null;
  sessionId: string;
  myId: string;
  peerId: string;
  traineeId: string;
  isTrainer: boolean;
  isInstantLesson: boolean;
  lessonTimerStatus: string;
  bothInLesson?: boolean;
  captureStageFrame?: (opts?: StageFrameCaptureOpts) => Promise<string | null>;
  ensureMicOn?: () => void;
};

/** Safety-net sampler cadence while the native recorder owns the take. */
const SAFETY_NET_FRAME_INTERVAL_MS = 1_000;

/**
 * Join opt-in answer per lesson. The hook is rebuilt when the meeting screen
 * remounts (reconnect, return from background), and its own refs reset with it —
 * which re-showed "Record this lesson?" mid-lesson after consent was already given.
 */
const joinAnswerByLesson = new Map<string, "accepted" | "declined">();

export function useInstantLessonRecording({
  socket,
  sessionId,
  myId,
  peerId,
  traineeId,
  isTrainer,
  lessonTimerStatus,
  bothInLesson = true,
  captureStageFrame,
  ensureMicOn,
}: Args) {
  const [localRecordingLive, setLocalRecordingLive] = useState(false);
  const [recordingUiState, setRecordingUiState] =
    useState<RecordingUiState>("idle");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [peerRecordingLive, setPeerRecordingLive] = useState(false);
  const [traineeNoticeOpen, setTraineeNoticeOpen] = useState(false);
  useEffect(() => {
    setRecordingLogSession(sessionId || null);
    return () => setRecordingLogSession(null);
  }, [sessionId]);
  useEffect(() => {
    if (!traineeNoticeOpen) return;
    const t = setTimeout(() => setTraineeNoticeOpen(false), PEER_RECORDING_NOTICE_MS);
    return () => clearTimeout(t);
  }, [traineeNoticeOpen]);
  const uploading = useRecordingUploadStore((s) =>
    Object.values(s.uploads).some(
      (u) => u.sessionId === sessionId && u.status === "uploading"
    )
  );
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [consentOpen, setConsentOpen] = useState(false);
  const [joinOptInOpen, setJoinOptInOpen] = useState(false);
  const hadUploadedTakeRef = useRef(false);
  const [hadRecordingThisSession, setHadRecordingThisSession] = useState(false);
  useEffect(() => {
    if (hadRecordingThisSession) hadRecordingRef.current = true;
  }, [hadRecordingThisSession]);
  const [gate, setGate] = useState<RecordingGate | null>(null);
  const gateRef = useRef<RecordingGate | null>(null);
  const [gateLoadError, setGateLoadError] = useState<string | null>(null);
  const [captureQuality, setCaptureQualityState] =
    useState<RecordingQualityTiers | null>(null);
  const captureQualityRef = useRef<RecordingQualityTiers | null>(null);
  captureQualityRef.current = captureQuality;
  // iOS native record predates the flag; only the new Android recorder is gated.
  const nativeRecordingV2On = useFeatureFlag(FLAGS.nativeRecordingV2);
  const nativeRecordAllowedRef = useRef(false);
  nativeRecordAllowedRef.current = Platform.OS !== "android" || nativeRecordingV2On;
  const recordingDeclinedRef = useRef(false);
  const autoStartArmedRef = useRef(false);
  const autoRetryCountRef = useRef(0);
  const autoRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [autoRetryTick, setAutoRetryTick] = useState(0);
  const [screenCaptureWarning, setScreenCaptureWarning] = useState(false);
  const [upgradePromptOpen, setUpgradePromptOpen] = useState(false);
  const [freezeRemoteForCapture, setFreezeRemoteForCapture] = useState(false);
  /** Peer was notified that this device is being OS-captured (vs local lock). */
  const [peerCaptureNotice, setPeerCaptureNotice] = useState(false);
  const startedRef = useRef(false);
  const serverEgressRef = useRef(false);
  const [serverEgress, setServerEgress] = useState(false);
  const [serverEgressFailed, setServerEgressFailed] = useState(false);
  /** Server recording confirmed live (webhook) — drives the top-bar REC chip. */
  const [serverEgressLive, setServerEgressLive] = useState(false);
  // Synchronous re-entrancy guard: beginRecording awaits the gate before
  // startedRef flips, and a second native start discards the take in progress.
  const beginningRef = useRef(false);
  const restartOnForegroundRef = useRef(false);
  const joinPromptShownRef = useRef(false);
  /** Join opt-in accepted this session — skip second Record consent modal. */
  const joinConsentAcceptedRef = useRef(false);
  const pendingRecordOnStartRef = useRef(false);
  const intentionalCaptureRef = useRef(false);
  /** Ignore OS isCaptured until this epoch ms (ReplayKit teardown settle). */
  const intentionalSettleUntilRef = useRef(0);
  const insecureHoldActiveRef = useRef(false);
  const osCaptureActiveRef = useRef(false);
  const captureRef = useRef<InstantRecordingCaptureHandle | null>(null);
  const nativeRecordActiveRef = useRef(false);
  const [captureMode, setCaptureMode] = useState<"view_shot" | "native_screen">(
    "view_shot"
  );
  const captureModeRef = useRef<"view_shot" | "native_screen">("view_shot");
  captureModeRef.current = captureMode;
  const frameSamplerRef = useRef<LessonStageFrameSamplerHandle | null>(null);
  const captureBurstRef = useRef(0);
  const captureStartedAtRef = useRef<number | null>(null);
  const segmentStartedAtRef = useRef<number | null>(null);
  const accumulatedMsRef = useRef(0);
  const captureMetaRef = useRef<
    (CaptureSize & { device_class: "phone" | "tablet" | "desktop" | "unknown" }) | null
  >(null);
  const finalizeInFlightRef = useRef(false);
  /** True once any take started this lesson — a cancelled Leave only resumes a lesson that was recording. */
  const hadRecordingRef = useRef(false);
  /** In-flight S3 upload promise — leave gate awaits this after stop returns. */
  const uploadInFlightRef = useRef<Promise<void> | null>(null);
  const uploadingRef = useRef(false);

  /** True while Plus+ Record owns the capture path (incl. ReplayKit teardown). */
  const shouldIgnoreOsCapture = useCallback(() => {
    return (
      intentionalCaptureRef.current ||
      startedRef.current ||
      nativeRecordActiveRef.current ||
      finalizeInFlightRef.current ||
      uploadingRef.current ||
      !!uploadInFlightRef.current ||
      Date.now() < intentionalSettleUntilRef.current
    );
  }, []);

  const clearIntentionalCapture = useCallback((settleMs = 2500) => {
    intentionalCaptureRef.current = false;
    intentionalSettleUntilRef.current = Date.now() + settleMs;
  }, []);
  const captureStageFrameRef = useRef(captureStageFrame);
  captureStageFrameRef.current = captureStageFrame;

  const captureRecordingFrame = useCallback(async () => {
    const capture = captureStageFrameRef.current;
    if (!capture) return null;
    const meta = captureMetaRef.current;
    if (meta && meta.width > 0) {
      return capture({
        width: meta.width,
        height: meta.height > 0 ? meta.height : undefined,
        quality: 0.72,
      });
    }
    return capture({ quality: 0.72 });
  }, []);

  const refreshGate = useCallback(async () => {
    if (!sessionId) return null;
    try {
      const readiness = await fetchSessionJoinReadiness(sessionId);
      const egress = readiness?.media === "livekit";
      serverEgressRef.current = egress;
      setServerEgress(egress);
      // Late join / reconnect missed LESSON_RECORDING_STARTED: seed from stored status.
      const srv = (readiness as { server_recording?: string | null } | null)
        ?.server_recording;
      if (srv === "started") {
        setServerEgressLive(true);
        setServerEgressFailed(false);
      } else if (srv === "failed" || srv === "complete") {
        setServerEgressLive(false);
      }
      const rec = readiness?.recording as
        | {
            can_record?: boolean;
            can_record_reason?: "ok" | "plan" | "quota";
            plan_id?: string;
            recording_max_height?: number;
            recording_quality_label?: string | null;
            recording_bitrate?: number;
            recording_fps?: number;
            recording_quality_options?: RecordingQualityTiers[];
          }
        | undefined;
      if (!rec) {
        console.warn(
          "[recording] session-join-readiness response has no `recording` field — check API contract for",
          sessionId
        );
        if (gateRef.current == null) {
          setGateLoadError(
            "Recording options unavailable. Check your connection and tap retry."
          );
        }
        return null;
      }
      const maxLong = Number(rec.recording_max_height || 0);
      const optionsFromApi = Array.isArray(rec.recording_quality_options)
        ? rec.recording_quality_options.filter((t): t is RecordingQualityTiers =>
            t === "360p" || t === "720p" || t === "1080p" || t === "2k"
          )
        : [];
      const options =
        optionsFromApi.length > 0
          ? optionsFromApi
          : allowedCaptureTiers(maxLong);
      const next: RecordingGate = {
        can_record: !!rec.can_record,
        can_record_reason: rec.can_record_reason,
        plan_id: String(rec.plan_id || "free"),
        recording_max_height: maxLong,
        recording_quality_label: rec.recording_quality_label ?? null,
        recording_bitrate: Number(rec.recording_bitrate || 0),
        recording_fps: Number(rec.recording_fps || 0),
        recording_quality_options: options,
      };
      gateRef.current = next;
      setGate(next);
      setGateLoadError(null);
      // Restore last pick for this plan, else highest allowed tier.
      const planKey = next.plan_id || "free";
      let preferred: RecordingQualityTiers | null = null;
      try {
        const stored = await AsyncStorage.getItem(
          CAPTURE_QUALITY_PREF_KEY + planKey
        );
        if (
          stored === "360p" ||
          stored === "720p" ||
          stored === "1080p" ||
          stored === "2k"
        ) {
          preferred = stored;
        }
      } catch {
        /* ignore */
      }
      const pick =
        preferred && options.includes(preferred)
          ? preferred
          : options.length > 0
            ? options[options.length - 1]!
            : null;
      setCaptureQualityState(pick);
      return next;
    } catch (err) {
      // Soft-fail mid-lesson polls — only surface the banner on initial load.
      if (gateRef.current == null) {
        setGateLoadError("Could not load recording options. Tap retry.");
      } else if (__DEV__) {
        console.warn("[recording] gate refresh failed (kept last good gate)", err);
      }
      return null;
    }
  }, [sessionId]);

  const clearGateLoadError = useCallback(() => {
    setGateLoadError(null);
  }, []);

  useEffect(() => {
    if (!bothInLesson) return;
    let foreground = AppState.currentState === "active";
    const onAppState = (next: string) => {
      foreground = next === "active";
      if (foreground) void refreshGate();
    };
    const appStateSub = AppState.addEventListener("change", onAppState);
    void refreshGate();
    const t = setInterval(() => {
      if (foreground) void refreshGate();
    }, 8000);
    return () => {
      appStateSub.remove();
      clearInterval(t);
    };
  }, [bothInLesson, refreshGate]);

  const canRecord = !!gate?.can_record;
  const captureQualityOptions = gate?.recording_quality_options ?? [];
  const recordBlockedMessage =
    gate?.can_record_reason === "quota"
      ? "Free up locker space (need ~200 MB free) to record this lesson."
      : "Needs a Locker & recording plan (Plus, Pro, or Max) — saved only in your locker.";
  const qualityLabel =
    (captureQuality
      ? recordingQualityLabelFromLongEdge(longEdgeForTier(captureQuality))
      : null) ||
    gate?.recording_quality_label ||
    recordingQualityLabelFromLongEdge(gate?.recording_max_height) ||
    recordingQualityLabel(gate?.plan_id);

  const setCaptureQuality = useCallback(
    (tier: RecordingQualityTiers) => {
      if (startedRef.current || localRecordingLive) return;
      const opts = gateRef.current?.recording_quality_options ?? [];
      if (opts.length > 0 && !opts.includes(tier)) return;
      setCaptureQualityState(tier);
      const planKey = gateRef.current?.plan_id || "free";
      void AsyncStorage.setItem(CAPTURE_QUALITY_PREF_KEY + planKey, tier).catch(
        () => undefined
      );
    },
    [localRecordingLive]
  );

  const readElapsedSeconds = useCallback(() => {
    const running =
      segmentStartedAtRef.current != null
        ? Date.now() - segmentStartedAtRef.current
        : 0;
    return Math.floor((accumulatedMsRef.current + running) / 1000);
  }, []);

  useEffect(() => {
    if (recordingUiState !== "recording" && recordingUiState !== "paused") {
      return;
    }
    const id = setInterval(() => {
      setElapsedSeconds(readElapsedSeconds());
    }, 500);
    return () => clearInterval(id);
  }, [readElapsedSeconds, recordingUiState]);

  const startStageSamplerIfNeeded = useCallback(
    (fps?: number, opts?: { safetyNet?: boolean }) => {
      if (
        !LESSON_STAGE_FRAME_SAMPLER_ENABLED ||
        !captureStageFrameRef.current ||
        frameSamplerRef.current
      ) {
        return;
      }
      const planFps =
        gate?.recording_fps && gate.recording_fps > 0
          ? gate.recording_fps
          : fps;
      const cappedFps = Math.min(
        LESSON_STAGE_FRAME_FPS_CAP,
        Math.max(2, Math.round(planFps || 10))
      );
      // Native screen record is the real take; its sampler is only a slideshow safety net, so
      // keep it to ~1 fps instead of competing with WebRTC and the UI at up to 10 fps.
      const intervalMs = opts?.safetyNet
        ? SAFETY_NET_FRAME_INTERVAL_MS
        : Math.round(1000 / cappedFps);
      // eslint-disable-next-line no-console
      console.warn("[recording] sampler start", { fps: cappedFps, intervalMs, safetyNet: !!opts?.safetyNet });
      // ponytail: no mid-lesson segment flush — segments were never concatenated,
      // so a take saved only its last ~4s. Frames stay on disk (native compose
      // decodes one at a time); ceiling is LESSON_STAGE_FRAME_MAX JPEGs of tmp
      // disk. Only reached where native record is unavailable (Android 9 and older).
      frameSamplerRef.current = startLessonStageFrameSampler(
        captureRecordingFrame,
        intervalMs
      );
    },
    [captureRecordingFrame, gate?.recording_fps]
  );

  const stopStageSampler = useCallback(async () => {
    const sampler = frameSamplerRef.current;
    frameSamplerRef.current = null;
    if (!sampler) return [];
    return sampler.stop();
  }, []);

  const emitRecording = useCallback(
    (enabled: boolean, live: boolean) => {
      if (!socket) return;
      socket.emit(INSTANT_LESSON_SOCKET_EVENTS.SESSION_RECORDING, {
        userInfo: { from_user: myId, to_user: peerId },
        sessionId,
        enabled,
        live,
      });
    },
    [myId, peerId, sessionId, socket]
  );

  const uploadRecordingAsset = useCallback(
    async (
      localUri: string,
      format: SessionRecordingFormat,
      durationSeconds?: number,
      opts?: { silent?: boolean; takeId?: string | null }
    ) => {
      if (!sessionId || !traineeId) return;
      const silent = !!opts?.silent;
      if (!(await hasPlayableVideoFile(localUri, format))) {
        logRecordingEvent({
          code: "no_video_track",
          phase: "finalize",
          level: "error",
          message: "Recording file had no playable video",
          detail: { format },
        });
        setUploadError("The recording has no playable video. Please record again.");
        if (!silent) {
          Alert.alert(
            "Recording",
            "The recording did not contain video frames. Keep the lesson visible and try again."
          );
        }
        await FileSystem.deleteAsync(localUri, { idempotent: true }).catch(
          () => undefined
        );
        return;
      }
      // Judge this take by its own duration. The shared start ref can already
      // belong to the next take (auto-restart while this one was finalizing),
      // which made a full-length session read as "too short".
      const started = captureStartedAtRef.current;
      const takeMs =
        typeof durationSeconds === "number"
          ? durationSeconds * 1000
          : started
            ? Date.now() - started
            : null;
      if (takeMs !== null && takeMs < 3000) {
        if (!silent) Alert.alert("Recording", "Recording was too short to save.");
        return;
      }

      // Multi-take: each finalize uploads a new take (backend appends; no replace).
      const meta = captureMetaRef.current;
      const take: PendingRecordingTake = {
        localUri,
        sessions: sessionId,
        trainee: traineeId,
        format,
        takeId: opts?.takeId ?? undefined,
        meta: {
          width: meta?.width,
          height: meta?.height,
          bitrate: meta?.bitrate,
          fps: meta?.fps,
          duration_seconds:
            typeof durationSeconds === "number" && durationSeconds > 0
              ? Math.round(durationSeconds)
              : undefined,
          device_class: meta?.device_class,
          capture_mode: captureModeRef.current,
        },
        createdAt: Date.now(),
      };
      captureStartedAtRef.current = null;
      captureMetaRef.current = null;
      setUploadError(null);
      uploadingRef.current = true;
      try {
        // Upload runs app-wide (survives leaving the meeting); progress,
        // success and retry are shown by RecordingUploadPill.
        if (!(await enqueueRecordingUpload(take))) return;
        hadUploadedTakeRef.current = true;
        setHadRecordingThisSession(true);
        void refreshGate();
      } catch {
        /* failed take stays queued; the pill offers Retry */
      } finally {
        uploadingRef.current = false;
      }
    },
    [refreshGate, sessionId, traineeId]
  );

  const retryUpload = useCallback(async () => {
    const failed = selectSessionUploads(
      useRecordingUploadStore.getState().uploads,
      sessionId
    ).filter((u) => u.status === "failed");
    await Promise.all(
      failed.map((u) => retryRecordingUpload(u.localUri).catch(() => false))
    );
  }, [sessionId]);

  const flushPendingUpload = useCallback(async () => {
    const pending = uploadInFlightRef.current;
    if (pending) await pending;
  }, []);

  const finalizeAndUpload = useCallback(async (opts?: { silent?: boolean }) => {
    if (finalizeInFlightRef.current) {
      await uploadInFlightRef.current;
      return;
    }
    // LiveKit: server egress owns the take — clear the local mirror only.
    if (serverEgressRef.current) {
      startedRef.current = false;
      setLocalRecordingLive(false);
      setRecordingUiState("idle");
      accumulatedMsRef.current = 0;
      segmentStartedAtRef.current = null;
      setElapsedSeconds(0);
      emitRecording(false, false);
      return;
    }
    finalizeInFlightRef.current = true;
    setRecordingUiState("finalizing");
    const silent = !!opts?.silent;
    const reserveTakeId = () =>
      sessionId && traineeId
        ? reserveRecordingTake({ sessions: sessionId, trainee: traineeId }).catch(
            () => null
          )
        : Promise.resolve(null);
    try {
      // Keep intentionalCaptureRef until native/view-shot stop finishes so
      // UIScreen.isCaptured teardown does not trip the OS capture lock.
      const sampler = frameSamplerRef.current;
      const frames = await stopStageSampler();
      const frameDurationMs = sampler?.frameDurationMs;
      const frameTimestampsMs =
        sampler && sampler.frameTimestampsMs.length === frames.length
          ? sampler.frameTimestampsMs
          : undefined;
      // eslint-disable-next-line no-console
      console.warn("[recording] finalize", {
        frames: frames.length,
        frameDurationMs,
        silent,
      });
      if (insecureHoldActiveRef.current) {
        releaseLessonCaptureInsecureHold();
        insecureHoldActiveRef.current = false;
      }

      if (nativeRecordActiveRef.current) {
        const durationSeconds = readElapsedSeconds();
        const safetyNetAudioHandle = captureRef.current;
        captureRef.current = null;
        let nativeUri: string | null = null;
        let nativeStopError: unknown = null;
        try {
          nativeUri = await stopNativeLessonRecord();
        } catch (error) {
          nativeStopError = error;
        } finally {
          nativeRecordActiveRef.current = false;
          startedRef.current = false;
          clearIntentionalCapture();
          setLocalRecordingLive(false);
          accumulatedMsRef.current = 0;
          segmentStartedAtRef.current = null;
          setElapsedSeconds(0);
          emitRecording(false, false);
        }
        if (nativeStopError) {
          void safetyNetAudioHandle
            ?.stop()
            .then((uri) => {
              if (uri) {
                void FileSystem.deleteAsync(uri, { idempotent: true }).catch(
                  () => undefined
                );
              }
            })
            .catch(() => undefined);
          const message =
            nativeStopError instanceof Error
              ? nativeStopError.message
              : "The native recorder did not produce a video file.";
          setUploadError(message);
          if (!silent) Alert.alert("Recording", message);
          return;
        }
        if (!nativeUri) {
          const stopFail = takeLastNativeRecordFailure();
          if (stopFail?.message?.includes("No audio")) {
            recordRecordingFailure({
              stage: "no_audio_upload",
              code: stopFail.code,
              message: stopFail.message,
              data: { platform: Platform.OS },
            });
            setUploadError(
              "Recording had no audio and was not saved. Unmute your mic and try Record again."
            );
            if (!silent) {
              Alert.alert(
                "Recording",
                "This take had no audio, so it was not saved. Check your mic and try Record again."
              );
            }
            return;
          }
          if (frames.length >= 2) {
            const meta =
              captureMetaRef.current ||
              (() => {
                const deviceClass = detectMobileDeviceClass();
                const screen = detectMobileScreenSize();
                const size = resolveCaptureSize({
                  planId: gate?.plan_id || "plus_5gb",
                  deviceClass,
                  orientation: detectMobileOrientation(),
                  sourceW: screen.width,
                  sourceH: screen.height,
                });
                return { ...size, device_class: deviceClass };
              })();
            const fallbackAudioUri = safetyNetAudioHandle
              ? await safetyNetAudioHandle.stop().catch(() => null)
              : null;
            const sizedFrames = await scaleFrameUrisToCaptureSize(frames, meta);
            const fallbackAsset = await muxLessonRecordingUpload({
              frameUris: sizedFrames,
              audioUri: fallbackAudioUri,
              frameDurationMs,
              frameTimestampsMs,
              bitrate: meta.bitrate > 0 ? meta.bitrate : undefined,
            });
            void Promise.all(
              [...new Set([...frames, ...sizedFrames])].map((uri) =>
                FileSystem.deleteAsync(uri.startsWith("/") ? `file://${uri}` : uri, {
                  idempotent: true,
                }).catch(() => undefined)
              )
            );
            if (fallbackAsset) {
              if (
                !fallbackAudioUri ||
                !(await lessonRecordingFileHasAudio(fallbackAsset.uri))
              ) {
                recordRecordingFailure({
                  stage: "no_audio_upload",
                  message: "View-shot fallback had no audio track",
                  data: { platform: Platform.OS, frames: frames.length },
                });
                setUploadError(
                  "This take has no audio. It was still saved — unmute next time."
                );
                if (!silent) {
                  Alert.alert(
                    "Recording",
                    "This take has no audio but was saved to your locker."
                  );
                }
              }
              const uploadPromise = uploadRecordingAsset(
                fallbackAsset.uri,
                fallbackAsset.format,
                durationSeconds,
                { silent, takeId: await reserveTakeId() }
              ).then(() => undefined);
              uploadInFlightRef.current = uploadPromise;
              void uploadPromise.finally(() => {
                if (uploadInFlightRef.current === uploadPromise) {
                  uploadInFlightRef.current = null;
                }
              });
              return;
            }
          }
          void safetyNetAudioHandle
            ?.stop()
            .then((uri) => {
              if (uri) {
                void FileSystem.deleteAsync(uri, { idempotent: true }).catch(
                  () => undefined
                );
              }
            })
            .catch(() => undefined);
          const stopFailure = takeLastNativeRecordFailure();
          // eslint-disable-next-line no-console
          console.warn("[recording] nothing to save", { stopFailure, frames: frames.length });
          recordRecordingFailure({
            stage: stopFailure ? "native_stop" : "fallback_no_frames",
            code: stopFailure?.code,
            message: stopFailure?.message ?? "No native file and fewer than 2 fallback frames",
            data: { frames: frames.length, duration_s: durationSeconds, platform: Platform.OS },
          });
          setUploadError("Could not save the screen recording file.");
          if (!silent) {
            Alert.alert(
              "Recording",
              "Could not save the screen recording. Try Record again."
            );
          }
          return;
        }
        void safetyNetAudioHandle
          ?.stop()
          .then((uri) => {
            if (uri) {
              void FileSystem.deleteAsync(uri, { idempotent: true }).catch(
                () => undefined
              );
            }
          })
          .catch(() => undefined);
        void Promise.all(
          frames.map((uri) =>
            FileSystem.deleteAsync(uri.startsWith("/") ? `file://${uri}` : uri, {
              idempotent: true,
            }).catch(() => undefined)
          )
        );
        const meta =
          captureMetaRef.current ||
          (() => {
            const deviceClass = detectMobileDeviceClass();
            const screen = detectMobileScreenSize();
            const size = resolveCaptureSize({
              planId: gate?.plan_id || "plus_5gb",
              deviceClass,
              orientation: detectMobileOrientation(),
              sourceW: screen.width,
              sourceH: screen.height,
            });
            return { ...size, device_class: deviceClass };
          })();
        captureMetaRef.current = meta;
        const hasAudio = await lessonRecordingFileHasAudio(nativeUri);
        if (!hasAudio) {
          recordRecordingFailure({
            stage: "no_audio_upload",
            message: "Native recorder produced a video-only file; uploading anyway",
            data: { platform: Platform.OS },
          });
          if (!silent) {
            Alert.alert(
              "Recording",
              "This take has no microphone audio. The video was still saved."
            );
          }
        }
        const uploadPromise = uploadRecordingAsset(
          nativeUri,
          "mp4",
          durationSeconds,
          { silent, takeId: await reserveTakeId() }
        ).then(() => undefined);
        uploadInFlightRef.current = uploadPromise;
        void uploadPromise.finally(() => {
          if (uploadInFlightRef.current === uploadPromise) {
            uploadInFlightRef.current = null;
          }
        });
        return;
      }

      const audioHandle = captureRef.current;
      captureRef.current = null;
      const durationSeconds = readElapsedSeconds();
      startedRef.current = false;
      setLocalRecordingLive(false);
      accumulatedMsRef.current = 0;
      segmentStartedAtRef.current = null;
      setElapsedSeconds(0);
      emitRecording(false, false);

      let audioUri: string | null = null;
      if (audioHandle) {
        audioUri = await audioHandle.stop();
      }
      clearIntentionalCapture();

      if (!audioUri && frames.length < 2) {
        logRecordingEvent({
          code: "nothing_to_save",
          phase: "finalize",
          level: "error",
          message: "No frames or audio were captured",
          detail: { frames: frames.length },
        });
        setUploadError("Nothing to save — no frames or audio captured.");
        return;
      }

      const meta =
        captureMetaRef.current ||
        (() => {
          const deviceClass = detectMobileDeviceClass();
          const screen = detectMobileScreenSize();
          const size = resolveCaptureSize({
            planId: gate?.plan_id || "plus_5gb",
            deviceClass,
            orientation: detectMobileOrientation(),
            sourceW: screen.width,
            sourceH: screen.height,
            maxLongEdge:
              gate?.recording_max_height && gate.recording_max_height > 0
                ? gate.recording_max_height
                : undefined,
          });
          return { ...size, device_class: deviceClass };
        })();
      captureMetaRef.current = meta;

      // Safety net when view-shot fell back to screen width above plan target.
      const sizedFrames = await scaleFrameUrisToCaptureSize(frames, meta);
      const asset = await muxLessonRecordingUpload({
        frameUris: sizedFrames,
        audioUri,
        frameDurationMs,
        frameTimestampsMs,
        bitrate: meta.bitrate > 0 ? meta.bitrate : undefined,
      });
      void Promise.all(
        [...new Set([...frames, ...sizedFrames])].map((uri) =>
          FileSystem.deleteAsync(uri.startsWith("/") ? `file://${uri}` : uri, {
            idempotent: true,
          }).catch(() => undefined)
        )
      );
      if (!asset) {
        throw new Error("Could not prepare the recording file.");
      }
      if (
        !audioUri ||
        !(await lessonRecordingFileHasAudio(asset.uri))
      ) {
        recordRecordingFailure({
          stage: "no_audio_upload",
          message: "View-shot mux had no audio track",
          data: { platform: Platform.OS, frames: frames.length },
        });
        setUploadError(
          "This take has no audio. It was still saved — unmute next time."
        );
        if (!silent) {
          Alert.alert(
            "Recording",
            "This take has no audio but was saved to your locker."
          );
        }
      }
      // eslint-disable-next-line no-console
      console.warn("[recording] upload start", { format: asset.format });
      const uploadPromise = uploadRecordingAsset(
        asset.uri,
        asset.format,
        durationSeconds,
        { silent, takeId: await reserveTakeId() }
      ).then(() => undefined);
      uploadInFlightRef.current = uploadPromise;
      void uploadPromise.finally(() => {
        if (uploadInFlightRef.current === uploadPromise) {
          uploadInFlightRef.current = null;
        }
      });
    } catch (e: unknown) {
      clearIntentionalCapture();
      const msg =
        e instanceof Error ? e.message : "Could not finalize recording.";
      logRecordingEvent({
        code: "finalize_failed",
        phase: "upload",
        level: "error",
        message: `Finalize/upload failed: ${msg.slice(0, 160)}`,
        detail: { error_name: e instanceof Error ? e.name : undefined },
      });
      setUploadError(msg);
      if (!silent) Alert.alert("Recording", msg);
    } finally {
      finalizeInFlightRef.current = false;
      setRecordingUiState("idle");
    }
  }, [
    clearIntentionalCapture,
    emitRecording,
    gate?.plan_id,
    gate?.recording_max_height,
    readElapsedSeconds,
    sessionId,
    stopStageSampler,
    traineeId,
    uploadRecordingAsset,
  ]);

  useEffect(() => {
    if (!socket) return;

    const onRecording = (payload: {
      sessionId?: string;
      enabled?: boolean;
      live?: boolean;
      rejected?: boolean;
      reason?: string;
      userInfo?: { from_user?: string };
    }) => {
      if (!payload?.sessionId || String(payload.sessionId) !== String(sessionId)) {
        return;
      }
      if (payload.rejected) {
        setLocalRecordingLive(false);
        setRecordingUiState("idle");
        startedRef.current = false;
        nativeRecordActiveRef.current = false;
        clearIntentionalCapture(0);
        Alert.alert(
          "Recording",
          payload.reason === "plan"
            ? "Recording needs Locker & recording (Plus+)."
            : "Recording is not available for this lesson."
        );
        return;
      }
      const from = String(payload.userInfo?.from_user || "");
      if (from && from === String(myId)) return;
      const nowLive = !!payload.live;
      setPeerRecordingLive(nowLive);
      if (nowLive) {
        ensureMicOn?.();
        // Show a neutral peer-recording notice to either role (not shown while also recording)
        if (!startedRef.current) {
          setTraineeNoticeOpen(true);
        }
      } else {
        setTraineeNoticeOpen(false);
      }
    };

    const onScreenCapture = (payload: { sessionId?: string }) => {
      if (payload?.sessionId && String(payload.sessionId) !== String(sessionId)) {
        return;
      }
      if (shouldIgnoreOsCapture()) return;
      // Partner's device is being captured — notice only (they black out locally).
      setPeerCaptureNotice(true);
      setScreenCaptureWarning(true);
    };

    socket.on(INSTANT_LESSON_SOCKET_EVENTS.SESSION_RECORDING, onRecording);
    socket.on(INSTANT_LESSON_SOCKET_EVENTS.SCREEN_CAPTURE_DETECTED, onScreenCapture);
    const onDisconnect = () => {
      setPeerRecordingLive(false);
      setTraineeNoticeOpen(false);
    };
    socket.on("disconnect", onDisconnect);
    return () => {
      socket.off(INSTANT_LESSON_SOCKET_EVENTS.SESSION_RECORDING, onRecording);
      socket.off(INSTANT_LESSON_SOCKET_EVENTS.SCREEN_CAPTURE_DETECTED, onScreenCapture);
      socket.off("disconnect", onDisconnect);
    };
  }, [clearIntentionalCapture, ensureMicOn, myId, sessionId, shouldIgnoreOsCapture, socket]);

  // Recording consent covers both voices. If either participant mutes after
  // recording starts, restore the mic instead of producing a silent interval.
  useEffect(() => {
    if (!localRecordingLive && !peerRecordingLive) return;
    ensureMicOn?.();
    const timer = setInterval(() => ensureMicOn?.(), 2000);
    return () => clearInterval(timer);
  }, [ensureMicOn, localRecordingLive, peerRecordingLive]);

  useEffect(() => {
    if (lessonTimerStatus === "ended" && startedRef.current) {
      // Automatic: failures go to Sentry and the upload pill, never a blocking alert.
      void finalizeAndUpload({ silent: true });
    }
  }, [finalizeAndUpload, lessonTimerStatus]);

  /** Finalize when the app backgrounds mid-recording (web: pagehide keepalive).
   * iOS Control Center / OS screen-record UI uses `inactive` — do not finalize there
   * or Record silently stops mid-lesson.
   * LiveKit server egress keeps recording while the app is backgrounded. */
  useEffect(() => {
    if (!localRecordingLive) return;
    if (serverEgress) return;
    const sub = AppState.addEventListener("change", (next) => {
      if (next !== "background") return;
      // Android MediaProjection keeps recording in its foreground service
      // (and PiP reports "background"); iOS ReplayKit stops when backgrounded.
      if (Platform.OS === "android" && captureModeRef.current === "native_screen") {
        return;
      }
      // iOS: the take ends here; start a fresh one when the lesson is
      // foregrounded again so the rest of the lesson is not lost.
      restartOnForegroundRef.current = true;
      // Automatic (backgrounding, PiP): an alert here lands in the middle of the lesson.
      void finalizeAndUpload({ silent: true });
    });
    return () => sub.remove();
  }, [finalizeAndUpload, localRecordingLive, serverEgress]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next !== "active" || !restartOnForegroundRef.current) return;
      restartOnForegroundRef.current = false;
      if (recordingDeclinedRef.current || !joinConsentAcceptedRef.current) return;
      autoStartArmedRef.current = false;
      setAutoRetryTick((t) => t + 1);
    });
    return () => sub.remove();
  }, []);

  // Leaving the meeting screen mid-take (hardware Back, navigation reset, call
  // dropped) must still stop the recorder and upload what was captured;
  // otherwise Android's capture service keeps running with no owner.
  const finalizeAndUploadRef = useRef(finalizeAndUpload);
  finalizeAndUploadRef.current = finalizeAndUpload;
  useEffect(
    () => () => {
      // Unmount (reconnect, navigation): nobody is looking at this screen any more.
      if (startedRef.current) void finalizeAndUploadRef.current({ silent: true });
    },
    []
  );

  useEffect(() => {
    if (joinPromptShownRef.current) return;
    const answered = sessionId ? joinAnswerByLesson.get(sessionId) : undefined;
    if (answered) {
      joinPromptShownRef.current = true;
      if (answered === "accepted") {
        joinConsentAcceptedRef.current = true;
      } else {
        recordingDeclinedRef.current = true;
        autoStartArmedRef.current = true;
      }
      return;
    }
    if (!canRecord || !bothInLesson) return;
    // LiveKit still needs join consent (egress starts after both accept).
    // P2P needs the legacy capture flag + native path.
    if (!serverEgress && !INSTANT_RECORDING_CAPTURE_ENABLED) return;
    joinPromptShownRef.current = true;
    setJoinOptInOpen(true);
  }, [bothInLesson, canRecord, serverEgress, sessionId]);

  const clearAutoRetryTimer = useCallback(() => {
    if (autoRetryTimerRef.current) {
      clearTimeout(autoRetryTimerRef.current);
      autoRetryTimerRef.current = null;
    }
  }, []);

  const scheduleAutoRetry = useCallback(() => {
    if (recordingDeclinedRef.current) return;
    if (autoRetryCountRef.current >= AUTO_RETRY_MAX) return;
    if (autoRetryTimerRef.current) return;
    autoRetryCountRef.current += 1;
    autoRetryTimerRef.current = setTimeout(() => {
      autoRetryTimerRef.current = null;
      setAutoRetryTick((t) => t + 1);
    }, AUTO_RETRY_MS);
  }, []);

  const beginRecordingInner = useCallback(
    async (opts?: { manual?: boolean }): Promise<boolean> => {
      const manual = !!opts?.manual;
      setRecordingUiState("starting");
      try {
      let gateSnap = gate;
      if (!gateSnap?.can_record) {
        gateSnap = await refreshGate();
        if (!gateSnap?.can_record) {
          setUpgradePromptOpen(true);
          return false;
        }
      }
      if (serverEgressRef.current) {
        // Server egress is the locker take — never start ReplayKit / view-shot.
        startedRef.current = true;
        segmentStartedAtRef.current = Date.now();
        accumulatedMsRef.current = 0;
        setElapsedSeconds(0);
        setLocalRecordingLive(true);
        setRecordingUiState("recording");
        setHadRecordingThisSession(true);
        return true;
      }
      // Final kill switch after every environment completes LiveKit cutover.
      if (!INSTANT_RECORDING_CAPTURE_ENABLED) return false;
      if (lessonTimerStatus !== "running" || !bothInLesson) {
        pendingRecordOnStartRef.current = true;
        if (manual) {
          Alert.alert("Recording", "Recording starts when the lesson is running.");
        }
        return false;
      }
      ensureMicOn?.();
      const deviceClass = detectMobileDeviceClass();
      const screen = detectMobileScreenSize();
      const chosenLong =
        captureQualityRef.current
          ? longEdgeForTier(captureQualityRef.current)
          : gateSnap.recording_max_height && gateSnap.recording_max_height > 0
            ? gateSnap.recording_max_height
            : undefined;
      const size = resolveCaptureSize({
        planId: gateSnap.plan_id || "plus_5gb",
        deviceClass,
        orientation: detectMobileOrientation(),
        sourceW: screen.width,
        sourceH: screen.height,
        maxLongEdge:
          chosenLong && chosenLong > 0
            ? Math.min(
                chosenLong,
                gateSnap.recording_max_height && gateSnap.recording_max_height > 0
                  ? gateSnap.recording_max_height
                  : chosenLong
              )
            : gateSnap.recording_max_height && gateSnap.recording_max_height > 0
              ? gateSnap.recording_max_height
              : undefined,
      });
      if (gateSnap.recording_fps && gateSnap.recording_fps > 0) {
        size.fps = gateSnap.recording_fps;
      }
      if (gateSnap.recording_bitrate && gateSnap.recording_bitrate > 0) {
        size.bitrate = gateSnap.recording_bitrate;
      }
      if (size.width <= 0) {
        if (manual) Alert.alert("Recording", recordBlockedMessage);
        return false;
      }
      if (!captureStageFrameRef.current) {
        if (manual) {
          Alert.alert(
            "Recording",
            "Lesson screen capture is not ready yet. Try Record again in a moment."
          );
        }
        return false;
      }
      captureMetaRef.current = { ...size, device_class: deviceClass };
      startedRef.current = true;
      intentionalCaptureRef.current = true;
      if (!insecureHoldActiveRef.current) {
        acquireLessonCaptureInsecureHold();
        insecureHoldActiveRef.current = true;
      }

      // Prefer OS-backed screen record for all Plus+ when the native module is ready.
      const nativeAvailable = isNativeLessonRecordAvailable();
      if (nativeRecordAllowedRef.current && !nativeAvailable) {
        // Falling back to view-shot sampling, which cannot capture WebRTC video.
        // eslint-disable-next-line no-console
        console.warn("[recording] native recorder unavailable — using view-shot fallback", {
          platform: Platform.OS,
        });
        recordRecordingFailure({
          stage: "native_unavailable",
          message: "Native lesson recorder reported unavailable",
          data: { platform: Platform.OS, os_version: String(Platform.Version) },
        });
      }
      if (nativeRecordAllowedRef.current && nativeAvailable) {
        const nativeStart = await startNativeLessonRecord({
          width: size.width,
          height: size.height > 0 ? size.height : size.width,
          bitrate: size.bitrate > 0 ? size.bitrate : 2_000_000,
          fps: size.fps > 0 ? size.fps : 24,
        });
        if (nativeStart === "failed") {
          const failure = takeLastNativeRecordFailure();
          // eslint-disable-next-line no-console
          console.warn("[recording] native start failed — not using view-shot as a real take", failure);
          recordRecordingFailure({
            stage: "native_start",
            code: failure?.code,
            message: failure?.message,
            data: { platform: Platform.OS, os_version: String(Platform.Version) },
          });
          // View-shot cannot capture WebRTC reliably — fail closed with clear UX.
          startedRef.current = false;
          clearIntentionalCapture(0);
          if (insecureHoldActiveRef.current) {
            releaseLessonCaptureInsecureHold();
            insecureHoldActiveRef.current = false;
          }
          captureMetaRef.current = null;
          if (manual) {
            Alert.alert(
              "Recording",
              "Screen recording could not start. Check system permissions and try Record again."
            );
          }
          return false;
        }
        if (nativeStart === "declined") {
          logRecordingEvent({
            code: "permission_declined",
            phase: "capture",
            level: "warn",
            message: "User declined the OS screen-recording prompt",
            detail: { platform: Platform.OS },
          });
          // User said no to the OS prompt — no silent fallback, no auto-retry.
          recordingDeclinedRef.current = true;
          startedRef.current = false;
          clearIntentionalCapture(0);
          if (insecureHoldActiveRef.current) {
            releaseLessonCaptureInsecureHold();
            insecureHoldActiveRef.current = false;
          }
          captureMetaRef.current = null;
          return false;
        }
        if (nativeStart === "ok") {
          logRecordingEvent({
            code: "capture_started",
            phase: "capture",
            level: "info",
            message: "Native screen recording started",
            detail: { capture_mode: "native_screen", platform: Platform.OS, width: size.width, height: size.height, fps: size.fps },
          });
          nativeRecordActiveRef.current = true;
          captureModeRef.current = "native_screen";
          setCaptureMode("native_screen");
          // No view-shot/mic safety net while native screen-record is live:
          // JPEG + extra AudioRecord + ReplayKit/MediaProjection + two clip
          // players is the Hermes OOM / SIGABRT pattern (MOBILE-APPLICATION-13).
          const now = Date.now();
          captureStartedAtRef.current = now;
          accumulatedMsRef.current = 0;
          segmentStartedAtRef.current = now;
          setElapsedSeconds(0);
          setLocalRecordingLive(true);
          setHadRecordingThisSession(true);
          setRecordingUiState("recording");
          emitRecording(true, true);
          autoRetryCountRef.current = 0;
          clearAutoRetryTimer();
          return true;
        }
      }

      nativeRecordActiveRef.current = false;
      captureModeRef.current = "view_shot";
      setCaptureMode("view_shot");

      // Bounded probe — readiness only; frame is discarded. Runs before the mic
      // starts so audio does not lead the first video frame by the probe time.
      let firstFrame: string | null = null;
      for (let i = 0; i < FRAME_PROBE_ATTEMPTS; i++) {
        try {
          firstFrame = await captureRecordingFrame();
        } catch {
          firstFrame = null;
        }
        if (firstFrame) break;
        if (i < FRAME_PROBE_ATTEMPTS - 1) {
          await new Promise<void>((r) => setTimeout(r, FRAME_PROBE_GAP_MS));
        }
      }
      if (firstFrame) {
        const probe = firstFrame.startsWith("file://")
          ? firstFrame
          : firstFrame.startsWith("/")
            ? `file://${firstFrame}`
            : firstFrame;
        await FileSystem.deleteAsync(probe, { idempotent: true }).catch(
          () => undefined
        );
      } else if (manual) {
        // Manual Record needs a visible stage — don't soft-start into audio-only.
        startedRef.current = false;
        clearIntentionalCapture(0);
        if (insecureHoldActiveRef.current) {
          releaseLessonCaptureInsecureHold();
          insecureHoldActiveRef.current = false;
        }
        captureMetaRef.current = null;
        Alert.alert(
          "Recording",
          "Lesson screen capture is not ready yet. Keep the lesson on screen and try Record again."
        );
        return false;
      } else {
        console.warn(
          "[recording] stage probe missed — soft-start with sampler"
        );
      }

      const audioStart = await startInstantLessonAudioCapture();
      if (!audioStart.ok) {
        startedRef.current = false;
        clearIntentionalCapture(0);
        if (insecureHoldActiveRef.current) {
          releaseLessonCaptureInsecureHold();
          insecureHoldActiveRef.current = false;
        }
        captureMetaRef.current = null;
        if (manual) {
          if (audioStart.reason === "permission") {
            Alert.alert(
              "Recording",
              "Microphone permission is required to record this lesson. Enable it in Settings, then try Record again."
            );
          } else {
            Alert.alert(
              "Recording",
              "Couldn't start mic capture. The call is still on — try Record again."
            );
          }
        } else {
          console.warn("[recording] auto-start audio failed", audioStart.reason);
        }
        return false;
      }
      captureRef.current = audioStart.handle;

      const now = Date.now();
      captureStartedAtRef.current = now;
      accumulatedMsRef.current = 0;
      segmentStartedAtRef.current = now;
      setElapsedSeconds(0);
      startStageSamplerIfNeeded(size.fps);
      setLocalRecordingLive(true);
      setHadRecordingThisSession(true);
      setRecordingUiState("recording");
      emitRecording(true, true);
      autoRetryCountRef.current = 0;
      clearAutoRetryTimer();
      return true;
      } catch (error) {
        startedRef.current = false;
        clearIntentionalCapture(0);
        if (insecureHoldActiveRef.current) {
          releaseLessonCaptureInsecureHold();
          insecureHoldActiveRef.current = false;
        }
        captureMetaRef.current = null;
        if (manual) {
          Alert.alert(
            "Recording",
            error instanceof Error
              ? error.message
              : "Couldn't start recording. Try again."
          );
        }
        return false;
      } finally {
        if (!startedRef.current) setRecordingUiState("idle");
      }
    },
    [
      bothInLesson,
      clearAutoRetryTimer,
      clearIntentionalCapture,
      emitRecording,
      ensureMicOn,
      gate,
      lessonTimerStatus,
      recordBlockedMessage,
      captureRecordingFrame,
      refreshGate,
      startStageSamplerIfNeeded,
    ]
  );

  const beginRecording = useCallback(
    async (opts?: { manual?: boolean }): Promise<boolean> => {
      if (startedRef.current) return true;
      if (beginningRef.current) return false;
      beginningRef.current = true;
      try {
        return await beginRecordingInner(opts);
      } finally {
        beginningRef.current = false;
      }
    },
    [beginRecordingInner]
  );

  const autoStartFromJoinOptIn = useCallback(
    async (opts?: { manual?: boolean }) => {
      joinConsentAcceptedRef.current = true;
      if (sessionId) joinAnswerByLesson.set(sessionId, "accepted");
      // Every start path (join modal, Record button, retry) uses up the auto-start.
      // Otherwise ending the take (Leave, Stop) re-runs the auto-start effect and
      // iOS shows its screen-recording prompt again.
      autoStartArmedRef.current = true;
      void postRecordingConsent({ sessions: sessionId, accept: true }).catch(
        () => {}
      );
      setJoinOptInOpen(false);
      setConsentOpen(false);
      const ok = await beginRecording({ manual: !!opts?.manual });
      if (!ok && !recordingDeclinedRef.current && !opts?.manual) {
        scheduleAutoRetry();
      }
      return ok;
    },
    [beginRecording, scheduleAutoRetry, sessionId]
  );

  // Arm → auto-start when lesson is running (join opt-in already accepted).
  useEffect(() => {
    if (!pendingRecordOnStartRef.current) return;
    if (lessonTimerStatus !== "running" || !bothInLesson) return;
    pendingRecordOnStartRef.current = false;
    void autoStartFromJoinOptIn();
  }, [autoStartFromJoinOptIn, bothInLesson, lessonTimerStatus]);

  // Timer started → auto-record for eligible users (no manual Record tap).
  useEffect(() => {
    if (lessonTimerStatus !== "running" || !bothInLesson) return;
    if (!canRecord || recordingDeclinedRef.current) return;
    // Unanswered join prompt ≠ consent; acceptJoinOptIn starts the take itself.
    if (!joinConsentAcceptedRef.current) return;
    if (startedRef.current || localRecordingLive) return;
    if (autoStartArmedRef.current) return;
    autoStartArmedRef.current = true;
    pendingRecordOnStartRef.current = false;
    void autoStartFromJoinOptIn();
  }, [
    autoStartFromJoinOptIn,
    bothInLesson,
    canRecord,
    lessonTimerStatus,
    localRecordingLive,
  ]);

  // Explicit backoff retry after silent auto-start failure (not gate-poll churn).
  useEffect(() => {
    if (autoRetryTick === 0) return;
    if (startedRef.current || localRecordingLive) return;
    if (lessonTimerStatus !== "running" || !bothInLesson) return;
    if (recordingDeclinedRef.current) return;
    void autoStartFromJoinOptIn();
  }, [
    autoRetryTick,
    autoStartFromJoinOptIn,
    bothInLesson,
    lessonTimerStatus,
    localRecordingLive,
  ]);

  useEffect(() => () => clearAutoRetryTimer(), [clearAutoRetryTimer]);

  const acceptConsent = useCallback(async () => {
    setConsentOpen(false);
    recordingDeclinedRef.current = false;
    autoRetryCountRef.current = 0;
    clearAutoRetryTimer();
    await autoStartFromJoinOptIn({ manual: true });
  }, [autoStartFromJoinOptIn, clearAutoRetryTimer]);

  const declineConsent = useCallback(() => {
    setConsentOpen(false);
    pendingRecordOnStartRef.current = false;
    recordingDeclinedRef.current = true;
    autoStartArmedRef.current = true;
    autoRetryCountRef.current = AUTO_RETRY_MAX;
    clearAutoRetryTimer();
  }, [clearAutoRetryTimer]);

  const acceptJoinOptIn = useCallback(() => {
    if (sessionId) joinAnswerByLesson.set(sessionId, "accepted");
    setJoinOptInOpen(false);
    joinConsentAcceptedRef.current = true;
    recordingDeclinedRef.current = false;
    autoRetryCountRef.current = 0;
    clearAutoRetryTimer();
    if (lessonTimerStatus === "running" && bothInLesson) {
      void autoStartFromJoinOptIn();
    } else {
      pendingRecordOnStartRef.current = true;
    }
  }, [
    autoStartFromJoinOptIn,
    bothInLesson,
    clearAutoRetryTimer,
    lessonTimerStatus,
    sessionId,
  ]);

  const declineJoinOptIn = useCallback(() => {
    if (sessionId) joinAnswerByLesson.set(sessionId, "declined");
    setJoinOptInOpen(false);
    joinConsentAcceptedRef.current = false;
    recordingDeclinedRef.current = true;
    autoStartArmedRef.current = true;
    pendingRecordOnStartRef.current = false;
    autoRetryCountRef.current = AUTO_RETRY_MAX;
    clearAutoRetryTimer();
  }, [clearAutoRetryTimer, sessionId]);

  /**
   * Tapping Leave ends the take at once (the leave dialog opens in parallel). If the user
   * then taps Stay, pick the recording back up instead of losing the rest of the lesson.
   * Waits for the first take to finish saving so the new one can start.
   */
  const restartAfterLeaveCancelled = useCallback(async () => {
    if (!hadRecordingRef.current) return;
    if (recordingDeclinedRef.current || !joinConsentAcceptedRef.current) return;
    const deadline = Date.now() + 20_000;
    while (finalizeInFlightRef.current && Date.now() < deadline) {
      await new Promise<void>((resolve) => setTimeout(resolve, 250));
    }
    if (startedRef.current || finalizeInFlightRef.current) return;
    await autoStartFromJoinOptIn();
  }, [autoStartFromJoinOptIn]);

  const pauseRecording = useCallback(async () => {
    if (recordingUiState !== "recording") return;
    if (nativeRecordActiveRef.current) {
      // ReplayKit has no clean pause; keep recording and ignore.
      return;
    }
    frameSamplerRef.current?.pause();
    await captureRef.current?.pause();
    if (segmentStartedAtRef.current != null) {
      accumulatedMsRef.current += Date.now() - segmentStartedAtRef.current;
      segmentStartedAtRef.current = null;
    }
    setElapsedSeconds(readElapsedSeconds());
    setRecordingUiState("paused");
  }, [readElapsedSeconds, recordingUiState]);

  const resumeRecording = useCallback(async () => {
    if (recordingUiState !== "paused") return;
    if (nativeRecordActiveRef.current) return;
    frameSamplerRef.current?.resume();
    await captureRef.current?.resume();
    segmentStartedAtRef.current = Date.now();
    setRecordingUiState("recording");
  }, [recordingUiState]);

  const requestPause = useCallback(() => {
    if (recordingUiState !== "recording") return;
    Alert.alert("Pause recording?", "You can resume anytime before stopping.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Pause",
        onPress: () => void pauseRecording(),
      },
    ]);
  }, [pauseRecording, recordingUiState]);

  const requestResume = useCallback(() => {
    if (recordingUiState !== "paused") return;
    Alert.alert("Resume recording?", "Recording continues from where you paused.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Resume",
        onPress: () => void resumeRecording(),
      },
    ]);
  }, [recordingUiState, resumeRecording]);

  const requestStop = useCallback(() => {
    if (recordingUiState === "idle" && !startedRef.current) return;
    Alert.alert(
      "Stop recording?",
      "This ends the take and saves it to Session recordings.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Stop & save",
          style: "destructive",
          onPress: () => void finalizeAndUpload(),
        },
      ]
    );
  }, [finalizeAndUpload, recordingUiState]);

  const openStartFlow = useCallback(() => {
    if (
      localRecordingLive ||
      startedRef.current ||
      recordingUiState !== "idle"
    ) {
      return;
    }
    if (!canRecord) {
      setUpgradePromptOpen(true);
      return;
    }
    // One owner-ack per session: join opt-in already accepted → start without second modal.
    if (joinConsentAcceptedRef.current) {
      void autoStartFromJoinOptIn({ manual: true });
      return;
    }
    setConsentOpen(true);
  }, [
    autoStartFromJoinOptIn,
    canRecord,
    localRecordingLive,
    recordingUiState,
  ]);

  const toggleRecording = useCallback(() => {
    if (localRecordingLive || startedRef.current) {
      requestStop();
      return;
    }
    openStartFlow();
  }, [localRecordingLive, openStartFlow, requestStop]);

  const stopRecording = useCallback(() => {
    requestStop();
  }, [requestStop]);

  const reportScreenCapture = useCallback(() => {
    if (shouldIgnoreOsCapture()) return;
    const now = Date.now();
    if (now - captureBurstRef.current < 5000) return;
    captureBurstRef.current = now;
    osCaptureActiveRef.current = true;
    setFreezeRemoteForCapture(true);
    setPeerCaptureNotice(false);
    setScreenCaptureWarning(true);
    socket?.emit(INSTANT_LESSON_SOCKET_EVENTS.SCREEN_CAPTURE_DETECTED, {
      userInfo: { from_user: myId, to_user: peerId },
      sessionId,
    });
  }, [myId, peerId, sessionId, shouldIgnoreOsCapture, socket]);

  /** Acknowledge the notice only — keep blackout while OS capture is still active. */
  const dismissScreenCaptureWarning = useCallback(() => {
    setScreenCaptureWarning(false);
    setPeerCaptureNotice(false);
  }, []);

  /** Clear lock when OS capture ends or the live call leaves. */
  const clearCaptureLock = useCallback(() => {
    osCaptureActiveRef.current = false;
    setScreenCaptureWarning(false);
    setPeerCaptureNotice(false);
    setFreezeRemoteForCapture(false);
  }, []);

  const captureLockActive = freezeRemoteForCapture;
  /** Suppress unauthorized Alert while Plus+ Record owns capture / upload. */
  const ignoreOsCaptureWarning =
    localRecordingLive ||
    uploading ||
    finalizeInFlightRef.current ||
    shouldIgnoreOsCapture();
  const canPauseRecording =
    !serverEgress && captureMode !== "native_screen";

  // LiveKit: show the live chip after consent; never the legacy Record toolbar.
  const showRecordingBar =
    (serverEgress || INSTANT_RECORDING_CAPTURE_ENABLED) &&
    (localRecordingLive ||
      peerRecordingLive ||
      recordingUiState === "starting" ||
      recordingUiState === "finalizing");

  // LiveKit records on the server after join consent; never expose the legacy
  // native Record button / quality picker for those lessons.
  const showRecordingOptIn =
    !serverEgress &&
    INSTANT_RECORDING_CAPTURE_ENABLED &&
    canRecord &&
    bothInLesson &&
    (lessonTimerStatus === "running" ||
      lessonTimerStatus === "paused" ||
      lessonTimerStatus === "waiting");

  const recordButtonDisabled =
    serverEgress ||
    !canRecord ||
    recordingUiState === "starting" ||
    recordingUiState === "finalizing";
  const recordButtonTitle = !canRecord
    ? recordBlockedMessage
    : recordingUiState === "recording"
        ? "Recording…"
        : recordingUiState === "paused"
          ? "Paused"
          : recordingUiState === "starting"
            ? "Starting…"
            : recordingUiState === "finalizing"
              ? "Preparing recording…"
              : "Record";

  const replayRecordingSocketState = useCallback(() => {
    if (!startedRef.current && !localRecordingLive) return;
    emitRecording(true, localRecordingLive);
  }, [emitRecording, localRecordingLive]);

  // LiveKit egress died or produced no file: stop showing "Recording" and say so.
  useEffect(() => {
    if (!socket || !sessionId) return;
    const onFailed = (p: { sessionId?: string }) => {
      if (String(p?.sessionId || "") !== String(sessionId)) return;
      setServerEgressFailed(true);
      setServerEgressLive(false);
      Alert.alert(
        "Recording failed",
        "Your lesson continues, but this session is not being saved."
      );
    };
    const onStarted = (p: { sessionId?: string }) => {
      if (String(p?.sessionId || "") !== String(sessionId)) return;
      setServerEgressFailed(false);
      setServerEgressLive(true);
    };
    socket.on(SESSION_RECORDING_SOCKET_EVENTS.FAILED, onFailed);
    socket.on(SESSION_RECORDING_SOCKET_EVENTS.STARTED, onStarted);
    return () => {
      socket.off(SESSION_RECORDING_SOCKET_EVENTS.FAILED, onFailed);
      socket.off(SESSION_RECORDING_SOCKET_EVENTS.STARTED, onStarted);
    };
  }, [socket, sessionId]);

  const clearUploadError = useCallback(() => {
    setUploadError(null);
  }, []);

  return {
    serverEgress,
    serverEgressFailed,
    serverEgressLive,
    showRecordingBar,
    showRecordingOptIn,
    showTrainerRecordingOptIn: showRecordingOptIn,
    localRecordingLive,
    recordingUiState,
    elapsedSeconds,
    trainerRecordingEnabled: localRecordingLive,
    trainerRecordingLive: localRecordingLive,
    captureQuality,
    captureQualityOptions,
    setCaptureQuality,
    qualityLabel,
    toggleRecording,
    toggleTrainerRecording: toggleRecording,
    openStartFlow,
    requestPause,
    requestResume,
    requestStop,
    stopRecording,
    stopTrainerRecording: stopRecording,
    pauseRecording,
    resumeRecording,
    peerRecordingLive,
    uploading,
    hadRecordingThisSession,
    finalizeAndUpload,
    restartAfterLeaveCancelled,
    flushPendingUpload,
    traineeNoticeOpen,
    dismissTraineeNotice: () => setTraineeNoticeOpen(false),
    uploadError,
    retryUpload,
    clearUploadError,
    replayRecordingSocketState,
    consentOpen,
    acceptConsent,
    declineConsent,
    joinOptInOpen,
    acceptJoinOptIn,
    declineJoinOptIn,
    canRecord,
    isTrainer,
    recordButtonDisabled,
    recordButtonTitle,
    screenCaptureWarning,
    peerCaptureNotice,
    freezeRemoteForCapture,
    captureLockActive,
    ignoreOsCaptureWarning,
    canPauseRecording,
    captureMode,
    reportScreenCapture,
    dismissScreenCaptureWarning,
    clearCaptureLock,
    gateLoadError,
    refreshGate,
    clearGateLoadError,
    upgradePromptOpen,
    dismissUpgradePrompt: () => setUpgradePromptOpen(false),
  };
}
