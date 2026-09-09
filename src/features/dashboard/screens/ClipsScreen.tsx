import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipSectionSkeleton, ClipThumbnailImage, EmptyState, Button } from "../../../components/ui";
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
import { LockerBrandFooter } from "../components/locker/LockerBrandFooter";
import { LockerPlanUpgradeStrip } from "../components/locker/LockerPlanUpgradeStrip";
import { LockerViewerModal, type LockerViewerMode, type LockerViewerPlaylistItem } from "../components/locker/LockerViewerModal";
import { ClipUploadModal } from "../components/locker/ClipUploadModal";
import { LibrarySubmissionSheet } from "../../clips/components/LibrarySubmissionSheet";
import { ClipShareFriendsModal } from "../../clips/components/ClipShareFriendsModal";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { queryKeys } from "../../../lib/queryKeys";
import { dedupeClipsById } from "../../../lib/lists/clipListUtils";
import { sortClipsByCreatedAtDesc } from "../../clips/sortClipsByCreatedAt";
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
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.lg,
        borderWidth: 1,
        borderColor: palette.border,
        overflow: "hidden",
        marginBottom: space.xs,
      },
      sectionHead: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingHorizontal: space.md,
        paddingVertical: 10,
        minHeight: 44,
        backgroundColor: palette.surfaceMuted,
      },
      sectionHeadLeft: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
      sectionIcon: {
        width: 28,
        height: 28,
        borderRadius: radii.sm,
        backgroundColor: palette.brandSubtle,
        alignItems: "center",
        justifyContent: "center",
      },
      sectionTitle: { flex: 1, ...typography.titleSm, color: palette.text },
      countPill: {
        backgroundColor: palette.brandNavy,
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: radii.pill,
      },
      countPillText: { color: palette.brandTextOn, fontSize: 11, fontWeight: "700" },
      sectionBody: { paddingHorizontal: space.sm, paddingTop: space.xs, paddingBottom: space.sm },
      nestedSection: {
        marginTop: space.xs,
        marginLeft: space.sm,
        borderLeftWidth: 2,
        borderLeftColor: palette.border,
        paddingLeft: space.sm,
      },
      nestedTitle: { ...typography.caption, color: palette.textMuted, marginVertical: 6, fontWeight: "600" },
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
        <View style={styles.sectionHeadLeft}>
          <View style={styles.sectionIcon}>
            <Icon name="folder-outline" size={14} color={c.iconPrimary} />
          </View>
          <Text style={styles.sectionTitle} numberOfLines={1}>
            {title}
          </Text>
          <View style={styles.countPill}>
            <Text style={styles.countPillText}>{count}</Text>
          </View>
        </View>
        <Icon name={open ? "chevron-up" : "chevron-down"} size={20} color={c.textMuted} />
      </Pressable>
      {open ? <View style={styles.sectionBody}>{children}</View> : null}
    </View>
  );
}

function NestedTaxonomySections({
  groups,
  renderClipRow,
  uncategorizedLabel,
}: {
  groups: NestedCategoryGroup[];
  renderClipRow: (clip: LockerClip, key: string, index?: number) => React.ReactNode;
  uncategorizedLabel: string;
}) {
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      nestedSection: {
        marginTop: space.xs,
        marginLeft: space.sm,
        borderLeftWidth: 2,
        borderLeftColor: palette.border,
        paddingLeft: space.sm,
      },
      nestedTitle: { ...typography.caption, color: palette.textMuted, marginVertical: 6, fontWeight: "600" },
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
            {cat.subcategories.map((sub, si) => {
              const clips = sortClipsByCreatedAtDesc(
                dedupeClipsById(sub.clips) as LockerClip[]
              ) as LockerClip[];
              if (clips.length === 0) return null;
              return (
                <View key={`sub-${sub.subcategoryId ?? si}`} style={styles.nestedSection}>
                  <Text style={styles.nestedTitle}>{sub.subcategoryName}</Text>
                  {clips.map((clip, clipIdx) =>
                    renderClipRow(clip, `clip-${ci}-${si}-${String(clip._id ?? clipIdx)}`, clipIdx)
                  )}
                </View>
              );
            })}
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
  const { accountType } = useAuth();
  const isTrainer = accountType === AccountType.TRAINER;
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
  } | null>(null);

  const { scheme } = useTheme();
  const isDark = scheme === "dark";
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      toolbarRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
      segmentScroll: { flex: 1, maxHeight: 44 },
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
        minWidth: 88,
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
      clipCard: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        paddingVertical: 10,
        paddingHorizontal: space.sm,
        marginBottom: space.xs,
        borderRadius: radii.md,
        backgroundColor: palette.surfaceElevated,
        borderWidth: 1,
        borderColor: palette.border,
      },
      clipCardPressed: { opacity: 0.92, backgroundColor: palette.surfaceMuted },
      clipCardSelected: {
        borderColor: palette.brandNavy,
        backgroundColor: palette.brandSubtle,
      },
      thumbWrap: {
        width: 72,
        height: 72,
        borderRadius: radii.md,
        overflow: "hidden",
        backgroundColor: palette.surfaceMuted,
        position: "relative",
      },
      playOverlay: {
        ...StyleSheet.absoluteFillObject,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.mediaScrimLight,
      },
      processingOverlay: {
        ...StyleSheet.absoluteFillObject,
        alignItems: "center",
        justifyContent: "flex-end",
        padding: 6,
        backgroundColor: "rgba(0,0,0,0.36)",
      },
      processingOverlayText: {
        color: palette.brandTextOn,
        fontSize: 10,
        fontWeight: "700",
        textAlign: "center",
      },
      sharedBadge: {
        position: "absolute",
        top: 4,
        left: 4,
        width: 18,
        height: 18,
        borderRadius: 9,
        backgroundColor: palette.brandNavy,
        alignItems: "center",
        justifyContent: "center",
      },
      thumbPh: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.brandSubtle,
      },
      clipMeta: { flex: 1, minWidth: 0 },
      clipTitle: { ...typography.bodyMd, fontWeight: "600", color: palette.text },
      clipDate: { ...typography.caption, color: palette.textMuted, marginTop: 2 },
      libChip: {
        alignSelf: "flex-start",
        marginTop: 4,
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: radii.pill,
        backgroundColor: palette.brandSubtle,
      },
      libChipText: { fontSize: 10, fontWeight: "700", color: palette.brandNavy },
      statusChip: {
        alignSelf: "flex-start",
        marginTop: 4,
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: radii.pill,
        backgroundColor: palette.surfaceMuted,
      },
      statusChipText: { fontSize: 10, fontWeight: "700", color: palette.text },
      libAction: { padding: 4 },
      selectMark: {
        width: 22,
        height: 22,
        borderRadius: 11,
        borderWidth: 2,
        borderColor: palette.border,
        alignItems: "center",
        justifyContent: "center",
        marginRight: 4,
      },
      selectMarkOn: { borderColor: palette.brandNavy, backgroundColor: palette.brandSubtle },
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
      shareBtnText: { color: palette.brandTextOn, fontWeight: "700", fontSize: 13 },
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
        ...typography.titleSm,
        color: palette.text,
        fontWeight: "700",
        marginTop: space.sm,
        marginBottom: space.xs,
        paddingHorizontal: space.xs,
      },
      rowActions: {
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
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
    enabled: tab === "library",
    staleTime: 30_000,
  });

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
    void myQ.refetch();
    void sharedQ.refetch();
    void libraryQ.refetch();
    if (isTrainer) {
      void queryClient.refetchQueries({ queryKey: queryKeys.presence.recentTrainees });
      void queryClient.refetchQueries({ queryKey: queryKeys.trainerRole.recentTraineeClips });
    }
  }, [myQ, sharedQ, libraryQ, isTrainer, queryClient]);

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
    });
  };

  const myGroups = (myQ.data ?? []) as NestedCategoryGroup[];
  const sharedGroups = (sharedQ.data ?? []) as SharedClipsGroup[];
  const libraryGroups = (libraryQ.data ?? []) as NestedCategoryGroup[];

  const sharedClipsFlat = useMemo(() => {
    const all = sharedGroups.flatMap((grp) => dedupeClipsById(grp.clips));
    return sortClipsByCreatedAtDesc(dedupeClipsById(all));
  }, [sharedGroups]);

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

  const libraryClipCount = useMemo(
    () => flattenNestedGroups(libraryGroups).length,
    [libraryGroups]
  );

  const toolbar = useMemo(
    () => (
      <View style={styles.toolbarRow}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.segmentScroll}
          contentContainerStyle={styles.segment}
        >
          <Pressable
            style={[styles.segBtn, tab === "mine" && styles.segBtnOn]}
            onPress={() => setTab("mine")}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === "mine" }}
          >
            <Text style={[styles.segLabel, tab === "mine" && styles.segLabelOn]}>
              {myClipCount > 0 ? `${t("locker.myClips")} (${myClipCount})` : t("locker.myClips")}
            </Text>
          </Pressable>
          <Pressable
            style={[styles.segBtn, tab === "library" && styles.segBtnOn]}
            onPress={() => setTab("library")}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === "library" }}
          >
            <Text style={[styles.segLabel, tab === "library" && styles.segLabelOn]}>
              {libraryClipCount > 0
                ? `${t("locker.netqwixLibrary")} (${libraryClipCount})`
                : t("locker.netqwixLibrary")}
            </Text>
          </Pressable>
        </ScrollView>
        {tab === "mine" ? (
          <>
            {isTrainer ? (
              <Pressable
                style={({ pressed }) => [styles.shareModeBtn, pressed && { opacity: 0.88 }]}
                onPress={() =>
                  openShellSurface(navigation, { surfaceId: "clipSubmissions" })
                }
                accessibilityRole="button"
                accessibilityLabel={t("locker.librarySubmissionsA11y", {
                  defaultValue: "Library submissions",
                })}
              >
                <Icon name="document-text-outline" size={20} color={c.brandNavy} />
              </Pressable>
            ) : null}
            <Pressable
              style={({ pressed }) => [
                styles.shareModeBtn,
                shareMode && styles.shareModeBtnOn,
                pressed && { opacity: 0.88 },
              ]}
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
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.uploadFab, pressed && { opacity: 0.88 }]}
              onPress={() => setUploadVisible(true)}
              accessibilityRole="button"
              accessibilityLabel={t("locker.uploadClip")}
            >
              <Icon name="cloud-upload-outline" size={20} color={c.brandTextOn} />
            </Pressable>
          </>
        ) : null}
      </View>
    ),
    [tab, styles, c, t, shareMode, exitShareMode, isTrainer, navigation, myClipCount, libraryClipCount]
  );

  const renderClipRow = (
    clip: LockerClip,
    key: string,
    opts?: { showLibraryActions?: boolean; showRemoveAction?: boolean; index?: number }
  ) => {
    const isSharedCopy = isSharedClip(clip as Record<string, unknown>);
    const sub = clip.librarySubmission;
    const statusText = sub?.status ? libraryStatusChip(sub.status, t) : null;
    const canRequestLibrary =
      opts?.showLibraryActions &&
      isTrainer &&
      !isSharedCopy &&
      (!sub || sub.status === "rejected") &&
      sub?.status !== "accepted";
    const showSharedInfo = tab === "mine" && isSharedCopy;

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

    const thumbBlock = (
      <View style={styles.thumbWrap}>
        <ClipThumbnailImage
          clip={clip}
          width={72}
          height={72}
          borderRadius={radii.md}
          resizeMode="cover"
          accessibilityLabel={clipTitle}
        />
        {isSharedCopy ? (
          <View style={styles.sharedBadge}>
            <Icon name="people" size={10} color={c.brandTextOn} />
          </View>
        ) : null}
        {!canSelectInShareMode && playbackStatus === "ready" ? (
          <View style={styles.playOverlay} pointerEvents="none">
            <Icon name="play-circle" size={34} color={c.brandTextOn} />
          </View>
        ) : null}
        {playbackChipText ? (
          <View style={styles.processingOverlay} pointerEvents="none">
            <Text style={styles.processingOverlayText}>{playbackChipText}</Text>
          </View>
        ) : null}
      </View>
    );

    const rowContent = (
      <>
        {canSelectInShareMode ? (
          <View style={[styles.selectMark, isSelected && styles.selectMarkOn]}>
            {isSelected ? (
              <Icon name="checkmark" size={14} color={c.brandNavy} />
            ) : null}
          </View>
        ) : null}
        {thumbBlock}
        <View style={styles.clipMeta}>
          <Text style={styles.clipTitle} numberOfLines={2}>
            {clipTitle}
          </Text>
          {statusText ? (
            <View style={styles.libChip}>
              <Text style={styles.libChipText}>{statusText}</Text>
            </View>
          ) : null}
          {playbackChipText ? (
            <View style={styles.statusChip}>
              <Text style={styles.statusChipText}>{playbackChipText}</Text>
            </View>
          ) : null}
          {!isSharedCopy && clip.createdAt ? (
            <Text style={styles.clipDate}>
              {new Date(String(clip.createdAt)).toLocaleDateString()}
            </Text>
          ) : null}
        </View>
        <View style={styles.rowActions}>
          {showSharedInfo ? (
            <Pressable
              style={styles.libAction}
              onPress={() => setSharedInfoClip(clip)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t("locker.sharedClipInfoA11y", {
                defaultValue: "Shared clip info",
              })}
            >
              <Icon
                name="information-circle-outline"
                size={20}
                color={c.brandNavy}
              />
            </Pressable>
          ) : null}
          {opts?.showRemoveAction && clipId ? (
            <Pressable
              style={styles.libAction}
              onPress={() => confirmRemoveSharedClip(clip)}
              hitSlop={8}
              disabled={removingClipId === clipId}
              accessibilityRole="button"
              accessibilityLabel={t("locker.removeSharedClip")}
            >
              {removingClipId === clipId ? (
                <ActivityIndicator size="small" color={c.brandNavy} />
              ) : (
                <Icon name="trash-outline" size={20} color={c.danger} />
              )}
            </Pressable>
          ) : canRequestLibrary ? (
            <Pressable
              style={styles.libAction}
              onPress={() => setLibrarySheetClip(clip)}
              hitSlop={8}
            >
              <Icon name="library-outline" size={20} color={c.brandNavy} />
            </Pressable>
          ) : null}
        </View>
      </>
    );

    if (canSelectInShareMode) {
      return (
        <FadeInView key={key} index={opts?.index ?? 0} direction="scale">
          <Pressable
            style={({ pressed }) => [
              styles.clipCard,
              isSelected && styles.clipCardSelected,
              pressed && styles.clipCardPressed,
            ]}
            onPress={() => toggleClipSelect(clipId)}
            onLongPress={() => {
              if (!shareMode) setShareMode(true);
              toggleClipSelect(clipId);
            }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isSelected }}
          >
            {rowContent}
          </Pressable>
        </FadeInView>
      );
    }

    return (
      <FadeInView key={key} index={opts?.index ?? 0} direction="scale">
        <Pressable
          style={({ pressed }) => [styles.clipCard, pressed && styles.clipCardPressed]}
          onPress={() => openClip(clip)}
          accessibilityRole="button"
          accessibilityLabel={t("locker.playClipA11y", {
            title: clipTitle,
            defaultValue: "Play {{title}}",
          })}
        >
          {rowContent}
        </Pressable>
      </FadeInView>
    );
  };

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
        <LockerPlanUpgradeStrip />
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
                renderClipRow={(clip, key, index) => renderClipRow(clip, key, { index })}
              />
            ) : null}

            <ClipShareInboxBanner
              onAccepted={() => {
                void sharedQ.refetch();
              }}
            />

            {sharedClipsFlat.length > 0 ? (
              <CategorySection
                title={t("locker.sharedWithYou")}
                count={sharedClipsFlat.length}
                defaultOpen
              >
                {sharedClipsFlat.map((clip, i) =>
                  renderClipRow(clip, `shared-flat-${String(clip._id ?? i)}`, {
                    showRemoveAction: true,
                    index: i,
                  })
                )}
              </CategorySection>
            ) : null}

            {myGroups.length > 0 ? (
              <>
                {sharedClipsFlat.length > 0 ? (
                  <Text style={styles.sectionHeading}>{t("locker.myUploadsSection")}</Text>
                ) : null}
                <NestedTaxonomySections
                  groups={myGroups}
                  uncategorizedLabel={t("locker.uncategorized")}
                  renderClipRow={(clip, key, index) =>
                    renderClipRow(clip, key, { showLibraryActions: isTrainer, index })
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

        {tab === "library" && (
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
                renderClipRow={(clip, key, index) => renderClipRow(clip, key, { index })}
              />
            )}
          </>
        )}
      </LockerListShell>

      <LockerViewerModal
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
        onDeleteClip={
          viewer?.clipId && tab === "mine" && !viewer.canRemove
            ? async () => {
                const cId = viewer.clipId!;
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
