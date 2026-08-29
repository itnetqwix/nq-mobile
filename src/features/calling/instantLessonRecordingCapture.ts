/**
 * Instant-lesson session capture for mobile.
 *
 * Stage frames (view-shot of the meeting UI) + mic audio are muxed later.
 * Both parties should stay unmuted while recording so voices are on the take.
 * // ponytail: view-shot at plan fps; ceiling ~device heat at Max 30fps.
 * Upgrade path: ReplayKit / MediaProjection native screen record for Max.
 */

import {
  AudioModule,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from "expo-audio";

export type InstantRecordingCaptureHandle = {
  stop: () => Promise<string | null>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
};

export async function startInstantLessonAudioCapture(): Promise<InstantRecordingCaptureHandle | null> {
  try {
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) return null;

    await setAudioModeAsync({
      allowsRecording: true,
      playsInSilentMode: true,
      shouldPlayInBackground: false,
    });

    const recording = new AudioModule.AudioRecorder(RecordingPresets.HIGH_QUALITY);
    await recording.prepareToRecordAsync();
    recording.record();

    return {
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
        } finally {
          try {
            await setAudioModeAsync({
              allowsRecording: false,
              playsInSilentMode: true,
            });
          } catch {
            /* ignore */
          }
        }
      },
    };
  } catch {
    return null;
  }
}
