import React, { useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { useQueryClient } from "@tanstack/react-query";
import { Banner, Button, ClipRowSkeleton, ClipThumbnailImage, EmptyState, SkeletonGroup } from "../../../components/ui";
import { ProfileAvatar } from "../../../components/ui/ProfileAvatar";
import { PublicSocialLinksRow } from "../../../components/social/PublicSocialLinksRow";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, typography, useThemeColors } from "../../../theme";
import { pageSheetPaddingTop } from "../../../lib/ui/useOverlaySheetStyles";
import { useTraineeLockerData } from "../hooks/useTraineeLockerData";
import { LockerClipsGrid } from "../../dashboard/components/locker/LockerClipsGrid";
import { LockerViewerModal } from "../../dashboard/components/locker/LockerViewerModal";
import { ClipUploadModal } from "../../dashboard/components/locker/ClipUploadModal";
import {
  flattenFriendClips,
  flattenFriendGamePlans,
  useFriendLockerViewer,
} from "../../friends/hooks/useFriendLockerViewer";
import { Icon } from "@/components/ui";
import { haptics } from "../../../lib/haptics";
import { promptUserSafetyMenu } from "../../safety/userSafetyMenu";

type FriendStatus = "none" | "friends" | "request_sent" | "request_received";

type Props = {
  visible: boolean;
  trainee: Record<string, unknown> | null;
  onDismiss: () => void;
  onMessage?: () => void;
  onNudge?: () => void;
  messageBusy?: boolean;
  nudgeBusy?: boolean;
  friendStatus?: FriendStatus;
};

export function TraineeProfileModal({
  visible,
  trainee,
  onDismiss,
  onMessage,
  onNudge,
  messageBusy,
  nudgeBusy,
  friendStatus,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const [galleryOpen, setGalleryOpen] = useState(false);

  const traineeId = trainee ? String(trainee._id ?? "") : "";
  const { clips, gamePlans, access, isLoading, error, refreshAll } =
    useTraineeLockerData(visible ? traineeId : null);

  const flatClips = useMemo(() => flattenFriendClips(clips), [clips]);
  const flatPlans = useMemo(() => flattenFriendGamePlans(gamePlans), [gamePlans]);
  const { playlist, viewerIndex, setViewerIndex, openClip, activeItem } = useFriendLockerViewer(
    visible ? flatClips : [],
    t
  );

  if (!trainee) return null;

  const name = String(trainee.fullname ?? trainee.fullName ?? t("trainees.studentDefault"));
  const email = String(trainee.email ?? "");
  const bio = String(trainee.bio ?? "").trim();
  const joined = trainee.createdAt
    ? new Date(String(trainee.createdAt)).toLocaleDateString()
    : "";

  const resolvedFriendStatus: FriendStatus | undefined =
    friendStatus ??
    (access?.isFriend === true
      ? "friends"
      : access?.isFriend === false
        ? "none"
        : undefined);

  const friendStatusLabel =
    resolvedFriendStatus === "friends"
      ? t("community.statusFriends", { defaultValue: "Friend" })
      : resolvedFriendStatus === "request_sent"
        ? t("community.pending", { defaultValue: "Request sent" })
        : resolvedFriendStatus === "request_received"
          ? t("community.statusRequested", { defaultValue: "Wants to connect" })
          : resolvedFriendStatus === "none"
            ? t("community.statusNotConnected", { defaultValue: "Not connected" })
            : null;

  const canUpload = access?.canUpload === true;
  const canViewClips = access?.canViewClips === true;
  const sessionGrantRole = access?.sessionGrantRole;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onDismiss}
    >
      <View style={[styles.root, { paddingTop: pageSheetPaddingTop(insets), backgroundColor: c.surface }]}>
        <View style={[styles.header, { borderBottomColor: c.border }]}>
          <Pressable onPress={onDismiss} hitSlop={12} accessibilityRole="button">
            <Icon name="chevron-down" size={28} color={c.text} />
          </Pressable>
          <Text style={[styles.headerTitle, { color: c.text }]}>
            {t("trainees.profileTitle", { defaultValue: "Enthusiast profile" })}
          </Text>
          <Pressable
            onPress={() => promptUserSafetyMenu(t, queryClient, { userId: traineeId, name })}
            hitSlop={12}
            style={{ width: 44, alignItems: "flex-end" }}
            accessibilityRole="button"
            accessibilityLabel={t("safety.moreOptions", { defaultValue: "Report or block" })}
          >
            <Icon name="ellipsis-horizontal" size={24} color={c.text} />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
          showsVerticalScrollIndicator={false}
        >
            <>
              <View style={styles.hero}>
                <ProfileAvatar user={trainee} name={name} size={80} />
                <View style={styles.heroBody}>
                  <Text style={[styles.name, { color: c.text }]}>{name}</Text>
                  {friendStatusLabel ? (
                    <View style={[styles.friendBadge, { backgroundColor: c.surfaceElevated, borderColor: c.border }]}>
                      <Text style={[styles.friendBadgeText, { color: c.textMuted }]}>
                        {friendStatusLabel}
                      </Text>
                    </View>
                  ) : null}
                  {!!email && (
                    <Text style={[styles.email, { color: c.textMuted }]} numberOfLines={1}>
                      {email}
                    </Text>
                  )}
                  {!!joined && (
                    <View style={styles.joinedRow}>
                      <Icon name="calendar-outline" size={13} color={c.textMuted} />
                      <Text style={[styles.joinedText, { color: c.textMuted }]}>
                        {t("trainees.joined", { date: joined })}
                      </Text>
                    </View>
                  )}
                  <PublicSocialLinksRow user={trainee} size="md" align="left" />
                </View>
              </View>

              {!!bio && (
                <View style={[styles.block, { backgroundColor: c.surfaceElevated, borderColor: c.border }]}>
                  <Text style={[styles.blockTitle, { color: c.text }]}>
                    {t("profile.bioLabel", { defaultValue: "Bio" })}
                  </Text>
                  <Text style={[styles.bodyText, { color: c.textSecondary }]}>{bio}</Text>
                </View>
              )}

              {(onMessage || onNudge) && (
                <View style={styles.actions}>
                  {onMessage ? (
                    <View style={{ flex: 1 }}>
                      <Button
                        label={t("trainees.message", { defaultValue: "Message" })}
                        variant="secondary"
                        leftIcon="chatbubble-outline"
                        loading={messageBusy}
                        onPress={onMessage}
                      />
                    </View>
                  ) : null}
                  {onNudge ? (
                    <View style={{ flex: 1 }}>
                      <Button
                        label={t("trainees.nudgeBook", { defaultValue: "Nudge" })}
                        leftIcon="paper-plane-outline"
                        loading={nudgeBusy}
                        onPress={onNudge}
                      />
                    </View>
                  ) : null}
                </View>
              )}

              {canViewClips && sessionGrantRole === "enthusiast" ? (
                <Banner
                  tone="success"
                  title={t("friends.detail.sharingWithYou")}
                  description={t("friends.detail.sessionGrantBannerEnthusiast")}
                />
              ) : null}

              <View style={styles.uploadBlock}>
                <Text style={[styles.sectionTitle, { color: c.text, marginBottom: 0 }]}>
                  {t("friends.detail.uploadTitle", { name })}
                </Text>
                <Button
                  label={t("friends.uploadForFriend.fromCaptured")}
                  leftIcon="videocam-outline"
                  disabled={!canUpload}
                  onPress={() =>
                    navigation.navigate("Capture", {
                      screen: "CapturedLibrary",
                      params: { uploadForFriend: { id: traineeId, name } },
                    })
                  }
                />
                <Button
                  label={t("friends.uploadForFriend.fromGallery")}
                  leftIcon="images-outline"
                  variant="secondary"
                  disabled={!canUpload}
                  onPress={() => setGalleryOpen(true)}
                />
                {!canUpload && access?.uploadMessage ? (
                  <Text style={[styles.bodyText, { color: c.textSecondary }]}>{access.uploadMessage}</Text>
                ) : null}
              </View>
            </>

            <View style={[styles.section, { borderTopColor: c.border }]}>
              <Text style={[styles.sectionTitle, { color: c.text }]}>
                {t("trainees.tabVideos", { defaultValue: "Videos" })}
                {flatClips.length > 0 ? ` (${flatClips.length})` : ""}
              </Text>
              {isLoading ? (
                <SkeletonGroup count={3} renderRow={() => <ClipRowSkeleton />} />
              ) : error ? (
                <EmptyState
                  icon="alert-circle-outline"
                  title={t("common.error")}
                  description={error}
                  actionLabel={t("common.tryAgain", { defaultValue: "Try again" })}
                  onAction={() => void refreshAll()}
                />
              ) : !canViewClips ? (
                <EmptyState
                  icon="lock-closed-outline"
                  title={t("friends.detail.clipsLockedTitle")}
                  description={access?.clipsMessage ?? t("friends.detail.clipsLockedBody")}
                />
              ) : flatClips.length === 0 ? (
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
                  items={flatClips}
                  keyExtractor={(clip) => String(clip._id)}
                  renderItem={(clip, _index, cellSize) => (
                    <Pressable
                      style={styles.clipTile}
                      onPress={() => {
                        haptics.tap();
                        openClip(clip);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={t("friends.detail.playClipA11y", {
                        defaultValue: "Play {{title}}",
                        title: clip.title,
                      })}
                    >
                      <ClipThumbnailImage
                        clip={clip}
                        width={cellSize}
                        height={cellSize}
                        borderRadius={radii.sm}
                        accessibilityLabel={String(clip.title ?? "")}
                      />
                      <Text style={[styles.mediaTitle, { color: c.text }]} numberOfLines={1}>
                        {clip.title}
                      </Text>
                      <Text style={[styles.muted, { color: c.textMuted }]} numberOfLines={1}>
                        {clip.categoryName} • {clip.subcategoryName}
                      </Text>
                    </Pressable>
                  )}
                />
              )}
            </View>

          {/* Shared load error is already shown in the Videos section. */}
          {!error ? (
            <View style={[styles.section, { borderTopColor: c.border }]}>
              <Text style={[styles.sectionTitle, { color: c.text }]}>
                {t("trainees.tabGamePlans", { defaultValue: "Game Plans" })}
                {flatPlans.length > 0 ? ` (${flatPlans.length})` : ""}
              </Text>
              {isLoading ? (
                <SkeletonGroup count={3} renderRow={() => <ClipRowSkeleton />} />
              ) : !access?.canViewGamePlans ? (
                <EmptyState
                  icon="lock-closed-outline"
                  title={t("friends.detail.gamePlansLockedTitle", { defaultValue: "Game plans are private" })}
                  description={access?.gamePlansMessage ?? access?.clipsMessage ?? t("friends.detail.gamePlansLockedBody")}
                />
              ) : flatPlans.length === 0 ? (
                <EmptyState
                  icon="document-text-outline"
                  title={t("friends.detail.noGamePlans")}
                  description={t("friends.detail.noGamePlansBody")}
                />
              ) : (
                flatPlans.map((plan) => (
                  <View
                    key={String(plan._id)}
                    style={[styles.mediaRow, { borderColor: c.border, backgroundColor: c.surfaceElevated }]}
                  >
                    <View style={[styles.planIcon, { backgroundColor: c.brandSubtle }]}>
                      <Icon name="document-text-outline" size={22} color={c.brandNavy} />
                    </View>
                    <View style={styles.mediaText}>
                      <Text style={[styles.mediaTitle, { color: c.text }]} numberOfLines={1}>
                        {plan.title || t("gamePlans.planDefault")}
                      </Text>
                      <Text style={[styles.muted, { color: c.textMuted }]} numberOfLines={1}>
                        {plan.description || t("friends.detail.publishedPlan")}
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </View>
          ) : null}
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
            void refreshAll();
          }}
          uploadForFriend={{ id: traineeId, name }}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: space.md,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: { ...typography.titleSm },
  section: {
    paddingTop: space.md,
    marginTop: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  sectionTitle: { ...typography.bodyMdStrong, marginBottom: space.sm },
  content: { paddingHorizontal: space.md, paddingTop: space.md },
  hero: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space.md,
    marginBottom: space.md,
  },
  heroBody: { flex: 1, minWidth: 0 },
  name: { ...typography.titleSm },
  friendBadge: {
    alignSelf: "flex-start",
    marginTop: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  friendBadgeText: { ...typography.captionStrong, textTransform: "uppercase" },
  email: { ...typography.bodySm, marginTop: 2 },
  joinedRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 6 },
  joinedText: { ...typography.caption },
  block: {
    padding: space.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    marginBottom: space.md,
  },
  blockTitle: { ...typography.bodyMdStrong, marginBottom: 6 },
  bodyText: { ...typography.bodyMd, lineHeight: 22 },
  actions: { flexDirection: "row", gap: space.sm, marginTop: space.xs, marginBottom: space.sm },
  uploadBlock: { gap: space.sm, marginBottom: space.sm },
  mediaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    padding: space.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    marginBottom: space.sm,
  },
  clipTile: {
    marginBottom: space.sm,
  },
  planIcon: {
    width: 56,
    height: 56,
    borderRadius: radii.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  mediaText: { flex: 1, minWidth: 0 },
  mediaTitle: { ...typography.bodyMdStrong },
  muted: { ...typography.caption, marginTop: 2 },
});
