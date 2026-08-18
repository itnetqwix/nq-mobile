import * as FileSystem from "expo-file-system/legacy";
import type { ClipConfirmPayload } from "../home/api/homeApi";
import { uploadLockerClip } from "../home/api/homeApi";
import type { CapturedClip } from "./capturedClipsStorage";
import { deleteCapturedClip } from "./capturedClipsStorage";
import { parseShareEmails } from "./clipUploadRouting";
import { normalizeCaptureVideoMime } from "./clipVideoMime";

export { parseShareEmails };
export {
  CLIP_VIDEO_FORMAT_HINT,
  CLIP_VIDEO_FORMAT_MESSAGE,
  describeRejectedCaptureVideo,
  normalizeCaptureVideoMime,
  resolveCaptureVideoMime,
  summarizeClipIssues,
} from "./clipVideoMime";

export async function resolveVideoSizeBytes(uri: string, known?: number): Promise<number> {
  if (known != null && known > 0) return known;
  try {
    const info = await FileSystem.getInfoAsync(uri, { size: true } as any);
    if (info.exists && "size" in info && typeof info.size === "number" && info.size > 0) {
      return info.size;
    }
  } catch {
    /* ignore */
  }
  return 0;
}

export type BatchClipItem = {
  clip: CapturedClip;
  videoUri: string;
  thumbUri: string;
  title: string;
  captureClipId?: string;
};

export type BatchUploadProgress = {
  index: number;
  total: number;
  clipTitle: string;
  videoPercent: number;
  phase: "video" | "thumb" | "finalize";
};

export async function uploadCapturedClipsBatch(params: {
  items: BatchClipItem[];
  videoMime: string;
  category?: string;
  category_id: string;
  subcategory_id: string;
  shareOptions: ClipConfirmPayload["shareOptions"];
  targetUserId?: string;
  keepCapturedClips?: boolean;
  userId: string | null;
  onProgress?: (p: BatchUploadProgress) => void;
}): Promise<{ uploaded: number; clipIds: string[] }> {
  const clipIds: string[] = [];
  const total = params.items.length;

  for (let index = 0; index < total; index++) {
    const item = params.items[index]!;
    const fileBytes = await resolveVideoSizeBytes(item.videoUri, item.clip.fileSizeBytes);
    if (fileBytes <= 0) {
      throw new Error("Could not read video file size. Try re-capturing or pick the clip again.");
    }

    const { clipId } = await uploadLockerClip({
      videoUri: item.videoUri,
      videoMime: normalizeCaptureVideoMime(
        item.clip.mimeType || params.videoMime,
        item.clip.uri
      ),
      videoSizeBytes: fileBytes,
      thumbUri: item.thumbUri,
      title: item.title.trim(),
      category: params.category,
      category_id: params.category_id,
      subcategory_id: params.subcategory_id,
      shareOptions: params.shareOptions,
      targetUserId: params.targetUserId,
      onVideoProgress: (percent) => {
        params.onProgress?.({
          index: index + 1,
          total,
          clipTitle: item.title,
          videoPercent: percent,
          phase: "video",
        });
      },
      onThumbProgress: (percent) => {
        params.onProgress?.({
          index: index + 1,
          total,
          clipTitle: item.title,
          videoPercent: percent,
          phase: "thumb",
        });
      },
    });

    if (clipId) clipIds.push(clipId);
    if (item.captureClipId && !params.keepCapturedClips) {
      await deleteCapturedClip(params.userId, item.captureClipId).catch(() => {});
    }
    params.onProgress?.({
      index: index + 1,
      total,
      clipTitle: item.title,
      videoPercent: 100,
      phase: "finalize",
    });
  }

  return { uploaded: total, clipIds };
}
