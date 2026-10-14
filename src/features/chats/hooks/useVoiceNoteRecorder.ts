/**
 * Records a chat voice note. Lifecycle: idle -> starting -> recording -> finalizing -> idle.
 * The finished clip (or an error) is delivered through `onResult`; `cancel` delivers nothing.
 *
 * Live duration/loudness are NOT React state (that re-rendered the whole thread every tick).
 * The recorder UI subscribes with `subscribeTick` and keeps them in its own state.
 *
 * Cleanup guarantees the old inline recorder lacked: the recorder is stopped and the temp file
 * deleted on cancel/unmount, and the audio session is always switched back out of record mode
 * (otherwise iOS keeps routing playback to the earpiece).
 */
import {
  AudioModule,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  type AudioRecorder,
} from "expo-audio";
import * as FileSystem from "expo-file-system/legacy";
import { useCallback, useEffect, useRef, useState } from "react";
import { haptics } from "../../../lib/haptics";
import {
  MAX_VOICE_NOTE_MS,
  MIN_VOICE_NOTE_MS,
  VOICE_WAVEFORM_BARS,
  downsampleLevels,
  meteringToLevel,
} from "../lib/voiceWaveform";

export type VoiceNoteState = "idle" | "starting" | "recording" | "finalizing";
export type VoiceNoteError = "permission" | "record" | "tooShort";

export type VoiceNoteRecording = {
  uri: string;
  durationMs: number;
  /** `VOICE_WAVEFORM_BARS` values, 0..1. */
  waveform: number[];
};

export type VoiceNoteResult = {
  recording?: VoiceNoteRecording;
  error?: VoiceNoteError;
  message?: string;
};

export type VoiceTick = { durationMs: number; level: number };

const TICK_MS = 100;

/** Speech: mono AAC keeps uploads small while still sounding clear. */
const VOICE_NOTE_OPTIONS = {
  ...RecordingPresets.HIGH_QUALITY,
  numberOfChannels: 1,
  sampleRate: 32_000,
  bitRate: 64_000,
  isMeteringEnabled: true,
};

async function deleteQuietly(uri: string | null | undefined) {
  if (!uri) return;
  try {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch {
    /* temp file already gone */
  }
}

export function useVoiceNoteRecorder(opts: {
  maxDurationMs?: number;
  onResult?: (result: VoiceNoteResult) => void;
} = {}) {
  const { maxDurationMs = MAX_VOICE_NOTE_MS, onResult } = opts;
  const [state, setState] = useState<VoiceNoteState>("idle");
  const stateRef = useRef<VoiceNoteState>("idle");
  const recorderRef = useRef<AudioRecorder | null>(null);
  const tickTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const levelsRef = useRef<number[]>([]);
  const listenersRef = useRef(new Set<(tick: VoiceTick) => void>());
  const aliveRef = useRef(true);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;

  const updateState = useCallback((next: VoiceNoteState) => {
    stateRef.current = next;
    if (aliveRef.current) setState(next);
  }, []);

  const clearTicker = useCallback(() => {
    if (tickTimerRef.current) {
      clearInterval(tickTimerRef.current);
      tickTimerRef.current = null;
    }
  }, []);

  const releaseAudioMode = useCallback(async () => {
    try {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    } catch {
      /* non-fatal */
    }
  }, []);

  const deliver = useCallback((result: VoiceNoteResult) => {
    if (aliveRef.current) onResultRef.current?.(result);
  }, []);

  const stop = useCallback(async () => {
    const rec = recorderRef.current;
    if (!rec || stateRef.current !== "recording") return;
    clearTicker();
    updateState("finalizing");

    let durationMs = 0;
    try {
      durationMs = Math.round(rec.getStatus().durationMillis || 0);
    } catch {
      /* discarded below as too short */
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
      if (durationMs < MIN_VOICE_NOTE_MS) {
        haptics.warning();
        updateState("idle");
        void deleteQuietly(uri);
        deliver({ error: "tooShort" });
        return;
      }
      updateState("idle");
      deliver({
        recording: { uri, durationMs, waveform: downsampleLevels(levelsRef.current, VOICE_WAVEFORM_BARS) },
      });
    } catch (e: unknown) {
      recorderRef.current = null;
      await releaseAudioMode();
      haptics.error();
      updateState("idle");
      deliver({ error: "record", message: e instanceof Error ? e.message : "Recording failed" });
    }
  }, [clearTicker, deliver, releaseAudioMode, updateState]);

  /** Resolves once recording has actually begun (or failed); callers can await it. */
  const start = useCallback(async () => {
    if (stateRef.current !== "idle") return;
    // Claim the state right away so a double press cannot start two recorders.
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
      const recorder = new AudioModule.AudioRecorder(VOICE_NOTE_OPTIONS);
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

  /** Discard the recording (and its file) without delivering a result. */
  const cancel = useCallback(async () => {
    clearTicker();
    const rec = recorderRef.current;
    recorderRef.current = null;
    let uri: string | null = null;
    if (rec) {
      try {
        await rec.stop();
        uri = rec.uri;
      } catch {
        /* already stopped */
      }
    }
    void deleteQuietly(uri);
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

  /** Leaving the thread mid-recording must release the mic and drop the partial file. */
  useEffect(() => {
    aliveRef.current = true;
    const listeners = listenersRef.current;
    return () => {
      aliveRef.current = false;
      listeners.clear();
      clearTicker();
      const rec = recorderRef.current;
      recorderRef.current = null;
      if (rec) {
        void rec
          .stop()
          .then(() => deleteQuietly(rec.uri))
          .catch(() => undefined);
        void releaseAudioMode();
      }
    };
  }, [clearTicker, releaseAudioMode]);

  return { state, maxDurationMs, start, stop, cancel, subscribeTick, stateRef };
}
