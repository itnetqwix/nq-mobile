/**
 * `useVoiceRecorder` — record a voice message for the assistant chat (Zizzy).
 *
 * It only records (the home search bar keeps its own record-and-transcribe hook, `useVoiceInput`). Turning audio into text is `transcribeAudio` in `aiApi.ts`, so a failed
 * transcription can be retried without recording again.
 *
 * Lifecycle: `idle` → `starting` → `recording` → `finalizing` → `idle` (result delivered via `onResult`)
 *
 * Live duration and loudness are NOT React state (that would re-render the whole chat 10x a
 * second). The recorder bar subscribes with `subscribeTick` and keeps them in its own state.
 */

import {
  AudioModule,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  type AudioRecorder,
} from "expo-audio";
import { useCallback, useEffect, useRef, useState } from "react";
import { haptics } from "../../lib/haptics";
import { MAX_VOICE_MS, MIN_VOICE_MS, WAVEFORM_BARS, downsampleLevels, meteringToLevel } from "./voiceWaveform";

export type VoiceRecorderState = "idle" | "starting" | "recording" | "finalizing";
export type VoiceRecorderError = "permission" | "record" | "tooShort";

export type VoiceRecording = {
  uri: string;
  durationMs: number;
  /** `WAVEFORM_BARS` values, 0..1. */
  waveform: number[];
};

export type VoiceRecorderResult = {
  recording?: VoiceRecording;
  error?: VoiceRecorderError;
  message?: string;
};

export type VoiceTick = { durationMs: number; level: number };

export type UseVoiceRecorderOptions = {
  /** Cap recording length (ms). */
  maxDurationMs?: number;
  /** Called once per recording attempt with the clip or an error. Not called on `cancel`. */
  onResult?: (result: VoiceRecorderResult) => void;
};

const TICK_MS = 100;

/** Speech only: mono 16 kHz AAC is plenty for transcription and keeps uploads tiny. */
const SPEECH_RECORDING_OPTIONS = {
  ...RecordingPresets.HIGH_QUALITY,
  numberOfChannels: 1,
  sampleRate: 16_000,
  bitRate: 48_000,
  isMeteringEnabled: true,
};

export function useVoiceRecorder(opts: UseVoiceRecorderOptions = {}) {
  const { maxDurationMs = MAX_VOICE_MS, onResult } = opts;
  const [state, setState] = useState<VoiceRecorderState>("idle");
  const stateRef = useRef<VoiceRecorderState>("idle");
  const recorderRef = useRef<AudioRecorder | null>(null);
  const tickTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const levelsRef = useRef<number[]>([]);
  const listenersRef = useRef(new Set<(tick: VoiceTick) => void>());
  const aliveRef = useRef(true);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;

  const updateState = useCallback((next: VoiceRecorderState) => {
    stateRef.current = next;
    if (aliveRef.current) setState(next);
  }, []);

  const clearTicker = useCallback(() => {
    if (tickTimerRef.current) {
      clearInterval(tickTimerRef.current);
      tickTimerRef.current = null;
    }
  }, []);

  /** Back to the normal playback route (speaker, not earpiece) once the mic is released. */
  const releaseAudioMode = useCallback(async () => {
    try {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    } catch {
      /** Non-fatal. */
    }
  }, []);

  const deliver = useCallback((result: VoiceRecorderResult) => {
    if (aliveRef.current) onResultRef.current?.(result);
  }, []);

  const stop = useCallback(async () => {
    const rec = recorderRef.current;
    if (!rec || stateRef.current !== "recording") return;
    clearTicker();
    updateState("finalizing");
    haptics.tap();

    let durationMs = 0;
    try {
      durationMs = Math.round(rec.getStatus().durationMillis || 0);
    } catch {
      /** Fall through with 0; the check below discards it. */
    }

    try {
      await rec.stop();
      const uri = rec.uri;
      recorderRef.current = null;
      await releaseAudioMode();
      if (!uri) {
        haptics.error();
        updateState("idle");
        deliver({ error: "record", message: "No audio captured" });
        return;
      }
      if (durationMs < MIN_VOICE_MS) {
        haptics.warning();
        updateState("idle");
        deliver({ error: "tooShort" });
        return;
      }
      updateState("idle");
      deliver({
        recording: { uri, durationMs, waveform: downsampleLevels(levelsRef.current, WAVEFORM_BARS) },
      });
    } catch (e: unknown) {
      recorderRef.current = null;
      await releaseAudioMode();
      haptics.error();
      updateState("idle");
      deliver({ error: "record", message: e instanceof Error ? e.message : "Recording failed" });
    }
  }, [clearTicker, deliver, releaseAudioMode, updateState]);

  const start = useCallback(async () => {
    if (stateRef.current !== "idle") return;
    // Claim the state immediately so a double tap cannot start two recorders.
    updateState("starting");
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        haptics.warning();
        updateState("idle");
        deliver({ error: "permission" });
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      const recorder = new AudioModule.AudioRecorder(SPEECH_RECORDING_OPTIONS);
      await recorder.prepareToRecordAsync();
      recorder.record();
      recorderRef.current = recorder;
      levelsRef.current = [];
      updateState("recording");
      haptics.impact();

      clearTicker();
      tickTimerRef.current = setInterval(() => {
        const rec = recorderRef.current;
        if (!rec) return;
        let durationMs = 0;
        let level = 0;
        try {
          const status = rec.getStatus();
          durationMs = status.durationMillis || 0;
          level = meteringToLevel(status.metering);
        } catch {
          return;
        }
        levelsRef.current.push(level);
        listenersRef.current.forEach((fn) => fn({ durationMs, level }));
        if (durationMs >= maxDurationMs) void stop();
      }, TICK_MS);
    } catch (e: unknown) {
      recorderRef.current = null;
      await releaseAudioMode();
      haptics.error();
      updateState("idle");
      deliver({ error: "record", message: e instanceof Error ? e.message : "Couldn't start recording" });
    }
  }, [clearTicker, deliver, maxDurationMs, releaseAudioMode, stop, updateState]);

  /** Discard the recording without delivering a result. */
  const cancel = useCallback(async () => {
    clearTicker();
    const rec = recorderRef.current;
    recorderRef.current = null;
    if (rec) {
      try {
        await rec.stop();
      } catch {
        /** Already stopped. */
      }
    }
    await releaseAudioMode();
    updateState("idle");
    haptics.warning();
  }, [clearTicker, releaseAudioMode, updateState]);

  const subscribeTick = useCallback((fn: (tick: VoiceTick) => void) => {
    listenersRef.current.add(fn);
    return () => {
      listenersRef.current.delete(fn);
    };
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    const listeners = listenersRef.current;
    return () => {
      aliveRef.current = false;
      listeners.clear();
      clearTicker();
      const rec = recorderRef.current;
      recorderRef.current = null;
      if (rec) void rec.stop().catch(() => undefined);
    };
  }, [clearTicker]);

  return { state, maxDurationMs, start, stop, cancel, subscribeTick };
}
