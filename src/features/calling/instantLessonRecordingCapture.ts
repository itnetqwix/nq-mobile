/**
 * Instant-lesson session capture for mobile.
 *
 * Full composited video (web canvas + MediaRecorder) is not available in RN yet.
 * We record lesson audio via expo-audio and upload as M4A; locker playback uses the
 * same S3 key flow with `audio/mp4` presign when `format: "m4a"`.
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
