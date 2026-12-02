import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  ClipSectionSkeleton,
  ClipThumbnailImage,
  EmptyState,
  PressableScale,
  SegmentedControl,
} from "../../../components/ui";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { radii, space, themedShadow, typography, useTheme, useThemeColors, useThemedStyles } from "../../../theme";
import { getClipPlaybackUrl } from "../../../lib/clipMediaUrl";
import {
  enqueueClipTranscode,
  postLibraryClipsGrouped,
  postMyClipsGrouped,
  postSharedClipsGrouped,
} from "../../home/api/homeApi";
import {
  deleteLockerClip,
  type LockerClip,
  type NestedCategoryGroup,
  type SharedClipsGroup,
} from "../../clips/api/clipsApi";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { lockerMutated } from "../../../store/actions/cacheInvalidation";
import { useAppDispatch } from "../../../store/hooks";
import { LockerListShell } from "../components/locker/LockerListShell";
import { LockerClipsGrid } from "../components/locker/LockerClipsGrid";
import { LockerBrandFooter } from "../components/locker/LockerBrandFooter";
import { LockerRegionLabel } from "../components/locker/LockerRegionLabel";
import { PlanNudgeCard } from "../../plans/components/PlanNudgeCard";
import { useUploadBlocked } from "../../plans/uploadBlockedStore";
import { PlanSummaryCard } from "../../plans/components/PlanSummaryCard";
import { LockerViewerModal, type LockerViewerMode, type LockerViewerPlaylistItem } from "../components/locker/LockerViewerModal";
import { ClipUploadModal } from "../components/locker/ClipUploadModal";
import { ClipEditSheet } from "../components/locker/ClipEditSheet";
import { LibrarySubmissionSheet } from "../../clips/components/LibrarySubmissionSheet";
import { ClipShareFriendsModal } from "../../clips/components/ClipShareFriendsModal";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { queryKeys } from "../../../lib/queryKeys";
import { navigateToBookWithClips } from "../../../navigation/navigationRef";
import { dedupeClipsById } from "../../../lib/lists/clipListUtils";
import {
  clipActivityAtMs,
  sortClipsByActivityDesc,
  sortClipsByCreatedAtDesc,
} from "../../clips/sortClipsByCreatedAt";
import { ClipShareInboxBanner } from "../../clips/components/ClipShareInboxBanner";
import { shareClipExternally } from "../../clips/lib/shareClipExternally";
import { SharedClipInfoSheet } from "../../clips/components/SharedClipInfoSheet";
import { useAuth } from "../../auth/context/AuthContext";
import { AccountType } from "../../../constants/accountType";
import { TrainerLockerTraineePanel } from "../components/trainer/TrainerLockerTraineePanel";
import { TrainerReviewHubCard } from "../../verification/softGate/TrainerReviewHubCard";
import { useNavigation, useRoute } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { HomeStackParamList } from "../../../navigation/types";
import { openShellSurface } from "../../../navigation/openShellSurface";
import { Icon } from "@/components/ui";
import {
  clipConvertLabel,
  clipPlaybackIssueText,
  clipPlaybackStatusOf,
  nestedClipGroupsHaveProcessing,
  sharedClipGroupsHaveProcessing,
} from "../../calling/clipSyncUtils";

type ClipTab = "mine" | "library";

function isSharedClip(clip: Record<string, unknown>): boolean {
  return !!(clip.shared_from_user_id ?? (clip as any).sharedFromUserId);
}

function flattenNestedGroups(groups: NestedCategoryGroup[]): LockerClip[] {
  return sortClipsByCreatedAtDesc(
    groups.flatMap((group) =>
      group.subcategories.flatMap((sub) => dedupeClipsById(sub.clips))
    ) as LockerClip[]
  );
}

function clipToPlaylistItem(
  clip: Record<string, unknown>,
  t: (key: string, opts?: Record<string, unknown>) => string
): LockerViewerPlaylistItem | null {
  if (clipPlaybackStatusOf(clip) !== "ready") return null;
  const uri = getClipPlaybackUrl(clip);
  if (!uri) return null;
  const sharer = clip.sharer as Record<string, unknown> | undefined;
  const sharerName = sharer?.fullname ?? sharer?.fullName ?? clip.shared_by_name ?? null;
  const clipId = String(clip._id ?? "");
  const isSharedCopy = isSharedClip(clip);
  return {
    uri,
    title: String(clip?.title ?? clip?.file_name ?? t("locker.clipDefault")),
    mode: "video",
    sharedBy: sharerName ? String(sharerName) : undefined,
    clipId: clipId || undefined,
    canRemove: isSharedCopy && !!clipId,
  };
}

function CategorySection({
  title,
  count,
  children,
  defaultOpen,
}: {
  title: string;
  count: number;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const c = useThemeColors();
  const [open, setOpen] = useState(defaultOpen === true);
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      section: {
        marginBottom: space.sm,
      },
      sectionHead: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingVertical: 8,
        minHeight: 44,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: palette.border,
      },
      sectionTitle: {
        flex: 1,
        ...typography.bodyMdStrong,
        color: palette.text,
      },
      trailing: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
      },
      count: {
        ...typography.caption,
        color: palette.textMuted,
        fontVariant: ["tabular-nums"],
      },
      sectionBody: { paddingTop: space.sm, paddingBottom: space.xs },
    })
  );

  return (
    <View style={styles.section}>
      <Pressable
        style={({ pressed }) => [styles.sectionHead, pressed && { opacity: 0.88 }]}
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <Text style={styles.sectionTitle} numberOfLines={1}>
          {title}
        </Text>
        <View style={styles.trailing}>
          <Text style={styles.count}>{count}</Text>
          <Icon name={open ? "chevron-up" : "chevron-down"} size={18} color={c.textMuted} />
        </View>
      </Pressable>
      {open ? <View style={styles.sectionBody}>{children}</View> : null}
    </View>
  );
}

function NestedTaxonomySections({
  groups,
  renderClips,
  uncategorizedLabel,
}: {
  groups: NestedCategoryGroup[];
  renderClips: (clips: LockerClip[], keyPrefix: string) => React.ReactNode;
  uncategorizedLabel: string;
}) {
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      nestedTitle: {
        ...typography.captionStrong,
        color: palette.textMuted,
        marginBottom: 8,
      },
      nestedBlock: { marginBottom: space.md },
    })
  );

  if (groups.length === 0) return null;

  const orderedGroups = [...groups].sort((a, b) => {
    const newest = (g: NestedCategoryGroup) =>
      Math.max(
        0,
        ...g.subcategories.flatMap((s) =>
          s.clips.map((c) => {
            const raw = c.createdAt;
            const t = raw ? new Date(String(raw)).getTime() : 0;
            return Number.isFinite(t) ? t : 0;
          })
        )
      );
    const diff = newest(b) - newest(a);
    if (diff !== 0) return diff;
    return String(a.categoryName).localeCompare(String(b.categoryName));
  });

  return (
    <>
      {orderedGroups.map((cat, ci) => {
        const catTitle = cat.categoryName || uncategorizedLabel;
        const totalClips = cat.subcategories.reduce((n, s) => n + s.clips.length, 0);
        return (
          <CategorySection
            key={`cat-${cat.categoryId ?? ci}`}
            title={catTitle}
            count={totalClips}
            defaultOpen={ci === 0}
          >
            {(() => {
              const filled = cat.subcategories
                .map((sub, si) => ({
                  sub,
                  si,
                  clips: sortClipsByCreatedAtDesc(
                    dedupeClipsById(sub.clips) as LockerClip[]
                  ) as LockerClip[],
                }))
                .filter((row) => row.clips.length > 0);
              const showSubLabels = filled.length > 1;
              return filled.map(({ sub, si, clips }) => (
                <View key={`sub-${sub.subcategoryId ?? si}`} style={styles.nestedBlock}>
                  {showSubLabels ? (
                    <Text style={styles.nestedTitle}>{sub.subcategoryName}</Text>
                  ) : null}
                  {renderClips(clips, `clip-${ci}-${si}`)}
                </View>
              ));
            })()}
          </CategorySection>
        );
      })}
    </>
  );
}

function libraryStatusChip(status: string, t: (k: string) => string): string | null {
  switch (status) {
    case "submitted":
      return t("locker.libraryStatusSubmitted");
    case "under_review":
      return t("locker.libraryStatusUnderReview");
    case "accepted":
      return t("locker.libraryStatusAccepted");
    case "rejected":
      return t("locker.libraryStatusRejected");
    default:
      return null;
  }
}

export function ClipsScreen() {
  const { t } = useAppTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<HomeStackParamList>>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const dispatch = useAppDispatch();
  const c = useThemeColors();
  const { accountType, user } = useAuth();
  const uploadBlocked = useUploadBlocked(user && (user as { _id?: unknown })._id ? String((user as { _id?: unknown })._id) : null);
  const isTrainer = accountType === AccountType.TRAINER;
  const isTrainee = accountType === AccountType.TRAINEE;

  // "Book" on a video: refresh the booking clip list so the pre-selected clip resolves, then open the trainer listing.
  const handleBookClip = useCallback(
    (clipId: string) => {
      if (!clipId) return;
      void queryClient.invalidateQueries({ queryKey: queryKeys.instant.wizardClips });
      navigateToBookWithClips([clipId]);
    },
    [queryClient]
  );
  const myUserId = String((user as Record<string, unknown> | null)?._id ?? "");
  const profileCategory = String((user as Record<string, unknown> | null)?.category ?? "");
  const [editClip, setEditClip] = useState<LockerClip | null>(null);
  const [removingClipId, setRemovingClipId] = useState<string | null>(null);
  const [tab, setTab] = useState<ClipTab>("mine");
  const [uploadVisible, setUploadVisible] = useState(false);
  const kickedTranscode = useRef(new Set<string>());

  useEffect(() => {
    if (route.params?.triggerUpload) {
      setUploadVisible(true);
      navigation.setParams({ triggerUpload: undefined } as any);
    }
  }, [route.params?.triggerUpload]);
  const [shareMode, setShareMode] = useState(false);
  const [selectedClipIds, setSelectedClipIds] = useState<Record<string, boolean>>({});
  const [shareModalVisible, setShareModalVisible] = useState(false);
  const [friendShareClipIds, setFriendShareClipIds] = useState<string[]>([]);
  const [librarySheetClip, setLibrarySheetClip] = useState<LockerClip | null>(null);
  const [sharedInfoClip, setSharedInfoClip] = useState<LockerClip | null>(null);
  const [selectedTraineeId, setSelectedTraineeId] = useState<string | null>(null);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [viewer, setViewer] = useState<{
    uri: string;
    title: string;
    mode: LockerViewerMode;
    sharedBy?: string;
    clipId?: string;
    canRemove?: boolean;
    clip?: LockerClip;
  } | null>(null);

  const { scheme } = useTheme();
  const isDark = scheme === "dark";
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      toolbarRoot: { gap: space.smd, paddingTop: space.sm },
      segmentFlush: { marginHorizontal: 0 },
      headerRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
      headerText: { flex: 1, minWidth: 0 },
      headerTitle: { ...typography.titleMd, color: palette.textHeading },
      headerCount: { ...typography.caption, color: palette.textMuted, marginTop: 1 },
      headerActions: { flexDirection: "row", alignItems: "center", gap: space.sm },
      iconBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.surfaceElevated,
        alignItems: "center",
        justifyContent: "center",
      },
      iconBtnOn: { backgroundColor: palette.brandSubtle, borderColor: palette.brandNavy },
      uploadBtn: {
        minHeight: 40,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: space.xs,
        paddingHorizontal: space.md,
        borderRadius: radii.pill,
        backgroundColor: palette.brandNavy,
      },
      uploadBtnText: { ...typography.labelStrong, color: palette.brandTextOn },
      segment: {
        flexDirection: "row",
        padding: 4,
        borderRadius: radii.md,
        backgroundColor: palette.surfaceMuted,
        gap: 4,
      },
      segBtn: {
        paddingVertical: 8,
        paddingHorizontal: 12,
        borderRadius: radii.sm,
        alignItems: "center",
        justifyContent: "center",
        minWidth: 88,
        minHeight: 44,
      },
      segBtnOn: {
        backgroundColor: palette.surfaceElevated,
        ...themedShadow("sm", isDark),
      },
      segLabel: { ...typography.label, color: palette.textMuted, fontSize: 12 },
      segLabelOn: { color: palette.brandNavy, fontWeight: "700" },
      uploadFab: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: palette.brandNavy,
        alignItems: "center",
        justifyContent: "center",
      },
      // Square tile — match web ClipThumbnailCard
      tile: { marginBottom: 2 },
      tilePressed: { opacity: 0.88 },
      thumbFrame: {
        borderWidth: 3,
        borderColor: palette.brandNavy,
        borderRadius: radii.md,
        overflow: "hidden",
        backgroundColor: palette.surfaceMuted,
        position: "relative",
      },
      thumbFrameSelected: {
        borderColor: palette.brandAccent,
      },
      processingOverlay: {
        ...StyleSheet.absoluteFill,
        alignItems: "center",
        justifyContent: "center",
        padding: 6,
        backgroundColor: "rgba(0,0,0,0.45)",
      },
      processingOverlayText: {
        color: palette.brandTextOn,
        ...typography.micro,
        textAlign: "center",
      },
      sharedBadge: {
        position: "absolute",
        top: 6,
        left: 6,
        width: 20,
        height: 20,
        borderRadius: 10,
        backgroundColor: palette.brandNavy,
        alignItems: "center",
        justifyContent: "center",
      },
      selectBadge: {
        position: "absolute",
        top: 6,
        right: 6,
        width: 22,
        height: 22,
        borderRadius: 11,
        borderWidth: 2,
        borderColor: "#fff",
        backgroundColor: "rgba(0,0,0,0.35)",
        alignItems: "center",
        justifyContent: "center",
      },
      selectBadgeOn: {
        backgroundColor: palette.brandNavy,
        borderColor: palette.brandNavy,
      },
      tileCaption: {
        ...typography.captionStrong,
        color: palette.text,
        marginTop: 4,
        lineHeight: 15,
      },
      libChip: {
        alignSelf: "flex-start",
        marginTop: 2,
        paddingHorizontal: 5,
        paddingVertical: 1,
        borderRadius: radii.pill,
        backgroundColor: palette.brandSubtle,
      },
      libChipText: { ...typography.nano, color: palette.brandNavy },
      shareBar: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginBottom: space.sm,
        paddingHorizontal: space.sm,
        paddingVertical: space.sm,
        borderRadius: radii.md,
        backgroundColor: palette.surfaceMuted,
        borderWidth: 1,
        borderColor: palette.border,
      },
      shareBarText: { flex: 1, ...typography.caption, color: palette.textMuted },
      shareBtn: {
        paddingHorizontal: 10,
        paddingVertical: 8,
        borderRadius: radii.md,
        backgroundColor: palette.brandNavy,
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
      },
      deleteBtn: {
        backgroundColor: palette.danger,
      },
      shareBtnText: { color: palette.brandTextOn, ...typography.labelStrong },
      shareModeBtn: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: palette.surfaceElevated,
        borderWidth: 1,
        borderColor: palette.border,
        alignItems: "center",
        justifyContent: "center",
      },
      shareModeBtnOn: {
        backgroundColor: palette.brandSubtle,
        borderColor: palette.brandNavy,
      },
      sectionHeading: {
        marginTop: space.sm,
        marginBottom: space.xs,
      },
    })
  );

  const selectedIds = useMemo(
    () => Object.keys(selectedClipIds).filter((id) => selectedClipIds[id]),
    [selectedClipIds]
  );

  const toggleClipSelect = useCallback((id: string) => {
    setSelectedClipIds((s) => ({ ...s, [id]: !s[id] }));
  }, []);

  const exitShareMode = useCallback(() => {
    setShareMode(false);
    setSelectedClipIds({});
  }, []);

  useEffect(() => {
    if (tab !== "mine") exitShareMode();
  }, [tab, exitShareMode]);

  const myQ = useQuery({
    queryKey: queryKeys.locker.myClips,
    queryFn: () => postMyClipsGrouped({}),
    enabled: tab === "mine",
    staleTime: 30_000,
    refetchInterval: (query) =>
      nestedClipGroupsHaveProcessing(query.state.data ?? []) ? 4000 : false,
  });

  const sharedQ = useQuery({
    queryKey: queryKeys.locker.sharedClips,
    queryFn: () => postSharedClipsGrouped(),
    enabled: tab === "mine",
    staleTime: 30_000,
    refetchInterval: (query) =>
      sharedClipGroupsHaveProcessing(query.state.data ?? []) ? 4000 : false,
  });

  const libraryQ = useQuery({
    queryKey: queryKeys.locker.libraryClips,
    queryFn: () => postLibraryClipsGrouped(),
    // Warm the library once My clips has landed so the tab opens instantly.
    enabled: isTrainer && (tab === "library" || myQ.isSuccess),
    staleTime: 30_000,
  });

  useEffect(() => {
    if (!isTrainer && tab === "library") setTab("mine");
  }, [isTrainer, tab]);

  const active =
    tab === "library"
      ? libraryQ
      : {
          ...myQ,
          isLoading: myQ.isLoading || sharedQ.isLoading,
          isError: myQ.isError || sharedQ.isError,
          error: myQ.error ?? sharedQ.error,
          isRefetching: myQ.isRefetching || sharedQ.isRefetching,
          refetch: () => Promise.all([myQ.refetch(), sharedQ.refetch()]),
        };

  const onRefresh = useCallback(() => {
    if (tab === "mine") {
      void myQ.refetch();
      void sharedQ.refetch();
    } else {
      void libraryQ.refetch();
    }
    if (isTrainer && tab === "mine") {
      void queryClient.refetchQueries({ queryKey: queryKeys.presence.recentTrainees });
      void queryClient.refetchQueries({ queryKey: queryKeys.trainerRole.recentTraineeClips });
    }
  }, [tab, myQ, sharedQ, libraryQ, isTrainer, queryClient]);

  const confirmRemoveSharedClip = useCallback(
    (clip: LockerClip) => {
      const clipId = String(clip._id ?? "");
      if (!clipId || removingClipId) return;
      Alert.alert(t("locker.removeSharedClipTitle"), t("locker.removeSharedClipBody"), [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("locker.removeSharedClip"),
          style: "destructive",
          onPress: () => {
            setRemovingClipId(clipId);
            void (async () => {
              try {
                await deleteLockerClip(clipId);
                dispatch(lockerMutated());
                void queryClient.invalidateQueries({ queryKey: queryKeys.locker.sharedClips });
                if (viewer) setViewer(null);
                Alert.alert(t("common.ok"), t("locker.removeSharedClipDone"));
              } catch (e) {
                Alert.alert(
                  t("common.error"),
                  getApiErrorMessage(e, t("locker.removeSharedClipFailed"))
                );
              } finally {
                setRemovingClipId(null);
              }
            })();
          },
        },
      ]);
    },
    [t, removingClipId, dispatch, queryClient, viewer]
  );

  const openClip = (clip: Record<string, unknown>) => {
    const playbackStatus = clipPlaybackStatusOf(clip);
    if (playbackStatus !== "ready") {
      const issue = clipPlaybackIssueText(clip);
      Alert.alert(issue.title, issue.message);
      return;
    }
    const uri = getClipPlaybackUrl(clip);
    if (!uri) {
      const issue = clipPlaybackIssueText(clip);
      Alert.alert(issue.title, issue.message);
      return;
    }
    const sharer = clip.sharer as Record<string, unknown> | undefined;
    const sharerName =
      sharer?.fullname ?? sharer?.fullName ?? clip.shared_by_name ?? null;
    const clipId = String(clip._id ?? "");
    const isSharedCopy = isSharedClip(clip);
    const idx = tabPlaylist.findIndex((row) => String(row._id ?? "") === clipId);
    setViewerIndex(idx >= 0 ? idx : 0);
    setViewer({
      uri,
      title: String(clip?.title ?? clip?.file_name ?? t("locker.clipDefault")),
      mode: "video",
      sharedBy: sharerName ? String(sharerName) : undefined,
      clipId: clipId || undefined,
      canRemove: isSharedCopy && !!clipId,
      clip: clip as LockerClip,
    });
  };

  const myGroups = (myQ.data ?? []) as NestedCategoryGroup[];
  const sharedGroups = (sharedQ.data ?? []) as SharedClipsGroup[];
  const libraryGroups = (libraryQ.data ?? []) as NestedCategoryGroup[];

  const orderedSharedGroups = useMemo(() => {
    return sharedGroups
      .map((group) => ({
        ...group,
        clips: sortClipsByActivityDesc(dedupeClipsById(group.clips)),
      }))
      .sort((a, b) => {
        const newest = (group: SharedClipsGroup) =>
          Math.max(...group.clips.map((clip) => clipActivityAtMs(clip)), 0);
        return newest(b) - newest(a);
      });
  }, [sharedGroups]);

  const sharedClipsFlat = useMemo(() => {
    const all = orderedSharedGroups.flatMap((grp) => grp.clips);
    return dedupeClipsById(all);
  }, [orderedSharedGroups]);

  const myClipCount = useMemo(
    () => sharedClipsFlat.length + flattenNestedGroups(myGroups).length,
    [sharedClipsFlat, myGroups]
  );

  useEffect(() => {
    if (tab !== "mine") return;
    const ids = [...flattenNestedGroups(myGroups), ...sharedClipsFlat]
      .filter((c) => clipPlaybackStatusOf(c) === "processing")
      .map((c) => String(c._id ?? ""))
      .filter((id) => id && !kickedTranscode.current.has(id));
    if (!ids.length) return;
    ids.forEach((id) => kickedTranscode.current.add(id));
    void enqueueClipTranscode(ids).catch(() => {});
  }, [tab, myGroups, sharedClipsFlat]);

  // The server drops clips whose conversion failed from the locker; tell the uploader why one vanished.
  const processingIds = useRef(new Set<string>());
  useEffect(() => {
    if (tab !== "mine" || !myQ.data) return;
    const all = [...flattenNestedGroups(myGroups), ...sharedClipsFlat];
    const present = new Set(all.map((c) => String(c._id ?? "")));
    const dropped = [...processingIds.current].filter((id) => !present.has(id));
    processingIds.current = new Set(
      all
        .filter((c) => clipPlaybackStatusOf(c) === "processing")
        .map((c) => String(c._id ?? ""))
        .filter(Boolean)
    );
    if (dropped.length) {
      Alert.alert(
        t("locker.conversionFailedTitle", { defaultValue: "Video couldn't be added" }),
        t("locker.conversionFailedBody", {
          defaultValue:
            "A video could not be converted for playback, so it wasn't added to your locker. Export it as MP4 (H.264) and upload again.",
        })
      );
    }
  }, [tab, myQ.data, myGroups, sharedClipsFlat, t]);

  const libraryClipCount = useMemo(
    () => flattenNestedGroups(libraryGroups).length,
    [libraryGroups]
  );

  const toolbar = useMemo(() => {
    const onLibrary = tab === "library";
    const total = onLibrary ? libraryClipCount : myClipCount;
    return (
      <View style={styles.toolbarRoot}>
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {onLibrary ? t("locker.netqwixLibrary") : t("locker.myClips")}
            </Text>
            <Text style={styles.headerCount} numberOfLines={1}>
              {t("locker.videoCount", {
                count: total,
                defaultValue: total === 1 ? "{{count}} video" : "{{count}} videos",
              })}
            </Text>
          </View>
          {!onLibrary ? (
            <View style={styles.headerActions}>
              {isTrainer ? (
                <PressableScale
                  style={styles.iconBtn}
                  onPress={() => openShellSurface(navigation, { surfaceId: "clipSubmissions" })}
                  accessibilityRole="button"
                  accessibilityLabel={t("locker.librarySubmissionsA11y", {
                    defaultValue: "Library submissions",
                  })}
                >
                  <Icon name="document-text-outline" size={20} color={c.brandNavy} />
                </PressableScale>
              ) : null}
              <PressableScale
                style={[styles.iconBtn, shareMode && styles.iconBtnOn]}
                onPress={() => {
                  if (shareMode) exitShareMode();
                  else setShareMode(true);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: shareMode }}
                accessibilityLabel={shareMode ? t("locker.shareModeDone") : t("locker.shareMode")}
              >
                <Icon
                  name={shareMode ? "close" : "share-social-outline"}
                  size={20}
                  color={c.brandNavy}
                />
              </PressableScale>
              <PressableScale
                style={styles.uploadBtn}
                onPress={() => setUploadVisible(true)}
                accessibilityRole="button"
                accessibilityLabel={t("locker.uploadClip")}
              >
                <Icon name="cloud-upload-outline" size={18} color={c.brandTextOn} />
                <Text style={styles.uploadBtnText} numberOfLines={1}>
                  {t("locker.upload", { defaultValue: "Upload" })}
                </Text>
              </PressableScale>
            </View>
          ) : null}
        </View>
        {isTrainer ? (
          <SegmentedControl<"mine" | "library">
            style={styles.segmentFlush}
            options={[
              { key: "mine", label: t("locker.myClips"), badge: myClipCount },
              { key: "library", label: t("locker.netqwixLibrary"), badge: libraryClipCount },
            ]}
            value={tab}
            onChange={(key) => setTab(key)}
          />
        ) : null}
      </View>
    );
  }, [tab, styles, c, t, shareMode, exitShareMode, isTrainer, navigation, myClipCount, libraryClipCount]);

  const showClipActions = useCallback(
    (
      clip: LockerClip,
      opts?: { showLibraryActions?: boolean; showRemoveAction?: boolean }
    ) => {
      const isSharedCopy = isSharedClip(clip as Record<string, unknown>);
      const sub = clip.librarySubmission;
      const canRequestLibrary =
        opts?.showLibraryActions &&
        isTrainer &&
        !isSharedCopy &&
        (!sub || sub.status === "rejected") &&
        sub?.status !== "accepted";
      const showSharedInfo = tab === "mine" && isSharedCopy;
      const clipId = String(clip._id ?? "");

      const buttons: {
        text: string;
        style?: "cancel" | "destructive" | "default";
        onPress?: () => void;
      }[] = [{ text: t("common.cancel"), style: "cancel" }];

      buttons.unshift({
        text: t("locker.playClip", { defaultValue: "Play" }),
        onPress: () => openClip(clip),
      });

      if (showSharedInfo) {
        buttons.splice(1, 0, {
          text: t("locker.sharedClipInfoA11y", { defaultValue: "Shared clip info" }),
          onPress: () => setSharedInfoClip(clip),
        });
      }
      if (opts?.showRemoveAction && clipId) {
        buttons.splice(1, 0, {
          text: t("locker.removeSharedClip"),
          style: "destructive",
          onPress: () => confirmRemoveSharedClip(clip),
        });
      } else if (canRequestLibrary) {
        buttons.splice(1, 0, {
          text: t("locker.submitToLibrary", { defaultValue: "Submit to library" }),
          onPress: () => setLibrarySheetClip(clip),
        });
      }

      if (buttons.length <= 2) {
        openClip(clip);
        return;
      }
      Alert.alert(
        String(clip.title ?? clip.file_name ?? t("locker.clipDefault")),
        undefined,
        buttons
      );
    },
    [confirmRemoveSharedClip, isTrainer, openClip, t, tab]
  );

  const renderClipsGrid = useCallback(
    (
      clips: LockerClip[],
      keyPrefix: string,
      opts?: { showLibraryActions?: boolean; showRemoveAction?: boolean }
    ) => (
      <LockerClipsGrid
        items={clips}
        keyExtractor={(clip, i) => `${keyPrefix}-${String(clip._id ?? i)}`}
        renderItem={(clip, index, cellSize) => {
          const isSharedCopy = isSharedClip(clip as Record<string, unknown>);
          const sub = clip.librarySubmission;
          const statusText = sub?.status ? libraryStatusChip(sub.status, t) : null;
          const clipId = String(clip._id ?? "");
          const canSelectInShareMode = shareMode && tab === "mine" && !!clipId && !isSharedCopy;
          const isSelected = canSelectInShareMode && !!selectedClipIds[clipId];
          const clipTitle = String(clip.title ?? clip.file_name ?? t("locker.clipDefault"));
          const playbackStatus = clipPlaybackStatusOf(clip);
          const playbackChipText =
            playbackStatus === "processing"
              ? clipConvertLabel(clip)
              : playbackStatus === "failed"
                ? t("locker.clipPlaybackFailed", { defaultValue: "Conversion failed" })
                : null;
          const inner = cellSize - 6;

          return (
            <FadeInView index={index} direction="scale">
              <Pressable
                style={({ pressed }) => [styles.tile, pressed && styles.tilePressed]}
                onPress={() => {
                  if (canSelectInShareMode) {
                    toggleClipSelect(clipId);
                    return;
                  }
                  openClip(clip);
                }}
                onLongPress={() => {
                  if (canSelectInShareMode) {
                    toggleClipSelect(clipId);
                    return;
                  }
                  if (shareMode) return;
                  showClipActions(clip, opts);
                }}
                accessibilityRole={canSelectInShareMode ? "checkbox" : "button"}
                accessibilityState={canSelectInShareMode ? { checked: isSelected } : undefined}
                accessibilityLabel={t("locker.playClipA11y", {
                  title: clipTitle,
                  defaultValue: "Play {{title}}",
                })}
              >
                <View
                  style={[
                    styles.thumbFrame,
                    { width: cellSize, height: cellSize },
                    isSelected && styles.thumbFrameSelected,
                  ]}
                >
                  <ClipThumbnailImage
                    clip={clip}
                    width={inner}
                    height={inner}
                    borderRadius={radii.md - 2}
                    resizeMode="cover"
                    accessibilityLabel={clipTitle}
                  />
                  {isSharedCopy ? (
                    <View style={styles.sharedBadge}>
                      <Icon name="people" size={11} color={c.brandTextOn} />
                    </View>
                  ) : null}
                  {canSelectInShareMode ? (
                    <View style={[styles.selectBadge, isSelected && styles.selectBadgeOn]}>
                      {isSelected ? (
                        <Icon name="checkmark" size={12} color={c.brandTextOn} />
                      ) : null}
                    </View>
                  ) : null}
                  {playbackChipText ? (
                    <View style={styles.processingOverlay} pointerEvents="none">
                      <Text style={styles.processingOverlayText}>{playbackChipText}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.tileCaption} numberOfLines={2}>
                  {clipTitle}
                </Text>
                {statusText ? (
                  <View style={styles.libChip}>
                    <Text style={styles.libChipText}>{statusText}</Text>
                  </View>
                ) : null}
              </Pressable>
            </FadeInView>
          );
        }}
      />
    ),
    [
      c.brandTextOn,
      openClip,
      selectedClipIds,
      shareMode,
      showClipActions,
      styles,
      t,
      tab,
      toggleClipSelect,
    ]
  );

  const tabPlaylist = useMemo(() => {
    if (tab === "mine") {
      return [...sharedClipsFlat, ...flattenNestedGroups(myGroups)];
    }
    if (tab === "library") return flattenNestedGroups(libraryGroups);
    return [];
  }, [tab, myGroups, libraryGroups, sharedClipsFlat]);

  const viewerPlaylist = useMemo(
    () =>
      tabPlaylist
        .map((clip) => clipToPlaylistItem(clip as Record<string, unknown>, t))
        .filter((item): item is LockerViewerPlaylistItem => item != null),
    [tabPlaylist, t]
  );

  /** The clip on screen (swiping the playlist changes it), only if it is mine and not a shared copy. */
  const viewerClip = ((tabPlaylist[viewerIndex] as LockerClip | undefined) ?? viewer?.clip) as
    | LockerClip
    | undefined;
  const viewerEditable =
    viewerClip &&
    !!myUserId &&
    !isSharedClip(viewerClip) &&
    String(viewerClip.user_id ?? "") === myUserId
      ? viewerClip
      : null;

  const editSheet = (
      <ClipEditSheet
        visible={!!editClip}
        clip={editClip}
        isTrainer={isTrainer}
        profileCategory={profileCategory}
        onClose={() => setEditClip(null)}
        onSaved={(updated) => {
          setEditClip(null);
          setViewer((prev) =>
            prev
              ? {
                  ...prev,
                  title: String(updated.title ?? prev.title),
                  clip: { ...(prev.clip ?? {}), ...updated } as LockerClip,
                }
              : prev
          );
          dispatch(lockerMutated());
          void queryClient.invalidateQueries({ queryKey: queryKeys.locker.myClips });
        }}
      />
  );

  return (
    <>
      <LockerListShell
        loading={active.isLoading}
        isError={active.isError}
        error={active.error}
        onRetry={() => void active.refetch()}
        refreshing={active.isRefetching}
        onRefresh={onRefresh}
        toolbar={toolbar}
        applyTopSafeArea={false}
        renderSkeletonRow={() => <ClipSectionSkeleton rows={3} />}
        listFooter={<LockerBrandFooter />}
      >
        {isTrainee || isTrainer ? <PlanSummaryCard compact /> : null}
        <PlanNudgeCard surface="locker" hideMeter blocked={uploadBlocked} />
        <TrainerReviewHubCard />
        {tab === "mine" && shareMode ? (
          <View style={styles.shareBar}>
            <Text style={styles.shareBarText}>
              {selectedIds.length > 0
                ? t("locker.shareSelectedCount", { count: selectedIds.length })
                : t("locker.shareModeHint")}
            </Text>
            <Pressable
              style={[styles.shareBtn, selectedIds.length === 0 && { opacity: 0.45 }]}
              disabled={selectedIds.length === 0}
              onPress={() => setShareModalVisible(true)}
            >
              <Icon name="share-social-outline" size={14} color={c.brandTextOn} />
              <Text style={styles.shareBtnText}>
                {t("locker.shareMode")}
              </Text>
            </Pressable>
            <Pressable
              style={[styles.shareBtn, styles.deleteBtn, selectedIds.length === 0 && { opacity: 0.45 }]}
              disabled={selectedIds.length === 0}
              onPress={() => {
                Alert.alert(
                  t("locker.deleteClipsTitle"),
                  t("locker.deleteClipsBody", { count: selectedIds.length }),
                  [
                    { text: t("common.cancel"), style: "cancel" },
                    {
                      text: t("locker.deleteClipsConfirm"),
                      style: "destructive",
                      onPress: async () => {
                        for (const id of selectedIds) {
                          try {
                            await deleteLockerClip(id);
                          } catch { /* skip failed deletions */ }
                        }
                        void queryClient.invalidateQueries({ queryKey: queryKeys.locker.myClips });
                        exitShareMode();
                      },
                    },
                  ]
                );
              }}
            >
              <Icon name="trash-outline" size={14} color={c.brandTextOn} />
              <Text style={styles.shareBtnText}>{t("locker.deleteClipsConfirm")}</Text>
            </Pressable>
          </View>
        ) : null}

        {tab === "mine" && (
          <>
            {isTrainer ? (
              <TrainerLockerTraineePanel
                selectedTraineeId={selectedTraineeId}
                onSelectTrainee={(trainee) =>
                  setSelectedTraineeId(trainee ? String(trainee._id ?? "") || null : null)
                }
                renderClips={(clips, keyPrefix) => renderClipsGrid(clips, keyPrefix)}
              />
            ) : null}

            <ClipShareInboxBanner
              onAccepted={() => {
                void sharedQ.refetch();
              }}
            />

            {orderedSharedGroups.length > 0 ? (
              <View>
                <LockerRegionLabel label={t("locker.regionShared", { defaultValue: "Shared with you" })} />
                {orderedSharedGroups.map((group, index) => (
                  <CategorySection
                    key={`shared-${group.sharerId ?? index}`}
                    title={group.sharerName || t("locker.sharedWithYou")}
                    count={group.clips.length}
                    defaultOpen={index === 0}
                  >
                    {renderClipsGrid(group.clips, `shared-${index}`, {
                      showRemoveAction: true,
                    })}
                  </CategorySection>
                ))}
              </View>
            ) : null}

            {myGroups.length > 0 ? (
              <>
                {sharedClipsFlat.length > 0 ? (
                  <View style={styles.sectionHeading}>
                    <LockerRegionLabel
                      label={t("locker.regionUploads", { defaultValue: "Uploads" })}
                    />
                  </View>
                ) : null}
                <NestedTaxonomySections
                  groups={myGroups}
                  uncategorizedLabel={t("locker.uncategorized")}
                  renderClips={(clips, keyPrefix) =>
                    renderClipsGrid(clips, keyPrefix, { showLibraryActions: isTrainer })
                  }
                />
              </>
            ) : sharedClipsFlat.length === 0 ? (
              <EmptyState
                icon="film-outline"
                title={t("locker.noClips")}
                description={t("locker.noClipsDescription")}
                actionLabel={t("locker.uploadClip")}
                onAction={() => setUploadVisible(true)}
              />
            ) : null}
          </>
        )}

        {tab === "library" && isTrainer && (
          <>
            {libraryGroups.length === 0 ? (
              <EmptyState
                icon="library-outline"
                title={t("locker.noLibraryClips")}
                description={t("locker.noLibraryClipsDescription")}
              />
            ) : (
              <NestedTaxonomySections
                groups={libraryGroups}
                uncategorizedLabel={t("locker.uncategorized")}
                renderClips={(clips, keyPrefix) => renderClipsGrid(clips, keyPrefix)}
              />
            )}
          </>
        )}
      </LockerListShell>

      <LockerViewerModal
        overlay={viewer ? editSheet : null}
        visible={!!viewer}
        onClose={() => setViewer(null)}
        uri={viewer?.uri ?? ""}
        title={viewer?.title}
        mode={viewer?.mode ?? "video"}
        sharedBy={viewer?.sharedBy}
        clipId={viewer?.clipId}
        playlist={viewerPlaylist}
        initialIndex={viewerIndex}
        onIndexChange={setViewerIndex}
        onShareFriends={
          viewer?.clipId && !viewer.canRemove
            ? () => {
                const clipId = viewer.clipId!;
                setViewer(null);
                setFriendShareClipIds([clipId]);
                setShareModalVisible(true);
              }
            : undefined
        }
        shareFriendsAccessibilityLabel={t("locker.shareToFriends", {
          defaultValue: "Share with NetQwix friends",
        })}
        onShareExternal={
          viewer
            ? () => {
                Alert.alert(
                  t("locker.shareExternalTitle", { defaultValue: "Share link" }),
                  t("locker.shareExternalBody", {
                    defaultValue: "Share this clip outside NetQwix?",
                  }),
                  [
                    { text: t("common.cancel"), style: "cancel" },
                    {
                      text: t("locker.shareTabLink", { defaultValue: "Share link" }),
                      onPress: () => {
                        void shareClipExternally({
                          title: viewer.title,
                          clipId: viewer.clipId,
                          playbackUrl: viewer.uri,
                          t,
                        });
                      },
                    },
                  ]
                );
              }
            : undefined
        }
        shareAccessibilityLabel={t("locker.shareExternal")}
        onBook={
          isTrainee && viewer?.clipId && viewer.mode !== "pdf"
            ? (activeId?: string) => {
                const id = activeId ?? viewer.clipId!;
                setViewer(null);
                handleBookClip(id);
              }
            : undefined
        }
        bookLabel={t("locker.bookWithVideoCta", { defaultValue: "Book a lesson with this video" })}
        onEdit={
          viewer && tab === "mine" && viewerEditable
            ? () => setEditClip(viewerEditable)
            : undefined
        }
        editAccessibilityLabel={t("locker.editClipA11y", { defaultValue: "Edit video" })}
        onDeleteClip={
          viewer?.clipId && tab === "mine" && !viewer.canRemove
            ? async (activeClipId?: string) => {
                const cId = activeClipId ?? viewer.clipId!;
                try {
                  await deleteLockerClip(cId);
                  void queryClient.invalidateQueries({ queryKey: queryKeys.locker.myClips });
                  setViewer(null);
                  Alert.alert(
                    t("locker.deletedTitle", { defaultValue: "Deleted" }),
                    t("locker.deletedBody", { defaultValue: "Clip removed from your locker." })
                  );
                } catch {
                  Alert.alert(
                    t("common.error"),
                    t("locker.deleteFailed", { defaultValue: "Could not delete the clip." })
                  );
                }
              }
            : undefined
        }
        deleteAccessibilityLabel={t("locker.deleteClipA11y")}
        onRemoveFromLocker={
          viewer?.canRemove && viewer.clipId
            ? () => confirmRemoveSharedClip({ _id: viewer.clipId } as LockerClip)
            : undefined
        }
        removeBusy={!!viewer?.clipId && removingClipId === viewer.clipId}
        removeAccessibilityLabel={t("locker.removeSharedClip")}
      />

      {!viewer ? editSheet : null}

      <ClipUploadModal
        visible={uploadVisible}
        onClose={() => setUploadVisible(false)}
        onUploaded={() => {
          void queryClient.invalidateQueries({ queryKey: queryKeys.locker.myClips });
          void queryClient.invalidateQueries({ queryKey: queryKeys.instant.lessonClipsAll });
        }}
      />

      <ClipShareFriendsModal
        visible={shareModalVisible}
        clipIds={friendShareClipIds.length > 0 ? friendShareClipIds : selectedIds}
        onClose={() => {
          setShareModalVisible(false);
          setFriendShareClipIds([]);
        }}
        onSent={() => {
          exitShareMode();
          setFriendShareClipIds([]);
          void queryClient.invalidateQueries({ queryKey: queryKeys.locker.sharedClips });
        }}
      />

      <LibrarySubmissionSheet
        visible={!!librarySheetClip}
        clip={librarySheetClip}
        onClose={() => setLibrarySheetClip(null)}
        onSubmitted={() => {
          void queryClient.invalidateQueries({ queryKey: queryKeys.locker.myClips });
        }}
      />

      <SharedClipInfoSheet
        visible={!!sharedInfoClip}
        clip={sharedInfoClip}
        onClose={() => setSharedInfoClip(null)}
      />
    </>
  );
}
