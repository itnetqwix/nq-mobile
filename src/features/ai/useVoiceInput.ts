/**
 * `useVoiceInput` — record a short audio clip from the mic and convert
 * it to text via the AI transcription endpoint.
 *
 * Lifecycle:
 *   `idle` → `recording` → `processing` → `idle` (with transcript)
 */

import {
  AudioModule,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  type AudioRecorder,
} from "expo-audio";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";
import { haptics } from "../../lib/haptics";
import { assertAiConsent, ensureAiConsent } from "./aiConsent";

export type VoiceInputState = "idle" | "recording" | "processing";
export type VoiceInputError = "permission" | "record" | "transcribe";

export type VoiceInputResult = {
  text?: string;
  error?: VoiceInputError;
  message?: string;
};

export type UseVoiceInputOptions = {
  /** Cap recording duration (ms) to avoid runaway recordings. */
  maxDurationMs?: number;
  /** Called whenever a recording resolves. */
  onResult?: (result: VoiceInputResult) => void;
};

export function useVoiceInput(opts: UseVoiceInputOptions = {}) {
  const { maxDurationMs = 30_000, onResult } = opts;
  const [state, setState] = useState<VoiceInputState>("idle");
  const recordingRef = useRef<AudioRecorder | null>(null);
  const autoStopRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      if (autoStopRef.current) clearTimeout(autoStopRef.current);
      const rec = recordingRef.current;
      if (rec) {
        void rec.stop().catch(() => undefined);
        recordingRef.current = null;
      }
    };
  }, []);

  const resolve = useCallback(
    (result: VoiceInputResult) => {
      if (!aliveRef.current) return;
      setState("idle");
      onResult?.(result);
    },
    [onResult]
  );

  const stop = useCallback(async () => {
    if (autoStopRef.current) {
      clearTimeout(autoStopRef.current);
      autoStopRef.current = null;
    }
    const rec = recordingRef.current;
    if (!rec) {
      resolve({});
      return;
    }
    setState("processing");
    haptics.tap();
    try {
      await rec.stop();
      await setAudioModeAsync({ allowsRecording: false });
      const uri = rec.uri;
      recordingRef.current = null;
      if (!uri) {
        resolve({ error: "record", message: "No audio captured" });
        return;
      }

      const form = new FormData();
      const name = `ai_voice_${Date.now()}.m4a`;
      // @ts-expect-error — RN FormData accepts the { uri, name, type } shape.
      form.append("audio", { uri, name, type: "audio/mp4" });

      try {
        assertAiConsent();
        const res = await apiClient.post(API_ROUTES.ai.transcribeInput, form, {
          headers: { "Content-Type": "multipart/form-data" },
          timeout: 30_000,
        });
        const text: unknown =
          res.data?.result?.text ??
          res.data?.result?.transcript ??
          res.data?.text ??
          res.data?.transcript;
        if (typeof text === "string" && text.trim().length > 0) {
          haptics.success();
          resolve({ text: text.trim() });
        } else {
          haptics.warning();
          resolve({ error: "transcribe", message: "No speech detected" });
        }
      } catch (e: unknown) {
        haptics.warning();
        resolve({
          error: "transcribe",
          message:
            e instanceof Error && e.message
              ? e.message
              : "Transcription service unavailable",
        });
      }
    } catch (e: unknown) {
      recordingRef.current = null;
      haptics.error();
      resolve({
        error: "record",
        message: e instanceof Error ? e.message : "Recording failed",
      });
    }
  }, [resolve]);

  const start = useCallback(async () => {
    if (state !== "idle") return;
    // Audio goes to a third-party AI for transcription: ask before recording anything.
    if (!(await ensureAiConsent())) {
      resolve({});
      return;
    }
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        haptics.warning();
        resolve({ error: "permission" });
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      const recording = new AudioModule.AudioRecorder(RecordingPresets.HIGH_QUALITY);
      await recording.prepareToRecordAsync();
      recording.record();
      recordingRef.current = recording;
      setState("recording");
      haptics.impact();

      if (autoStopRef.current) clearTimeout(autoStopRef.current);
      autoStopRef.current = setTimeout(() => {
        void stop();
      }, maxDurationMs);
    } catch (e: unknown) {
      haptics.error();
      resolve({
        error: "record",
        message: e instanceof Error ? e.message : "Couldn't start recording",
      });
    }
  }, [maxDurationMs, resolve, state, stop]);

  const cancel = useCallback(async () => {
    if (autoStopRef.current) {
      clearTimeout(autoStopRef.current);
      autoStopRef.current = null;
    }
    const rec = recordingRef.current;
    if (rec) {
      try {
        await rec.stop();
      } catch {
        /* already stopped */
      }
    }
    recordingRef.current = null;
    setState("idle");
    haptics.warning();
  }, []);

  return { state, start, stop, cancel };
}
