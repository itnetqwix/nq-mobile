import { composeLessonRecording as nativeCompose } from "netqwix-meeting-native";
import { LESSON_STAGE_FRAME_INTERVAL_MS } from "./lessonStageFrameSampler";

export async function muxLessonRecordingUpload(params: {
  frameUris: string[];
  audioUri: string | null;
  frameDurationMs?: number;
  /** Already-composed video segments from mid-lesson flushes (no audio). */
  segmentUris?: string[];
  /** Plan target bitrate (bps) for native H.264 encode. */
  bitrate?: number;
}): Promise<{ uri: string; format: "mp4" | "m4a" } | null> {
  const { frameUris, audioUri, segmentUris = [], bitrate } = params;
  const frameDurationMs =
    params.frameDurationMs ?? LESSON_STAGE_FRAME_INTERVAL_MS;

  if (frameUris.length >= 2) {
    const mp4 = await nativeCompose({
      frameUris,
      audioUri,
      frameDurationMs,
      bitrate,
    });
    if (mp4) {
      return { uri: mp4, format: "mp4" };
    }
  }

  // Mid-lesson flushes produced video-only segments. Prefer lesson visuals over
  // audio-only (ponytail: no MP4 concat + audio remux yet — upgrade when native
  // AVMutableComposition path lands).
  const lastSegment = segmentUris.length
    ? segmentUris[segmentUris.length - 1]
    : null;
  if (lastSegment) {
    // eslint-disable-next-line no-console
    console.warn("[recording] using flushed segment", {
      segments: segmentUris.length,
      remainingFrames: frameUris.length,
      droppedAudio: !!audioUri,
    });
    return { uri: lastSegment, format: "mp4" };
  }

  if (audioUri) {
    return { uri: audioUri, format: "m4a" };
  }

  return null;
}

/** Compose a mid-lesson frame batch to MP4 (no audio) so JPEGs can be freed. */
export async function composeLessonRecordingSegment(params: {
  frameUris: string[];
  frameDurationMs?: number;
  bitrate?: number;
}): Promise<string | null> {
  if (params.frameUris.length < 2) return null;
  return nativeCompose({
    frameUris: params.frameUris,
    audioUri: null,
    frameDurationMs:
      params.frameDurationMs ?? LESSON_STAGE_FRAME_INTERVAL_MS,
    bitrate: params.bitrate,
  });
}
