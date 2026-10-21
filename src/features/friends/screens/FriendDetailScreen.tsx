import { useNavigation } from "@react-navigation/native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useMemo, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import {
  Avatar as SharedAvatar,
  Button,
  ClipRowSkeleton,
  ClipThumbnailImage,
  EmptyState,
  Skeleton,
  SkeletonGroup,
} from "../../../components/ui";
import { queryKeys } from "../../../lib/queryKeys";
import { radii, space, typography, type AppColors, useThemeColors, useThemedStyles } from "../../../theme";
import { ClipUploadModal } from "../../dashboard/components/locker/ClipUploadModal";
import {
  LockerViewerModal,
  type LockerViewerPlaylistItem,
} from "../../dashboard/components/locker/LockerViewerModal";
import { getClipPlaybackUrl } from "../../../lib/clipMediaUrl";
import { clipPlaybackIssueText } from "../../calling/clipSyncUtils";
import { updatePerFriendContentSettings } from "../../settings/api/privacyApi";
import { useOnlinePresence } from "../../socket/useOnlinePresence";
import { formatStorageGb } from "../../../lib/storageLimits";
import { friendStorageUsagePercent } from "../friendUploadStorageLogic";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AccountType } from "../../../constants/accountType";
import { useAuth } from "../../auth/context/AuthContext";
import { Icon } from "@/components/ui";
import { fetchFriendClips, fetchFriendContent, fetchFriendGamePlans } from "../api/friendsApi";

type FriendDetailProps = {
  friend: any;
  onBack: () => void;
};

function unwrap<T>(res: { data: any }): T {
  return (res.data?.data ?? res.data) as T;
}

function friendUser(row: any) {
  return row?.receiverId ?? row?.senderId ?? row;
}

/** Thin wrapper over the shared `Avatar` that preserves this screen's exact pixel sizing. */
function Avatar({ uri, name }: { uri?: string; name: string }) {
  return (
    <SharedAvatar uri={uri} name={name} style={{ width: 54, height: 54, borderRadius: 27 }} />
  );
}

function storageFillColor(palette: AppColors, pct: number, isFull: boolean) {
  if (isFull || pct >= 100) return palette.danger;
  if (pct >= 90) return palette.warning;
  return palette.brandAccent;
}

export function FriendDetailScreen({ friend, onBack }: FriendDetailProps) {
  const { t } = useAppTranslation();
  const { accountType } = useAuth();
  const c = useThemeColors();
  const styles = useFriendDetailStyles();
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { isOnline } = useOnlinePresence();
  const user = friendUser(friend);
  const friendId = String(user?._id ?? "");
  const name = user?.fullname || user?.fullName || t("friends.friendDefault");
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  const summaryQ = useQuery({
    queryKey: queryKeys.friends.content(friendId),
    queryFn: () => fetchFriendContent(friendId),
    enabled: !!friendId,
  });
  const clipsQ = useQuery({
    queryKey: queryKeys.friends.clips(friendId),
    queryFn: () => fetchFriendClips(friendId),
    enabled: !!friendId && summaryQ.data?.access?.canViewClips === true,
  });
  const plansQ = useQuery({
    queryKey: queryKeys.friends.gamePlans(friendId),
    queryFn: () => fetchFriendGamePlans(friendId),
    enabled: !!friendId && summaryQ.data?.access?.canViewGamePlans !== false,
  });

  const clips = useMemo(
    () =>
      (clipsQ.data ?? []).flatMap((category: any) =>
        (category.subcategories ?? []).flatMap((sub: any) =>
          (sub.clips ?? []).map((clip: any) => ({
            ...clip,
            categoryName: category.categoryName,
            subcategoryName: sub.subcategoryName,
          }))
        )
      ),
    [clipsQ.data]
  );
  // Only clips with a resolvable playback URL can open in the viewer (same rule as the locker).
  const playlist = useMemo<(LockerViewerPlaylistItem & { clip: any })[]>(
    () =>
      clips.slice(0, 12).flatMap((clip: any) => {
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
  const activeItem = viewerIndex != null ? playlist[viewerIndex] : null;
  const plans = useMemo(
    () =>
      (plansQ.data ?? []).flatMap((group: any) =>
        (group.report ?? []).map((item: any) => ({ ...item, groupDate: group._id }))
      ),
    [plansQ.data]
  );

  const override = summaryQ.data?.settings?.friendOverride ?? {};
  const canUpload = summaryQ.data?.access?.canUpload === true;
  const friendAccountType = String(summaryQ.data?.friend?.account_type ?? "");
  const sessionGrantRole = summaryQ.data?.access?.sessionGrantRole as
    | "expert"
    | "enthusiast"
    | null
    | undefined;
  const canViewClips = summaryQ.data?.access?.canViewClips === true;
  const isEnthusiastViewingExpert =
    accountType === AccountType.TRAINEE && friendAccountType === AccountType.TRAINER;
  const showUploadSection = !isEnthusiastViewingExpert;
  // Enthusiast never unlocks Expert content — only show enthusiast-grant banner to experts.
  const sessionGrantBanner =
    !canViewClips || isEnthusiastViewingExpert
      ? null
      : sessionGrantRole === "enthusiast"
        ? t("friends.detail.sessionGrantBannerEnthusiast")
        : null;
  const friendStorage = summaryQ.data?.storage ?? null;
  const friendStoragePct = friendStorage
    ? friendStorageUsagePercent(friendStorage)
    : 0;

  const toggleOverride = async (key: "allow_view_clips" | "allow_upload", value: boolean) => {
    setSavingSettings(true);
    try {
      await updatePerFriendContentSettings(friendId, { [key]: value });
      await queryClient.invalidateQueries({ queryKey: queryKeys.friends.content(friendId) });
    } catch (e: any) {
      Alert.alert(t("common.error"), e?.response?.data?.message ?? t("friends.privacy.saveFailed"));
    } finally {
      setSavingSettings(false);
    }
  };

  const openCaptured = () => {
    navigation.navigate("Capture", {
      screen: "CapturedLibrary",
      params: { uploadForFriend: { id: friendId, name } },
    });
  };

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Pressable onPress={onBack} style={styles.backBtn}>
          <Icon name="chevron-back" size={22} color={c.brandNavy} />
        </Pressable>
        <Avatar uri={user?.profile_picture} name={name} />
        <View style={styles.headerText}>
          <Text style={styles.title}>{name}</Text>
          <Text style={styles.subtitle}>
            {isOnline(friendId) || user?.is_online
              ? t("discoverHome.onlineStatusOnline")
              : t("discoverHome.onlineStatusOffline")}
          </Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: space.xl }]}>
        {summaryQ.isLoading ? (
          <Skeleton width="100%" height={120} radius={radii.lg} />
        ) : (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>{t("friends.detail.sharingWithYou")}</Text>
            <View style={styles.statsRow}>
              <Text style={styles.stat}>{t("friends.detail.clipCount", { count: summaryQ.data?.counts?.clips ?? 0 })}</Text>
              <Text style={styles.stat}>{t("friends.detail.gamePlanCount", { count: summaryQ.data?.counts?.gamePlans ?? 0 })}</Text>
            </View>
            {sessionGrantBanner ? (
              <Text style={styles.banner}>{sessionGrantBanner}</Text>
            ) : null}
          </View>
        )}

        {showUploadSection ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t("friends.detail.uploadTitle", { name })}</Text>
          <View style={styles.actions}>
            <Button
              label={t("friends.uploadForFriend.fromCaptured")}
              onPress={openCaptured}
              disabled={!canUpload}
              fullWidth={false}
            />
            <Button
              label={t("friends.uploadForFriend.fromGallery")}
              onPress={() => setGalleryOpen(true)}
              disabled={!canUpload}
              variant="secondary"
              fullWidth={false}
            />
          </View>
          {!canUpload ? <Text style={styles.muted}>{summaryQ.data?.access?.uploadMessage}</Text> : null}
          {canUpload && friendStorage ? (
            <View style={styles.storageBlock}>
              <View style={styles.storageRow}>
                <Text style={styles.storageLabel}>
                  {t("friends.uploadForFriend.storageHint", {
                    name,
                    used: formatStorageGb(friendStorage.usedBytes),
                    quota: formatStorageGb(friendStorage.quotaBytes),
                  })}
                </Text>
                <Text style={styles.storagePct}>{friendStoragePct}%</Text>
              </View>
              <View style={styles.storageTrack}>
                <View
                  style={[
                    styles.storageFill,
                    {
                      width: `${friendStoragePct}%`,
                      backgroundColor: storageFillColor(
                        c,
                        friendStoragePct,
                        friendStorage.isFull
                      ),
                    },
                  ]}
                />
              </View>
              {friendStorage.isFull ? (
                <Text style={styles.storageWarning}>
                  {t("friends.uploadForFriend.storageFullInline", {
                    name,
                    used: formatStorageGb(friendStorage.usedBytes),
                    quota: formatStorageGb(friendStorage.quotaBytes),
                  })}
                </Text>
              ) : friendStoragePct >= 90 ? (
                <Text style={styles.storageWarning}>
                  {t("friends.uploadForFriend.storageNearlyFull", {
                    name,
                    used: formatStorageGb(friendStorage.usedBytes),
                    quota: formatStorageGb(friendStorage.quotaBytes),
                  })}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>
        ) : isEnthusiastViewingExpert ? (
          <View style={styles.card}>
            <Text style={styles.muted}>{t("friends.detail.uploadViewOnlyHint")}</Text>
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t("friends.privacy.perFriendTitle")}</Text>
          <View style={styles.toggleRow}>
            <Text style={styles.toggleText}>{t("friends.privacy.allowThisFriendView")}</Text>
            <Switch
              value={override.allow_view_clips !== false}
              disabled={savingSettings}
              onValueChange={(value) => toggleOverride("allow_view_clips", value)}
            />
          </View>
          <View style={styles.toggleRow}>
            <Text style={styles.toggleText}>{t("friends.privacy.allowThisFriendUpload")}</Text>
            <Switch
              value={override.allow_upload !== false}
              disabled={savingSettings}
              onValueChange={(value) => toggleOverride("allow_upload", value)}
            />
          </View>
        </View>

        <Text style={styles.sectionTitle}>{t("friends.detail.clips")}</Text>
        {clipsQ.isLoading ? (
          <SkeletonGroup count={3} renderRow={() => <ClipRowSkeleton />} />
        ) : !summaryQ.data?.access?.canViewClips ? (
          <EmptyState
            icon="lock-closed-outline"
            title={t("friends.detail.clipsLockedTitle")}
            description={summaryQ.data?.access?.clipsMessage ?? t("friends.detail.clipsLockedBody")}
          />
        ) : clips.length === 0 ? (
          <EmptyState
            icon="videocam-outline"
            title={t("friends.detail.noClips")}
            description={t("friends.detail.noClipsBody")}
          />
        ) : (
          clips.slice(0, 12).map((clip) => (
            <Pressable
              key={String(clip._id)}
              style={styles.mediaRow}
              onPress={() => openClip(clip)}
              accessibilityRole="button"
              accessibilityLabel={t("friends.detail.playClipA11y", {
                defaultValue: "Play {{title}}",
                title: clip.title,
              })}
            >
              <ClipThumbnailImage
                clip={clip}
                width={72}
                height={52}
                borderRadius={radii.sm}
                accessibilityLabel={clip.title}
              />
              <View style={styles.mediaText}>
                <Text style={styles.mediaTitle} numberOfLines={1}>{clip.title}</Text>
                <Text style={styles.muted} numberOfLines={1}>
                  {clip.categoryName} • {clip.subcategoryName}
                </Text>
              </View>
              <Icon name="play-circle-outline" size={26} color={c.brandNavy} />
            </Pressable>
          ))
        )}

        <Text style={styles.sectionTitle}>{t("friends.detail.gamePlans")}</Text>
        {plansQ.isLoading ? (
          <SkeletonGroup count={3} renderRow={() => <ClipRowSkeleton />} />
        ) : plans.length === 0 ? (
          <EmptyState
            icon="document-text-outline"
            title={t("friends.detail.noGamePlans")}
            description={t("friends.detail.noGamePlansBody")}
          />
        ) : (
          plans.slice(0, 12).map((plan) => (
            <View key={String(plan._id)} style={styles.mediaRow}>
              <View style={styles.planIcon}>
                <Icon name="document-text-outline" size={22} color={c.brandNavy} />
              </View>
              <View style={styles.mediaText}>
                <Text style={styles.mediaTitle} numberOfLines={1}>{plan.title || t("gamePlans.planDefault")}</Text>
                <Text style={styles.muted} numberOfLines={1}>{plan.description || t("friends.detail.publishedPlan")}</Text>
              </View>
            </View>
          ))
        )}
      </ScrollView>

      <LockerViewerModal
        visible={!!activeItem}
        onClose={() => setViewerIndex(null)}
        uri={activeItem?.uri ?? ""}
        title={activeItem?.title}
        mode="video"
        clipId={activeItem?.clipId}
        playlist={playlist}
        initialIndex={viewerIndex ?? 0}
        onIndexChange={setViewerIndex}
      />

      <ClipUploadModal
        visible={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        onUploaded={() => {
          setGalleryOpen(false);
          queryClient.invalidateQueries({ queryKey: queryKeys.friends.content(friendId) });
        }}
        uploadForFriend={{ id: friendId, name }}
      />
    </View>
  );
}

function useFriendDetailStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: palette.surface },
      header: {
        flexDirection: "row",
        alignItems: "center",
        padding: space.md,
        gap: space.sm,
        borderBottomWidth: 1,
        borderBottomColor: palette.border,
      },
      backBtn: {
        width: 36,
        height: 36,
        borderRadius: radii.md,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.brandSubtle,
      },
      headerText: { flex: 1 },
      title: { ...typography.titleLg, color: palette.text, fontWeight: "700" },
      subtitle: { ...typography.caption, color: palette.textMuted },
      content: { padding: space.md, gap: space.md, paddingBottom: space.xl },
      card: {
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.lg,
        borderWidth: 1,
        borderColor: palette.border,
        padding: space.md,
        gap: space.sm,
      },
      sectionTitle: { ...typography.subtitle, color: palette.text, fontWeight: "700" },
      statsRow: { flexDirection: "row", gap: space.sm, flexWrap: "wrap" },
      stat: { ...typography.caption, color: palette.brandNavy, fontWeight: "700" },
      banner: { ...typography.caption, color: palette.success, fontWeight: "700" },
      actions: { flexDirection: "row", gap: space.sm, flexWrap: "wrap" },
      storageBlock: { gap: space.xs, marginTop: space.xs },
      storageRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
      storageLabel: { ...typography.caption, color: palette.textMuted, flex: 1 },
      storagePct: { ...typography.caption, color: palette.brandNavy, fontWeight: "700" },
      storageTrack: {
        height: 8,
        borderRadius: radii.pill,
        backgroundColor: palette.border,
        overflow: "hidden",
      },
      storageFill: { height: "100%", borderRadius: radii.pill },
      storageWarning: { ...typography.caption, color: palette.warningText, fontWeight: "600" },
      muted: { ...typography.caption, color: palette.textMuted },
      toggleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
      toggleText: { ...typography.body, color: palette.text, flex: 1 },
      mediaRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.md,
        borderWidth: 1,
        borderColor: palette.border,
        padding: space.sm,
      },
      planIcon: {
        width: 72,
        height: 52,
        borderRadius: radii.sm,
        backgroundColor: palette.brandSubtle,
        alignItems: "center",
        justifyContent: "center",
      },
      mediaText: { flex: 1, minWidth: 0 },
      mediaTitle: { ...typography.body, color: palette.text, fontWeight: "700" },
    })
  );
}
