/**
 * Instant-lesson session capture for mobile.
 *
 * Stage frames (view-shot of the meeting UI) + mic audio are muxed later.
 * Both parties should stay unmuted while recording so voices are on the take.
 */

import {
  AudioModule,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from "expo-audio";

export type InstantRecordingCaptureHandle = {
  stop: () => Promise<string | null>;
};

export async function startInstantLessonAudioCapture(): Promise<InstantRecordingCaptureHandle | null> {
  try {
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) return null;

    // Keep remote call audio playing while we capture the mic.
    await setAudioModeAsync({
      allowsRecording: true,
      playsInSilentMode: true,
      shouldPlayInBackground: false,
    });

    const recording = new AudioModule.AudioRecorder(RecordingPresets.HIGH_QUALITY);
    await recording.prepareToRecordAsync();
    recording.record();

    return {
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
