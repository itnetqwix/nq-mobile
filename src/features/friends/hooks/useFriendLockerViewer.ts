import { useMemo, useState } from "react";
import { Alert } from "react-native";
import { getClipPlaybackUrl } from "../../../lib/clipMediaUrl";
import type { LockerViewerPlaylistItem } from "../../dashboard/components/locker/LockerViewerModal";
import { clipPlaybackIssueText } from "../../calling/clipSyncUtils";
export { flattenFriendClips, flattenFriendGamePlans } from "../friendLockerLogic";

type Translate = (key: string, opts?: Record<string, unknown>) => string;

export function useFriendLockerViewer(clips: any[], t: Translate) {
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  const playlist = useMemo<(LockerViewerPlaylistItem & { clip: any })[]>(
    () =>
      clips.flatMap((clip: any) => {
        const uri = getClipPlaybackUrl(clip);
        return uri
          ? [
              {
                uri,
                title: String(clip.title ?? clip.file_name ?? t("locker.clipDefault")),
                clipId: String(clip._id ?? ""),
                mode: "video" as const,
                clip,
              },
            ]
          : [];
      }),
    [clips, t]
  );

  const openClip = (clip: any) => {
    const idx = playlist.findIndex((row) => row.clipId === String(clip._id ?? ""));
    if (idx < 0) {
      const issue = clipPlaybackIssueText(clip);
      Alert.alert(issue.title, issue.message);
      return;
    }
    setViewerIndex(idx);
  };

  return {
    playlist,
    viewerIndex,
    setViewerIndex,
    openClip,
    activeItem: viewerIndex != null ? playlist[viewerIndex] : null,
  };
}
