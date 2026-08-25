/**
 * Private per-user live-lesson recording (native capture + actor Plus+).
 * Finalize only on stop / timer ended — never on extension pause.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import type { Socket } from "socket.io-client";

import { INSTANT_LESSON_SOCKET_EVENTS } from "../../lib/sessions/sessionContract";
import {
  startInstantLessonAudioCapture,
  type InstantRecordingCaptureHandle,
} from "./instantLessonRecordingCapture";
import { muxLessonRecordingUpload } from "./lessonRecordingCompose";
import {
  LESSON_STAGE_FRAME_SAMPLER_ENABLED,
  startLessonStageFrameSampler,
  type LessonStageFrameSamplerHandle,
} from "./lessonStageFrameSampler";
import { fetchSessionJoinReadiness } from "./sessionLiveApi";
import {
  confirmSessionRecordingUpload,
  postRecordingConsent,
  requestSessionRecordingUpload,
  uploadSessionRecordingFile,
  type SessionRecordingFormat,
} from "./sessionRecordingApi";
import { resolveCaptureSize, type CaptureSize } from "./recordingQuality";
import {
  detectMobileDeviceClass,
  detectMobileOrientation,
  scaleFrameUrisToCaptureSize,
} from "./scaleRecordingFrames";

export const INSTANT_RECORDING_CAPTURE_ENABLED = true;

type RecordingGate = {
  can_record: boolean;
  plan_id?: string;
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
  captureStageFrame?: () => Promise<string | null>;
  ensureMicOn?: () => void;
};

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
  const [peerRecordingLive, setPeerRecordingLive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [gate, setGate] = useState<RecordingGate | null>(null);
  const [screenCaptureWarning, setScreenCaptureWarning] = useState(false);
  const [freezeRemoteForCapture, setFreezeRemoteForCapture] = useState(false);
  const startedRef = useRef(false);
  const captureRef = useRef<InstantRecordingCaptureHandle | null>(null);
  const frameSamplerRef = useRef<LessonStageFrameSamplerHandle | null>(null);
  const captureBurstRef = useRef(0);
  const captureStartedAtRef = useRef<number | null>(null);
  const captureMetaRef = useRef<
    (CaptureSize & { device_class: "phone" | "tablet" | "desktop" | "unknown" }) | null
  >(null);

  const refreshGate = useCallback(async () => {
    if (!sessionId) return null;
    try {
      const readiness = await fetchSessionJoinReadiness(sessionId);
      const rec = readiness?.recording as
        | { can_record?: boolean; plan_id?: string }
        | undefined;
      if (!rec) return null;
      const next: RecordingGate = {
        can_record: !!rec.can_record,
        plan_id: String(rec.plan_id || "free"),
      };
      setGate(next);
      return next;
    } catch {
      return null;
    }
  }, [sessionId]);

  useEffect(() => {
    void refreshGate();
    const t = setInterval(() => void refreshGate(), 8000);
    return () => clearInterval(t);
  }, [refreshGate]);

  const canRecord = !!gate?.can_record;

  const startStageSamplerIfNeeded = useCallback(
    (fps?: number) => {
      if (
        !LESSON_STAGE_FRAME_SAMPLER_ENABLED ||
        !captureStageFrame ||
        frameSamplerRef.current
      ) {
        return;
      }
      // ponytail: view-shot cannot sustain 15–24fps; ~2fps still captures stage motion.
      const cappedFps = Math.min(2, Math.max(1, Math.round(fps || 2)));
      const intervalMs = Math.round(1000 / cappedFps);
      frameSamplerRef.current = startLessonStageFrameSampler(
        captureStageFrame,
        intervalMs
      );
    },
    [captureStageFrame]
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
    async (localUri: string, format: SessionRecordingFormat) => {
      if (!sessionId || !traineeId) return;
      const started = captureStartedAtRef.current;
      if (started && Date.now() - started < 3000) {
        Alert.alert("Recording", "Recording was too short to save.");
        return;
      }
      setUploading(true);
      try {
        const { url, key } = await requestSessionRecordingUpload({
          sessions: sessionId,
          trainee: traineeId,
          format,
        });
        await uploadSessionRecordingFile(url, localUri, format);
        if (key) {
          const meta = captureMetaRef.current;
          await confirmSessionRecordingUpload({
            sessions: sessionId,
            key,
            width: meta?.width,
            height: meta?.height,
            bitrate: meta?.bitrate,
            fps: meta?.fps,
            device_class: meta?.device_class,
          });
        }
        Alert.alert(
          "Recording saved",
          "You'll get it in Session recordings later today."
        );
        void refreshGate();
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : "Upload failed.";
        Alert.alert("Recording", msg);
      } finally {
        setUploading(false);
        captureStartedAtRef.current = null;
        captureMetaRef.current = null;
      }
    },
    [refreshGate, sessionId, traineeId]
  );

  const finalizeAndUpload = useCallback(async () => {
    const frames = await stopStageSampler();
    const audioHandle = captureRef.current;
    captureRef.current = null;
    startedRef.current = false;
    setLocalRecordingLive(false);
    emitRecording(false, false);

    let audioUri: string | null = null;
    if (audioHandle) {
      audioUri = await audioHandle.stop();
    }

    if (!audioUri && frames.length < 2) {
      return;
    }

    const meta =
      captureMetaRef.current ||
      (() => {
        const deviceClass = detectMobileDeviceClass();
        const size = resolveCaptureSize({
          planId: gate?.plan_id || "plus_5gb",
          deviceClass,
          orientation: detectMobileOrientation(),
        });
        return { ...size, device_class: deviceClass };
      })();
    captureMetaRef.current = meta;

    const scaledFrames = await scaleFrameUrisToCaptureSize(frames, meta);

    const asset = await muxLessonRecordingUpload({
      frameUris: scaledFrames,
      audioUri,
    });
    if (!asset) return;
    await uploadRecordingAsset(asset.uri, asset.format);
  }, [
    emitRecording,
    gate?.plan_id,
    stopStageSampler,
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
        startedRef.current = false;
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
      setPeerRecordingLive(!!payload.live);
      if (payload.live) {
        ensureMicOn?.();
      }
    };

    const onScreenCapture = (payload: { sessionId?: string }) => {
      if (payload?.sessionId && String(payload.sessionId) !== String(sessionId)) {
        return;
      }
      setScreenCaptureWarning(true);
    };

    socket.on(INSTANT_LESSON_SOCKET_EVENTS.SESSION_RECORDING, onRecording);
    socket.on(INSTANT_LESSON_SOCKET_EVENTS.SCREEN_CAPTURE_DETECTED, onScreenCapture);
    return () => {
      socket.off(INSTANT_LESSON_SOCKET_EVENTS.SESSION_RECORDING, onRecording);
      socket.off(INSTANT_LESSON_SOCKET_EVENTS.SCREEN_CAPTURE_DETECTED, onScreenCapture);
    };
  }, [ensureMicOn, myId, sessionId, socket]);

  // Finalize only when lesson ended (not paused for extension).
  useEffect(() => {
    if (lessonTimerStatus === "ended" && startedRef.current) {
      void finalizeAndUpload();
    }
  }, [finalizeAndUpload, lessonTimerStatus]);

  const beginRecording = useCallback(async () => {
    if (!canRecord) {
      Alert.alert(
        "Recording",
        "Upgrade to Plus to record this lesson into your locker."
      );
      return;
    }
    if (lessonTimerStatus !== "running" || !bothInLesson) {
      Alert.alert("Recording", "Recording starts when the lesson is running.");
      return;
    }
    ensureMicOn?.();
    const deviceClass = detectMobileDeviceClass();
    const size = resolveCaptureSize({
      planId: gate?.plan_id || "plus_5gb",
      deviceClass,
      orientation: detectMobileOrientation(),
    });
    if (size.width <= 0) {
      Alert.alert(
        "Recording",
        "Upgrade to Plus to record this lesson into your locker."
      );
      return;
    }
    captureMetaRef.current = { ...size, device_class: deviceClass };
    startedRef.current = true;
    const cap = await startInstantLessonAudioCapture();
    if (!cap) {
      Alert.alert(
        "Recording",
        "Microphone permission is required to record this lesson."
      );
      startedRef.current = false;
      captureMetaRef.current = null;
      return;
    }
    captureRef.current = cap;
    captureStartedAtRef.current = Date.now();
    startStageSamplerIfNeeded(size.fps);
    setLocalRecordingLive(true);
    emitRecording(true, true);
  }, [
    bothInLesson,
    canRecord,
    emitRecording,
    ensureMicOn,
    gate?.plan_id,
    lessonTimerStatus,
    startStageSamplerIfNeeded,
  ]);

  const acceptConsent = useCallback(async () => {
    setConsentOpen(false);
    try {
      await postRecordingConsent({ sessions: sessionId, accept: true });
    } catch {
      /* best effort */
    }
    await beginRecording();
  }, [beginRecording, sessionId]);

  const declineConsent = useCallback(() => {
    setConsentOpen(false);
  }, []);

  const toggleRecording = useCallback(() => {
    if (localRecordingLive || startedRef.current) {
      void finalizeAndUpload();
      return;
    }
    if (!canRecord) {
      Alert.alert(
        "Recording",
        "Upgrade to Plus — saved only in your locker."
      );
      return;
    }
    setConsentOpen(true);
  }, [canRecord, finalizeAndUpload, localRecordingLive]);

  const stopRecording = useCallback(() => {
    void finalizeAndUpload();
  }, [finalizeAndUpload]);

  const reportScreenCapture = useCallback(() => {
    const now = Date.now();
    if (now - captureBurstRef.current < 5000) return;
    captureBurstRef.current = now;
    setFreezeRemoteForCapture(true);
    setScreenCaptureWarning(true);
    socket?.emit(INSTANT_LESSON_SOCKET_EVENTS.SCREEN_CAPTURE_DETECTED, {
      userInfo: { from_user: myId, to_user: peerId },
      sessionId,
    });
  }, [myId, peerId, sessionId, socket]);

  const dismissScreenCaptureWarning = useCallback(() => {
    setScreenCaptureWarning(false);
    setFreezeRemoteForCapture(false);
  }, []);

  const showRecordingBar =
    INSTANT_RECORDING_CAPTURE_ENABLED &&
    (localRecordingLive || peerRecordingLive);

  // Free / no-plan actors: no Record control (not a disabled tease).
  const showRecordingOptIn =
    INSTANT_RECORDING_CAPTURE_ENABLED &&
    canRecord &&
    (lessonTimerStatus === "running" || lessonTimerStatus === "paused") &&
    bothInLesson;

  const recordButtonDisabled = !canRecord || uploading;
  const recordButtonTitle = !canRecord
    ? "Upgrade to Plus — saved only in your locker."
    : uploading
      ? "Saving…"
      : localRecordingLive
        ? "Stop recording"
        : "Record";

  const replayRecordingSocketState = useCallback(() => {
    if (!startedRef.current && !localRecordingLive) return;
    emitRecording(true, localRecordingLive);
  }, [emitRecording, localRecordingLive]);

  return {
    showRecordingBar,
    showRecordingOptIn,
    showTrainerRecordingOptIn: showRecordingOptIn,
    localRecordingLive,
    trainerRecordingEnabled: localRecordingLive,
    trainerRecordingLive: localRecordingLive,
    toggleRecording,
    toggleTrainerRecording: toggleRecording,
    stopRecording,
    stopTrainerRecording: stopRecording,
    peerRecordingLive,
    uploading,
    finalizeAndUpload,
    traineeNoticeOpen: false,
    dismissTraineeNotice: () => {},
    replayRecordingSocketState,
    consentOpen,
    acceptConsent,
    declineConsent,
    canRecord,
    isTrainer,
    recordButtonDisabled,
    recordButtonTitle,
    screenCaptureWarning,
    freezeRemoteForCapture,
    reportScreenCapture,
    dismissScreenCaptureWarning,
  };
}
