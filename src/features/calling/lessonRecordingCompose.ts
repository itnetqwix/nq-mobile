import { composeLessonRecording as nativeCompose } from "netqwix-meeting-native";
import { LESSON_STAGE_FRAME_INTERVAL_MS } from "./lessonStageFrameSampler";

export async function muxLessonRecordingUpload(params: {
  frameUris: string[];
  audioUri: string | null;
  frameDurationMs?: number;
  /**
   * Actual capture time (ms, normalized to 0) of each frame in `frameUris`,
   * same length/order as `frameUris`. When present, the native composer places
   * each frame at its real timestamp instead of a flat average — avoids drift
   * against the audio track when capture isn't perfectly steady.
   */
  frameTimestampsMs?: number[];
  /** Plan target bitrate (bps) for native H.264 encode. */
  bitrate?: number;
}): Promise<{ uri: string; format: "mp4" | "m4a" } | null> {
  const { frameUris, audioUri, bitrate } = params;
  const frameDurationMs =
    params.frameDurationMs ?? LESSON_STAGE_FRAME_INTERVAL_MS;
  const frameTimestampsMs =
    params.frameTimestampsMs?.length === frameUris.length
      ? params.frameTimestampsMs
      : undefined;

  if (frameUris.length < 2) return null;
  const mp4 = await nativeCompose({
    frameUris,
    audioUri,
    frameDurationMs,
    frameTimestampsMs,
    bitrate,
  });
  return mp4 ? { uri: mp4, format: "mp4" } : null;
}
