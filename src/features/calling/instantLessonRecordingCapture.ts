/**
 * Instant-lesson session capture for mobile.
 *
 * Stage frames (view-shot of the meeting UI) + mic audio are muxed later.
 * Both parties should stay unmuted while recording so voices are on the take.
 * // ponytail: view-shot at plan fps; ceiling ~device heat at Max 30fps.
 * Upgrade path: ReplayKit / MediaProjection native screen record for all Plus+
 * (iOS ReplayKit shipped; Android MediaProjection next — JS falls back).
 */

import {
  AudioModule,
  RecordingPresets,
  requestRecordingPermissionsAsync,
} from "expo-audio";

export type InstantRecordingCaptureHandle = {
  stop: () => Promise<string | null>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
};

export type InstantLessonAudioStartResult =
  | { ok: true; handle: InstantRecordingCaptureHandle }
  | { ok: false; reason: "permission" | "prepare" };

export async function startInstantLessonAudioCapture(): Promise<InstantLessonAudioStartResult> {
  try {
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      console.warn("[recording] mic permission denied");
      return { ok: false, reason: "permission" };
    }

    // Do not call setAudioModeAsync({ allowsRecording: true }) here. The live
    // lesson already owns the audio session via WebRTC; flipping it is a known
    // iOS kill when Record starts.

    const recording = new AudioModule.AudioRecorder(RecordingPresets.HIGH_QUALITY);
    await recording.prepareToRecordAsync();
    recording.record();

    return {
      ok: true,
      handle: {
        pause: async () => {
          try {
            const anyRec = recording as { pause?: () => void | Promise<void> };
            if (typeof anyRec.pause === "function") await anyRec.pause();
          } catch {
            /* some platforms lack pause */
          }
        },
        resume: async () => {
          try {
            recording.record();
          } catch {
            /* ignore */
          }
        },
        stop: async () => {
          try {
            await recording.stop();
            return recording.uri;
          } catch {
            return null;
          }
        },
      },
    };
  } catch (err) {
    console.warn("[recording] audio prepare/record failed", err);
    return { ok: false, reason: "prepare" };
  }
}
