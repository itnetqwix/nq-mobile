import { useNavigation } from "@react-navigation/native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import {
  Avatar as SharedAvatar,
  Banner,
  Button,
  ClipRowSkeleton,
  ClipThumbnailImage,
  EmptyState,
  Header,
  ListRow,
  Pill,
  PresenceDot,
  SectionHeader,
  Skeleton,
  SkeletonGroup,
  UsageBar,
} from "../../../components/ui";
import { queryKeys } from "../../../lib/queryKeys";
import { radii, space, typography, type AppColors, useThemeColors, useThemedStyles } from "../../../theme";
import { ClipUploadModal } from "../../dashboard/components/locker/ClipUploadModal";
import { LockerViewerModal } from "../../dashboard/components/locker/LockerViewerModal";
import { LockerClipsGrid } from "../../dashboard/components/locker/LockerClipsGrid";
import { updatePerFriendContentSettings } from "../../settings/api/privacyApi";
import { useOnlinePresence } from "../../socket/useOnlinePresence";
import { formatStorageGb } from "../../../lib/storageLimits";
import { friendStorageUsagePercent } from "../friendUploadStorageLogic";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AccountType } from "../../../constants/accountType";
import { useAuth } from "../../auth/context/AuthContext";
import { Icon } from "@/components/ui";
import { fetchFriendClips, fetchFriendContent, fetchFriendGamePlans } from "../api/friendsApi";
import {
  flattenFriendClips,
  flattenFriendGamePlans,
  useFriendLockerViewer,
} from "../hooks/useFriendLockerViewer";
import { haptics } from "../../../lib/haptics";
import { notify } from "../../../lib/ui/notify";
import { useIsBlocked } from "../../safety/blockContact";
import { promptUserSafetyMenu } from "../../safety/userSafetyMenu";

type FriendDetailProps = {
  friend: any;
  onBack: () => void;
};

function friendUser(row: any) {
  return row?.receiverId ?? row?.senderId ?? row;
}

function Avatar({ uri, name }: { uri?: string; name: string }) {
  return (
    <SharedAvatar uri={uri} name={name} style={{ width: 96, height: 96, borderRadius: 48 }} />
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
  const blocked = useIsBlocked(friendId);
  // Blocking removes the friendship, so leave the detail view once it takes effect.
  useEffect(() => {
    if (blocked) onBack();
  }, [blocked]);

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

  const clips = flattenFriendClips(clipsQ.data);
  const plans = flattenFriendGamePlans(plansQ.data);
  const { playlist, viewerIndex, setViewerIndex, openClip, activeItem } = useFriendLockerViewer(clips, t);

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
  const sessionGrantBanner =
    !canViewClips || isEnthusiastViewingExpert
      ? null
      : sessionGrantRole === "enthusiast"
        ? t("friends.detail.sessionGrantBannerEnthusiast")
        : null;
  const friendStorage = summaryQ.data?.storage ?? null;
  const friendStoragePct = friendStorage ? friendStorageUsagePercent(friendStorage) : 0;
  const online = isOnline(friendId) || !!user?.is_online;
  const clipCount = summaryQ.data?.counts?.clips ?? clips.length;
  const planCount = summaryQ.data?.counts?.gamePlans ?? plans.length;

  const toggleOverride = async (key: "allow_view_clips" | "allow_upload", value: boolean) => {
    setSavingSettings(true);
    try {
      await updatePerFriendContentSettings(friendId, { [key]: value });
      await queryClient.invalidateQueries({ queryKey: queryKeys.friends.content(friendId) });
      haptics.success();
    } catch (e: any) {
      notify.error(e?.response?.data?.message ?? t("friends.privacy.saveFailed"));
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
      <Header
        title={name}
        subtitle={
          online
            ? t("discoverHome.onlineStatusOnline")
            : t("discoverHome.onlineStatusOffline")
        }
        onBack={onBack}
        actions={[
          {
            icon: "ellipsis-horizontal",
            accessibilityLabel: t("safety.moreOptions", { defaultValue: "Report or block" }),
            onPress: () => promptUserSafetyMenu(t, queryClient, { userId: friendId, name }),
          },
        ]}
        hideDivider
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View>
            <Avatar uri={user?.profile_picture} name={name} />
            <View style={styles.presenceDot}>
              <PresenceDot online={online} size={12} ring />
            </View>
          </View>
          <View style={styles.heroText}>
            <View style={styles.statsRow}>
              <Pill
                icon="videocam-outline"
                tone="brand"
                label={t("friends.detail.clipCount", { count: clipCount })}
              />
              <Pill
                icon="document-text-outline"
                tone="neutral"
                label={t("friends.detail.gamePlanCount", { count: planCount })}
              />
            </View>
          </View>
        </View>

        {summaryQ.isLoading ? (
          <Skeleton width="100%" height={88} radius={radii.lg} />
        ) : sessionGrantBanner ? (
          <Banner tone="success" title={t("friends.detail.sharingWithYou")} description={sessionGrantBanner} />
        ) : (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>{t("friends.detail.sharingWithYou")}</Text>
            <Text style={styles.muted}>
              {t("friends.detail.sharingSummary", {
                defaultValue: "{{clips}} and {{plans}} on this locker.",
                clips: t("friends.detail.clipCount", { count: clipCount }),
                plans: t("friends.detail.gamePlanCount", { count: planCount }),
              })}
            </Text>
          </View>
        )}

        {showUploadSection ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>{t("friends.detail.uploadTitle", { name })}</Text>
            <Button
              label={t("friends.uploadForFriend.fromCaptured")}
              onPress={openCaptured}
              disabled={!canUpload}
              leftIcon="videocam-outline"
            />
            <Button
              label={t("friends.uploadForFriend.fromGallery")}
              onPress={() => setGalleryOpen(true)}
              disabled={!canUpload}
              variant="secondary"
              leftIcon="images-outline"
            />
            {!canUpload ? (
              <Text style={styles.muted}>{summaryQ.data?.access?.uploadMessage}</Text>
            ) : null}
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
                <UsageBar
                  pct={friendStoragePct}
                  height={8}
                  color={storageFillColor(c, friendStoragePct, friendStorage.isFull)}
                />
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

        <View style={styles.cardFlush}>
          <Text style={[styles.sectionTitle, styles.cardPad]}>{t("friends.privacy.perFriendTitle")}</Text>
          <ListRow
            title={t("friends.privacy.allowThisFriendView")}
            density="compact"
            rightAdornment={
              <Switch
                value={override.allow_view_clips !== false}
                disabled={savingSettings}
                onValueChange={(value) => toggleOverride("allow_view_clips", value)}
              />
            }
          />
          <ListRow
            title={t("friends.privacy.allowThisFriendUpload")}
            density="compact"
            rightAdornment={
              <Switch
                value={override.allow_upload !== false}
                disabled={savingSettings}
                onValueChange={(value) => toggleOverride("allow_upload", value)}
              />
            }
          />
        </View>

        <SectionHeader
          label={t("friends.detail.clips")}
          variant="title"
          trailing={
            clipCount > 0 ? (
              <Text style={styles.countTrailing}>{clipCount}</Text>
            ) : null
          }
        />
        {clipsQ.isLoading ? (
          <SkeletonGroup count={3} renderRow={() => <ClipRowSkeleton />} />
        ) : !canViewClips ? (
          <EmptyState
            icon="lock-closed-outline"
            title={t("friends.detail.clipsLockedTitle")}
            description={summaryQ.data?.access?.clipsMessage ?? t("friends.detail.clipsLockedBody")}
          />
        ) : clips.length === 0 ? (
          <EmptyState
            icon="videocam-outline"
            title={t("friends.detail.noClips")}
            description={
              canUpload
                ? t("friends.detail.noClipsUploadBody", {
                    defaultValue: "Upload a video from captured clips or the gallery.",
                  })
                : t("friends.detail.noClipsBody")
            }
          />
        ) : (
          <LockerClipsGrid
            items={clips}
            keyExtractor={(clip) => String(clip._id)}
            renderItem={(clip, _index, cellSize) => (
              <Pressable
                onPress={() => {
                  haptics.tap();
                  openClip(clip);
                }}
                accessibilityRole="button"
                accessibilityLabel={t("friends.detail.playClipA11y", {
                  defaultValue: "Play {{title}}",
                  title: clip.title,
                })}
                style={styles.clipTile}
              >
                <ClipThumbnailImage
                  clip={clip}
                  width={cellSize}
                  height={cellSize}
                  borderRadius={radii.sm}
                  accessibilityLabel={clip.title}
                />
                <Text style={styles.mediaTitle} numberOfLines={1}>
                  {clip.title}
                </Text>
                <Text style={styles.muted} numberOfLines={1}>
                  {clip.categoryName} • {clip.subcategoryName}
                </Text>
              </Pressable>
            )}
          />
        )}

        <SectionHeader
          label={t("friends.detail.gamePlans")}
          variant="title"
          trailing={
            planCount > 0 ? (
              <Text style={styles.countTrailing}>{planCount}</Text>
            ) : null
          }
        />
        {plansQ.isLoading ? (
          <SkeletonGroup count={3} renderRow={() => <ClipRowSkeleton />} />
        ) : plans.length === 0 ? (
          <EmptyState
            icon="document-text-outline"
            title={t("friends.detail.noGamePlans")}
            description={t("friends.detail.noGamePlansBody")}
          />
        ) : (
          plans.map((plan) => (
            <View key={String(plan._id)} style={styles.mediaRow}>
              <View style={styles.planIcon}>
                <Icon name="document-text-outline" size={22} color={c.brandNavy} />
              </View>
              <View style={styles.mediaText}>
                <Text style={styles.mediaTitle} numberOfLines={1}>
                  {plan.title || t("gamePlans.planDefault")}
                </Text>
                <Text style={styles.muted} numberOfLines={1}>
                  {plan.description || t("friends.detail.publishedPlan")}
                </Text>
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
          queryClient.invalidateQueries({ queryKey: queryKeys.friends.clips(friendId) });
        }}
        uploadForFriend={{ id: friendId, name }}
      />
    </View>
  );
}

function useFriendDetailStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: palette.background },
      content: { paddingHorizontal: space.md, paddingBottom: space.xxl, gap: space.md },
      hero: {
        alignItems: "center",
        gap: space.smd,
        paddingVertical: space.md,
        paddingHorizontal: space.md,
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.xl,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
      },
      presenceDot: { position: "absolute", right: 4, bottom: 4 },
      heroText: { alignItems: "center", gap: space.xs },
      statsRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: space.xs },
      card: {
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.xl,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
        padding: space.md,
        gap: space.sm,
      },
      cardFlush: {
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.xl,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
        overflow: "hidden",
        paddingVertical: space.xs,
      },
      cardPad: { paddingHorizontal: space.md, paddingTop: space.sm },
      sectionTitle: { ...typography.titleSm, color: palette.textHeading },
      storageBlock: { gap: space.xs, marginTop: space.xs },
      storageRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: space.sm,
      },
      storageLabel: { ...typography.caption, color: palette.textMuted, flex: 1 },
      storagePct: { ...typography.captionStrong, color: palette.brandNavy },
      storageWarning: { ...typography.captionStrong, color: palette.warningText },
      muted: { ...typography.caption, color: palette.textMuted },
      countTrailing: { ...typography.labelStrong, color: palette.textMuted },
      clipTile: { marginBottom: space.xs },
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
        width: 56,
        height: 56,
        borderRadius: radii.sm,
        backgroundColor: palette.brandSubtle,
        alignItems: "center",
        justifyContent: "center",
      },
      mediaText: { flex: 1, minWidth: 0 },
      mediaTitle: { ...typography.bodyMdStrong, color: palette.text },
    })
  );
}
