import React, { useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipTileSkeleton, ClipThumbnailImage } from "../../../../components/ui";
import { FadeInView } from "../../../../lib/motion/FadeInView";
import { getClipPlaybackUrl } from "../../../../lib/clipMediaUrl";
import { flattenNestedClipsForPicker } from "../../../../lib/lists/clipListUtils";
import { queryKeys } from "../../../../lib/queryKeys";
import { postMyClipsGrouped } from "../../../home/api/homeApi";
import { deleteLockerClip, type NestedCategoryGroup } from "../../../clips/api/clipsApi";
import { clipConvertLabel, clipPlaybackStatusOf, nestedClipGroupsHaveProcessing } from "../../../calling/clipSyncUtils";
import { radii, space, typography, useThemedStyles } from "../../../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { DashboardSection } from "./DashboardSection";
import { LockerViewerModal, type LockerViewerPlaylistItem } from "../locker/LockerViewerModal";
import { Icon } from "@/components/ui";

const PREVIEW_COUNT = 9;
const COLS = 3;

type Props = {
  onViewMore: () => void;
};

export function DashboardClipsPreviewSection({ onViewMore }: Props) {
  const { t } = useAppTranslation();
  const styles = useStyles();
  const { width: screenWidth } = useWindowDimensions();
  const cellWidth = Math.floor((screenWidth - space.md * 2 - space.sm * 2) / COLS);
  const thumbHeight = Math.round(cellWidth * 0.62);
  const queryClient = useQueryClient();
  const [viewerIndex, setViewerIndex] = useState(0);
  const [viewer, setViewer] = useState<{
    uri: string;
    title: string;
    clipId?: string;
  } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.locker.myClips,
    queryFn: () => postMyClipsGrouped(),
    staleTime: 30_000,
    refetchInterval: (query) =>
      nestedClipGroupsHaveProcessing(query.state.data ?? []) ? 4000 : false,
  });

  const allClips = useMemo(() => {
    const groups = (data ?? []) as NestedCategoryGroup[];
    return flattenNestedClipsForPicker(groups);
  }, [data]);

  const clips = useMemo(() => allClips.slice(0, PREVIEW_COUNT), [allClips]);

  const totalCount = allClips.length;

  const previewPlaylist = useMemo<LockerViewerPlaylistItem[]>(
    () =>
      allClips
        .map((clip): LockerViewerPlaylistItem | null => {
          if (clipPlaybackStatusOf(clip) !== "ready") return null;
          const uri = getClipPlaybackUrl(clip);
          if (!uri) return null;
          return {
            uri,
            title: String(clip.title ?? clip.file_name ?? t("locker.clipDefault")),
            clipId: clip._id != null ? String(clip._id) : undefined,
            mode: "video",
          };
        })
        .filter((item): item is LockerViewerPlaylistItem => item != null),
    [allClips, t]
  );

  const openClip = (clip: Record<string, unknown>, title: string) => {
    if (clipPlaybackStatusOf(clip) !== "ready") {
      onViewMore();
      return;
    }
    const uri = getClipPlaybackUrl(clip);
    if (!uri) {
      onViewMore();
      return;
    }
    const clipId = clip._id != null ? String(clip._id) : "";
    const idx = allClips.findIndex((row) => String(row._id ?? "") === clipId);
    setViewerIndex(idx >= 0 ? idx : 0);
    setViewer({
      uri,
      title,
      clipId: clipId || undefined,
    });
  };

  if (isLoading) {
    return (
      <DashboardSection
        embedded
      title={t("dashboardHome.myClips", { defaultValue: "Videos" })}
      testID="home-clips-preview"
    >
      <View style={styles.grid}>
          {Array.from({ length: 6 }).map((_, i) => (
            <View key={i} style={styles.cell}>
              <ClipTileSkeleton />
            </View>
          ))}
        </View>
      </DashboardSection>
    );
  }

  if (clips.length === 0) {
    return (
      <DashboardSection
        embedded
      title={t("dashboardHome.myClips", { defaultValue: "Videos" })}
      testID="home-clips-preview"
    >
      <Pressable style={styles.empty} onPress={onViewMore}>
          <Icon name="film-outline" size={28} color={styles.emptyIcon.color} />
          <Text style={styles.emptyText}>
            {t("dashboardHome.clipsEmpty", { defaultValue: "Upload Videos to your locker" })}
          </Text>
          <Text style={styles.emptyCta}>
            {t("dashboardHome.openClips", { defaultValue: "Open videos" })}
          </Text>
        </Pressable>
      </DashboardSection>
    );
  }

  const showViewMore = totalCount > PREVIEW_COUNT;

  return (
    <>
    <DashboardSection
      embedded
      title={t("dashboardHome.myClips", { defaultValue: "Videos" })}
      action={
        <Pressable onPress={onViewMore} hitSlop={8}>
          <Text style={styles.link}>
            {showViewMore
              ? t("dashboardHome.viewMoreClips", { defaultValue: "View more" })
              : t("dashboardHome.openClips", { defaultValue: "Open videos" })}
          </Text>
        </Pressable>
      }
      testID="home-clips-preview"
    >
      <View style={styles.grid}>
        {clips.map((clip, index) => {
          const title = String(clip.title ?? clip.name ?? clip.file_name ?? t("locker.clipDefault"));
          const playbackStatus = clipPlaybackStatusOf(clip);
          return (
            <FadeInView key={`${clip._id}-${index}`} index={index} direction="scale">
              <Pressable
                style={({ pressed }) => [styles.cell, { width: cellWidth }, pressed && { opacity: 0.88 }]}
                onPress={() => openClip(clip as Record<string, unknown>, title)}
                accessibilityRole="button"
                accessibilityLabel={title}
              >
                <View style={[styles.thumbFrame, { width: cellWidth, height: thumbHeight }]}>
                  <ClipThumbnailImage
                    clip={clip}
                    width={cellWidth - 6}
                    height={thumbHeight - 6}
                    borderRadius={radii.md - 2}
                    resizeMode="cover"
                  />
                  {playbackStatus === "processing" || playbackStatus === "failed" ? (
                    <View style={styles.statusOverlay} pointerEvents="none">
                      <Text style={styles.statusOverlayText}>
                        {playbackStatus === "processing"
                          ? clipConvertLabel(clip)
                          : t("locker.clipPlaybackFailed")}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.caption} numberOfLines={2}>
                  {title}
                </Text>
              </Pressable>
            </FadeInView>
          );
        })}
        {clips.length < PREVIEW_COUNT &&
          Array.from({ length: PREVIEW_COUNT - clips.length }).map((_, i) => (
            <View key={`pad-${i}`} style={{ width: cellWidth }} />
          ))}
      </View>
      {showViewMore ? (
        <Pressable
          style={({ pressed }) => [styles.viewMoreBtn, pressed && { opacity: 0.85 }]}
          onPress={onViewMore}
        >
          <Text style={styles.viewMoreText}>
            {t("dashboardHome.viewAllClips", {
              defaultValue: `View all ${totalCount} Videos`,
              count: totalCount,
            })}
          </Text>
          <Icon name="chevron-forward" size={16} color={styles.viewMoreText.color} />
        </Pressable>
      ) : null}
    </DashboardSection>

    <LockerViewerModal
      visible={!!viewer}
      onClose={() => setViewer(null)}
      uri={viewer?.uri ?? ""}
      title={viewer?.title}
      mode="video"
      clipId={viewer?.clipId}
      playlist={previewPlaylist}
      initialIndex={viewerIndex}
      onIndexChange={setViewerIndex}
      onDeleteClip={async (activeClipId) => {
        const id = activeClipId ?? viewer?.clipId;
        if (!id) return;
        try {
          await deleteLockerClip(id);
          void queryClient.invalidateQueries({ queryKey: queryKeys.locker.myClips });
          setViewer(null);
        } catch {
          Alert.alert(t("common.error"), t("locker.deleteFailed", { defaultValue: "Could not delete the clip." }));
        }
      }}
      deleteAccessibilityLabel={t("locker.deleteClipA11y")}
    />
    </>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      grid: {
        flexDirection: "row",
        flexWrap: "wrap",
        gap: space.sm,
      },
      cell: {},
      // Match web locker ClipThumbnailCard: 3px brand frame on every tile.
      thumbFrame: {
        borderWidth: 3,
        borderColor: palette.brandNavy,
        borderRadius: radii.md,
        overflow: "hidden",
        backgroundColor: palette.surfaceMuted,
      },
      statusOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: "rgba(0,0,0,0.45)",
        borderRadius: radii.md - 2,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 4,
      },
      statusOverlayText: {
        ...typography.captionStrong,
        color: "#fff",
        textAlign: "center",
        fontSize: 10,
      },
      thumbFallback: {
        borderRadius: radii.md,
        backgroundColor: palette.surfaceMuted,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1,
        borderColor: palette.border,
      },
      playIcon: { color: palette.brandAccent },
      caption: {
        ...typography.captionStrong,
        color: palette.text,
        marginTop: 4,
        lineHeight: 15,
      },
      link: { ...typography.captionStrong, color: palette.brandNavy },
      empty: {
        alignItems: "center",
        paddingVertical: space.lg,
        gap: space.xs,
        borderRadius: radii.lg,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.surfaceElevated,
      },
      emptyIcon: { color: palette.textMuted },
      emptyText: { ...typography.bodySm, color: palette.textMuted, textAlign: "center" },
      emptyCta: { ...typography.labelStrong, color: palette.brandNavy },
      viewMoreBtn: {
        marginTop: space.sm,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 4,
        paddingVertical: space.sm,
        borderRadius: radii.md,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.surfaceElevated,
      },
      viewMoreText: { ...typography.labelStrong, color: palette.brandNavy },
    })
  );
}
