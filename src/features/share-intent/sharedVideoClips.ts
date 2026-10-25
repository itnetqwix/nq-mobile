import type { ShareIntent, ShareIntentFile } from "expo-share-intent";
import type { CapturedClip } from "../capture/capturedClipsStorage";

/** Matches the cap enforced in the Locker clip upload flow for shared batches. */
export const MAX_SHARED_VIDEOS = 5;

function toFileUri(path: string): string {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path)) return path;
  return `file://${path}`;
}

function isVideoFile(file: ShareIntentFile): boolean {
  if (file.mimeType?.toLowerCase().startsWith("video/")) return true;
  return /\.(mov|mp4|m4v)$/i.test(file.fileName ?? file.path ?? "");
}

/**
 * Maps files handed over by the OS share sheet to the clip shape the Locker
 * upload screen already understands. Non-video files are dropped.
 */
export function shareIntentToClips(
  intent: Pick<ShareIntent, "files">,
  now: Date = new Date()
): CapturedClip[] {
  const files = (intent.files ?? []).filter((f) => !!f?.path && isVideoFile(f));
  return files.slice(0, MAX_SHARED_VIDEOS).map((file, index) => {
    const isMov = /\.mov$/i.test(file.fileName ?? file.path);
    return {
      id: `shared-${now.getTime()}-${index}`,
      uri: toFileUri(file.path),
      createdAt: now.toISOString(),
      label: (file.fileName ?? "").replace(/\.[^.]+$/, "") || "Shared video",
      durationSecs:
        file.duration != null && file.duration > 0
          ? // iOS reports ms, Android reports ms too — normalise to seconds.
            file.duration / 1000
          : undefined,
      fileSizeBytes: file.size ?? undefined,
      mimeType: file.mimeType || (isMov ? "video/quicktime" : "video/mp4"),
    };
  });
}

/** True once a shared video can safely be routed into the upload screen. */
export function canOpenSharedUpload(args: {
  signedIn: boolean;
  navReady: boolean;
  blockedByAccountState: boolean;
}): boolean {
  return args.signedIn && args.navReady && !args.blockedByAccountState;
}
