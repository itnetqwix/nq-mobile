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
import { Button, ClipRowSkeleton, ClipThumbnailImage, EmptyState, SkeletonGroup } from "../../../components/ui";
import { ProfileAvatar } from "../../../components/ui/ProfileAvatar";
import { PublicSocialLinksRow } from "../../../components/social/PublicSocialLinksRow";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, typography, useThemeColors } from "../../../theme";
import { pageSheetPaddingTop } from "../../../lib/ui/useOverlaySheetStyles";
import { useTraineeLockerData } from "../hooks/useTraineeLockerData";
import { Icon } from "@/components/ui";

type TabId = "profile" | "videos" | "gamePlans";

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
  const [activeTab, setActiveTab] = useState<TabId>("profile");

  const traineeId = trainee ? String(trainee._id ?? "") : "";
  const { clips, gamePlans, access, isLoading, error, refreshAll } =
    useTraineeLockerData(visible ? traineeId : null);

  const flatClips = useMemo(
    () =>
      clips.flatMap((category: any) =>
        (category.subcategories ?? []).flatMap((sub: any) =>
          (sub.clips ?? []).map((clip: any) => ({
            ...clip,
            categoryName: category.categoryName,
            subcategoryName: sub.subcategoryName,
          }))
        )
      ),
    [clips]
  );

  const flatPlans = useMemo(
    () =>
      gamePlans.flatMap((group: any) =>
        (group.report ?? []).map((item: any) => ({ ...item, groupDate: group._id }))
      ),
    [gamePlans]
  );

  if (!trainee) return null;

  const name = String(trainee.fullname ?? trainee.fullName ?? t("trainees.studentDefault"));
  const email = String(trainee.email ?? "");
  const bio = String(trainee.bio ?? "").trim();
  const joined = trainee.createdAt
    ? new Date(String(trainee.createdAt)).toLocaleDateString()
    : "";

  const tabs: { id: TabId; label: string }[] = [
    { id: "profile", label: t("trainees.tabProfile", { defaultValue: "Profile" }) },
    { id: "videos", label: t("trainees.tabVideos", { defaultValue: "Videos" }) },
    { id: "gamePlans", label: t("trainees.tabGamePlans", { defaultValue: "Game Plans" }) },
  ];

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
          <View style={{ width: 44 }} />
        </View>

        <View style={[styles.tabRow, { borderBottomColor: c.border }]}>
          {tabs.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => setActiveTab(tab.id)}
                style={[
                  styles.tab,
                  selected && { borderBottomColor: c.brandNavy },
                ]}
              >
                <Text
                  style={[
                    styles.tabLabel,
                    { color: selected ? c.brandNavy : c.textMuted },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
          showsVerticalScrollIndicator={false}
        >
          {activeTab === "profile" ? (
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

              {!canUpload && access?.uploadMessage ? (
                <View style={[styles.block, { backgroundColor: c.surfaceElevated, borderColor: c.border }]}>
                  <Text style={[styles.bodyText, { color: c.textSecondary }]}>{access.uploadMessage}</Text>
                </View>
              ) : null}
            </>
          ) : null}

          {activeTab === "videos" ? (
            <>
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
              ) : !access?.canViewClips ? (
                <EmptyState
                  icon="lock-closed-outline"
                  title={t("friends.detail.clipsLockedTitle")}
                  description={access?.clipsMessage ?? t("friends.detail.clipsLockedBody")}
                />
              ) : flatClips.length === 0 ? (
                <EmptyState
                  icon="videocam-outline"
                  title={t("friends.detail.noClips")}
                  description={t("friends.detail.noClipsBody")}
                />
              ) : (
                flatClips.map((clip) => (
                  <View
                    key={String(clip._id)}
                    style={[styles.mediaRow, { borderColor: c.border, backgroundColor: c.surfaceElevated }]}
                  >
                    <ClipThumbnailImage
                      clip={clip}
                      width={56}
                      height={56}
                      borderRadius={radii.sm}
                      accessibilityLabel={String(clip.title ?? "")}
                    />
                    <View style={styles.mediaText}>
                      <Text style={[styles.mediaTitle, { color: c.text }]} numberOfLines={1}>
                        {clip.title}
                      </Text>
                      <Text style={[styles.muted, { color: c.textMuted }]} numberOfLines={1}>
                        {clip.categoryName} • {clip.subcategoryName}
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </>
          ) : null}

          {activeTab === "gamePlans" ? (
            <>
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
            </>
          ) : null}
        </ScrollView>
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
  tabRow: {
    flexDirection: "row",
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  tabLabel: { ...typography.label, fontWeight: "600" },
  content: { paddingHorizontal: space.md, paddingTop: space.md },
  hero: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space.md,
    marginBottom: space.md,
  },
  heroBody: { flex: 1, minWidth: 0 },
  name: { ...typography.titleSm, fontWeight: "800" },
  friendBadge: {
    alignSelf: "flex-start",
    marginTop: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  friendBadgeText: { ...typography.caption, fontWeight: "700", textTransform: "uppercase" },
  email: { ...typography.bodySm, marginTop: 2 },
  joinedRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 6 },
  joinedText: { ...typography.caption },
  block: {
    padding: space.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    marginBottom: space.md,
  },
  blockTitle: { ...typography.bodyMd, fontWeight: "700", marginBottom: 6 },
  bodyText: { ...typography.bodyMd, lineHeight: 22 },
  actions: { flexDirection: "row", gap: space.sm, marginTop: space.xs },
  mediaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    padding: space.sm,
    borderRadius: radii.md,
    borderWidth: 1,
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
  mediaTitle: { ...typography.bodyMd, fontWeight: "600" },
  muted: { ...typography.caption, marginTop: 2 },
});
