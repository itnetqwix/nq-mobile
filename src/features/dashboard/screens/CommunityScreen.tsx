import React, { useCallback, useMemo, useState } from "react";
import { TourTarget } from "../../onboarding/tour";
import { showResult } from "../../../lib/ui/resultPopup";
import { FlashList } from "@shopify/flash-list";
import { useDebouncedValue, SEARCH_API_DEBOUNCE_MS } from "../../../lib/timing";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
  CommunityCardSkeleton,
  ConfirmSheet,
  EmptyState,
  ImageWithSkeleton,
  MorphRefreshScrollSurface,
  PressableScale,
  SearchBar,
} from "../../../components/ui";
import { notify } from "../../../lib/ui/notify";
import { FLASHLIST_PERF_DEFAULTS } from "../../../lib/lists/flatListPerf";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { layout, radii, space, themedShadow, typography, useTheme, useThemeColors, useThemedStyles } from "../../../theme";
import { queryKeys } from "../../../lib/queryKeys";
import { useBlockedIdSet } from "../../safety/blockContact";
import { flatListKeyExtractor } from "../../../lib/lists/trainerListUtils";
import { getS3ImageUrl } from "../../../lib/imageUtils";
import { useHorizontalGutter } from "../../../lib/layout/useHorizontalGutter";
import { useAuth } from "../../auth/context/AuthContext";
import { useTrainerOnlineLookup } from "../hooks/useTrainerOnlineLookup";
import { useOnlinePresence } from "../../socket/useOnlinePresence";
import {
  isCommunityMemberLive,
  isCommunityTrainer,
} from "../lib/communityMemberPresence";
import {
  fetchFriends,
  fetchFriendRequests,
  fetchSentFriendRequests,
  postAcceptFriendRequest,
  postSendFriendRequest,
  postCancelFriendRequest,
  postRemoveFriend,
} from "../../home/api/homeApi";
import {
  NOTIFICATION_TYPES,
  useNotifications,
} from "../../notifications/NotificationContext";
import { useChatRoomChrome } from "../../chats/hooks/useChatRoomChrome";
import { ChatRoomScreen } from "../../chats/screens/ChatRoomScreen";
import type { PartnerPresenceSeed } from "../../chats/hooks/useChatPartnerPresence";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import type { MenuStackParamList } from "../../../navigation/types";
import { AccountType } from "../../../constants/accountType";
import { TraineeProfileModal } from "../../students/components/TraineeProfileModal";
import { TrainerProfileModal } from "../../bookexpert/components/TrainerProfileModal";
import { InstantLessonBookingWizardModal } from "../../instant-lesson/booking-wizard";
import { ScheduledBookingWizardModal } from "../../scheduled-booking/ScheduledBookingWizardModal";
import { Icon, type IconName } from "@/components/ui";
import { fetchCommunityUsers } from "../api/communityApi";
import { createOrGetConversation } from "../../chats/api/chatActionsApi";

type CommunityFilter = "all" | "trainers" | "trainees" | "online" | "friends";

const FILTERS: { key: CommunityFilter; icon: IconName; labelKey: string }[] = [
  { key: "all", icon: "people-outline", labelKey: "community.filterAll" },
  { key: "trainers", icon: "school-outline", labelKey: "community.filterTrainers" },
  { key: "trainees", icon: "fitness-outline", labelKey: "community.filterTrainees" },
  { key: "online", icon: "radio-button-on", labelKey: "community.filterOnline" },
  { key: "friends", icon: "heart-outline", labelKey: "community.filterFriends" },
];

function Avatar({ uri, name, size = 52 }: { uri?: string; name?: string; size?: number }) {
  const c = useThemeColors();
  const [failed, setFailed] = React.useState(false);
  const url = getS3ImageUrl(uri);
  React.useEffect(() => {
    setFailed(false);
  }, [uri]);
  if (!url || failed) {
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: c.brandNavy,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text style={[typography.bodyMdStrong, { color: c.brandTextOn, fontSize: Math.round(size * 0.38), lineHeight: Math.round(size * 0.5) }]}>
          {(name ?? "?")[0]?.toUpperCase()}
        </Text>
      </View>
    );
  }
  return (
    <ImageWithSkeleton
      uri={url}
      width={size}
      height={size}
      borderRadius={size / 2}
      resizeMode="cover"
      onLoadError={() => setFailed(true)}
    />
  );
}

type FriendStatus = "none" | "friends" | "request_sent" | "request_received";

function MemberCard({
  user,
  status,
  index,
  showOnline,
  onAction,
  onMessage,
  onPressProfile,
  actionBusy,
  messageBusy,
}: {
  user: any;
  status: FriendStatus;
  index: number;
  showOnline: boolean;
  onAction: (userId: string, action: string) => void;
  onMessage: (userId: string, name: string, picture?: string) => void;
  onPressProfile?: () => void;
  actionBusy: boolean;
  messageBusy: boolean;
}) {
  const { t } = useAppTranslation();
  const styles = useMemberStyles();
  const c = useThemeColors();
  const name = user?.fullname || user?.fullName || t("community.memberDefault");
  const role = String(user?.account_type || user?.accountType || "");
  const userId = String(user?._id ?? "");
  const isTrainer = isCommunityTrainer(user);
  const statusLabel =
    status === "friends"
      ? t("community.statusFriends", { defaultValue: "Friend" })
      : status === "request_sent"
        ? t("community.pending", { defaultValue: "Pending" })
        : status === "request_received"
          ? t("community.statusRequested", { defaultValue: "Requested" })
          : null;

  const roleLabel = isTrainer
    ? t("community.roleTrainer", { defaultValue: "Expert" })
    : t("community.roleTrainee", { defaultValue: "Enthusiast" });
  const liveLabel = showOnline
    ? isTrainer
      ? t("community.trainerOnline", { defaultValue: "Online now" })
      : t("community.memberActive", { defaultValue: "Active in app" })
    : null;
  const metaParts = [role ? roleLabel : null, liveLabel].filter(Boolean) as string[];

  return (
    <FadeInView index={index}>
      <View style={styles.card}>
        <Pressable
          onPress={onPressProfile}
          disabled={!onPressProfile}
          style={styles.identity}
          accessibilityRole={onPressProfile ? "button" : undefined}
          accessibilityLabel={name}
        >
          <View style={styles.avatarWrap}>
            <Avatar uri={user?.profile_picture} name={name} size={48} />
            {showOnline ? <View style={styles.onlineDot} /> : null}
          </View>
          <View style={styles.cardBody}>
            <Text style={styles.name} numberOfLines={1}>
              {name}
            </Text>
            {metaParts.length > 0 ? (
              <Text
                style={[styles.meta, showOnline && styles.metaLive]}
                numberOfLines={1}
              >
                {metaParts.join(" · ")}
              </Text>
            ) : null}
            {statusLabel ? (
              <View style={[styles.friendPill, status === "friends" ? styles.friendPillOn : styles.friendPillPending]}>
                <Text style={[styles.friendPillText, status === "friends" ? styles.friendPillTextOn : styles.friendPillTextPending]}>
                  {statusLabel}
                </Text>
              </View>
            ) : null}
          </View>
        </Pressable>
        <View style={styles.actions}>
          {status === "none" ? (
            <PressableScale
              style={styles.connectBtn}
              haptic="press"
              onPress={() => onAction(userId, "add")}
              disabled={actionBusy}
              accessibilityRole="button"
              accessibilityLabel={t("community.connect", { defaultValue: "Connect" })}
            >
              <Text style={styles.connectBtnText}>
                {t("community.connect", { defaultValue: "Connect" })}
              </Text>
            </PressableScale>
          ) : null}
          {status === "request_sent" ? (
            <Pressable
              style={({ pressed }) => [styles.pendingChip, pressed && { opacity: 0.9 }]}
              onPress={() => onAction(userId, "cancel")}
              disabled={actionBusy}
              accessibilityRole="button"
              accessibilityLabel={t("community.cancelRequestA11y", {
                defaultValue: "Cancel friend request",
              })}
            >
              <Icon name="time-outline" size={14} color={c.warning} />
              <Text style={styles.pendingChipText}>
                {t("community.pending", { defaultValue: "Pending" })}
              </Text>
            </Pressable>
          ) : null}
          {status === "request_received" ? (
            <PressableScale
              style={styles.connectBtn}
              haptic="press"
              onPress={() => onAction(userId, "accept")}
              disabled={actionBusy}
              accessibilityRole="button"
              accessibilityLabel={t("community.accept", { defaultValue: "Accept" })}
            >
              <Text style={styles.connectBtnText}>
                {t("community.accept", { defaultValue: "Accept" })}
              </Text>
            </PressableScale>
          ) : null}
          {status === "friends" ? (
            <>
              <Pressable
                style={({ pressed }) => [styles.iconBtn, styles.iconBtnFilled, pressed && { opacity: 0.9 }]}
                onPress={() => onMessage(userId, name, user?.profile_picture)}
                disabled={messageBusy}
                accessibilityRole="button"
                accessibilityLabel={t("community.messageA11y", {
                  defaultValue: "Message {{name}}",
                  name,
                })}
              >
                {messageBusy ? (
                  <ActivityIndicator size="small" color={c.brandNavy} />
                ) : (
                  <Icon name="chatbubble-outline" size={18} color={c.brandNavy} />
                )}
              </Pressable>
              <Pressable
                style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.9 }]}
                onPress={() => onAction(userId, "remove")}
                disabled={actionBusy}
                accessibilityRole="button"
                accessibilityLabel={t("community.removeA11y", {
                  defaultValue: "Remove {{name}} from friends",
                  name,
                })}
              >
                <Icon name="ellipsis-vertical" size={18} color={c.textMuted} />
              </Pressable>
            </>
          ) : null}
        </View>
      </View>
    </FadeInView>
  );
}

export function CommunityScreen() {
  const { t } = useAppTranslation();
  const gutter = useHorizontalGutter("md");
  const styles = useScreenStyles();
  const c = useThemeColors();
  const { user, accountType } = useAuth();
  const { emitNotification } = useNotifications();
  const queryClient = useQueryClient();
  const navigation = useNavigation<NativeStackNavigationProp<MenuStackParamList>>();
  const { isTrainerOnline } = useTrainerOnlineLookup();
  const { isOnline } = useOnlinePresence();

  const isMemberLive = useCallback(
    (user: any) =>
      isCommunityMemberLive(String(user?._id ?? ""), user, {
        isTrainerOnline,
        isSocketOnline: isOnline,
      }),
    [isTrainerOnline, isOnline]
  );
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<CommunityFilter>("all");
  const trimmedSearch = useDebouncedValue(search.trim(), SEARCH_API_DEBOUNCE_MS);
  const [actionBusy, setActionBusy] = useState(false);
  const [messageBusy, setMessageBusy] = useState(false);
  const [activeChat, setActiveChat] = useState<{
    conversationId: string;
    partner: { _id: string; fullname?: string; profile_picture?: string };
    partnerPresenceSeed?: PartnerPresenceSeed;
  } | null>(null);
  const [profileTarget, setProfileTarget] = useState<any | null>(null);
  const [trainerTarget, setTrainerTarget] = useState<any | null>(null);
  const [instantTrainer, setInstantTrainer] = useState<any | null>(null);
  const [scheduleTrainer, setScheduleTrainer] = useState<any | null>(null);
  useChatRoomChrome(!!activeChat);
  const currentUserId = String((user as any)?._id ?? (user as any)?.id ?? "");
  const isViewerTrainer = accountType === AccountType.TRAINER;

  const listPad = useMemo(
    () => ({
      ...gutter,
      paddingTop: space.sm,
      paddingBottom: space.xl,
      gap: space.sm,
    }),
    [gutter]
  );

  const blockedIds = useBlockedIdSet();
  const {
    data: allMembers = [],
    isLoading,
    isFetching,
    isRefetching,
    isError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.presence.community(trimmedSearch),
    queryFn: () => fetchCommunityUsers(trimmedSearch || undefined),
    staleTime: 120_000,
    placeholderData: (prev) => prev,
  });
  const members = useMemo(
    () => allMembers.filter((m: any) => !blockedIds.has(String(m._id))),
    [allMembers, blockedIds]
  );

  const { data: friends = [] } = useQuery({
    queryKey: queryKeys.friends.all,
    queryFn: fetchFriends,
    staleTime: 120_000,
  });

  const { data: incomingRequests = [] } = useQuery({
    queryKey: queryKeys.friends.requests,
    queryFn: fetchFriendRequests,
    staleTime: 60_000,
  });

  const { data: sentRequests = [] } = useQuery({
    queryKey: queryKeys.friends.sentRequests,
    queryFn: fetchSentFriendRequests,
    staleTime: 60_000,
  });

  const friendIds = useMemo(() => {
    const ids = new Set<string>();
    for (const f of friends) {
      const rid = f?.receiverId?._id ?? f?.receiverId ?? f?._id;
      const sid = f?.senderId?._id ?? f?.senderId;
      if (rid) ids.add(String(rid));
      if (sid) ids.add(String(sid));
    }
    ids.delete(currentUserId);
    return ids;
  }, [friends, currentUserId]);

  const sentRequestIds = useMemo(
    () => new Set(sentRequests.map((r) => String(r?.receiverId?._id ?? r?.receiverId))),
    [sentRequests]
  );

  const receivedRequestByUserId = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of incomingRequests) {
      const sid = r?.senderId?._id ?? r?.senderId;
      const rid = r?.receiverId?._id ?? r?.receiverId;
      if (sid && rid && String(rid) === currentUserId) {
        map.set(String(sid), String(r._id ?? r.id ?? ""));
      }
    }
    return map;
  }, [incomingRequests, currentUserId]);

  const [statusOverrides, setStatusOverrides] = useState<Record<string, FriendStatus>>({});
  const [removeTarget, setRemoveTarget] = useState<string | null>(null);
  const getStatus = useCallback(
    (userId: string): FriendStatus => {
      const override = statusOverrides[userId];
      if (override) return override;
      if (friendIds.has(userId)) return "friends";
      if (sentRequestIds.has(userId)) return "request_sent";
      if (receivedRequestByUserId.has(userId)) return "request_received";
      return "none";
    },
    [statusOverrides, friendIds, sentRequestIds, receivedRequestByUserId]
  );

  const filteredMembers = useMemo(() => {
    let rows = members.filter((m: any) => String(m._id) !== currentUserId);
    if (filter === "trainers") {
      rows = rows.filter((m) => String(m.account_type ?? m.accountType) === "Trainer");
    } else if (filter === "trainees") {
      rows = rows.filter((m) => String(m.account_type ?? m.accountType) === "Trainee");
    } else if (filter === "online") {
      rows = rows.filter((m) => isMemberLive(m));
    } else if (filter === "friends") {
      rows = rows.filter((m) => friendIds.has(String(m._id)));
    }
    return rows;
  }, [members, currentUserId, filter, friendIds, isMemberLive]);

  const communityStats = useMemo(() => {
    const others = members.filter((m: any) => String(m._id) !== currentUserId);
    const online = others.filter((m) => isMemberLive(m)).length;
    const trainers = others.filter((m) => isCommunityTrainer(m)).length;
    const incoming = [...receivedRequestByUserId.keys()].length;
    return {
      members: others.length,
      online,
      trainers,
      friends: friendIds.size,
      incoming,
    };
  }, [members, currentUserId, isMemberLive, friendIds, receivedRequestByUserId]);

  const featuredCoaches = useMemo(() => {
    const trainers = members.filter(
      (m: any) => String(m._id) !== currentUserId && isCommunityTrainer(m)
    );
    const featured = trainers.filter((m: any) => m?.featured_by_netqwix === true);
    const live = trainers.filter((m) => isMemberLive(m));
    const pool =
      featured.length > 0 ? featured : live.length > 0 ? live : trainers;
    return pool.slice(0, 5);
  }, [members, currentUserId, isMemberLive]);

  const filterCounts = useMemo<Record<CommunityFilter, number>>(() => {
    const others = members.filter((m: any) => String(m._id) !== currentUserId);
    return {
      all: others.length,
      trainers: others.filter((m: any) => isCommunityTrainer(m)).length,
      trainees: others.filter((m: any) => !isCommunityTrainer(m)).length,
      online: others.filter((m: any) => isMemberLive(m)).length,
      friends: others.filter((m: any) => friendIds.has(String(m._id))).length,
    };
  }, [members, currentUserId, isMemberLive, friendIds]);

  const openInviteFriends = useCallback(() => {
    navigation.navigate("DashboardFeature", {
      featureId: "friends",
      friendsTab: "invite",
    } as any);
  }, [navigation]);

  const invalidateAll = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.friends.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.friends.requests }),
      queryClient.invalidateQueries({ queryKey: queryKeys.friends.sentRequests }),
      queryClient.invalidateQueries({ queryKey: queryKeys.presence.communityAll }),
    ]);

  const setOverride = (userId: string, status: FriendStatus | null) =>
    setStatusOverrides((prev) => {
      const next = { ...prev };
      if (status) next[userId] = status;
      else delete next[userId];
      return next;
    });

  /** Show the expected status immediately; drop the override once fresh data lands. */
  const runOptimistic = async (userId: string, optimistic: FriendStatus, request: () => Promise<unknown>) => {
    setOverride(userId, optimistic);
    try {
      await request();
      return true;
    } catch (e: any) {
      notify.error(e?.response?.data?.message ?? e?.message ?? t("community.errorGeneric"));
      return false;
    } finally {
      await invalidateAll().catch(() => {});
      setOverride(userId, null);
    }
  };

  const handleAction = useCallback(
    async (userId: string, action: string) => {
      if (action === "remove") {
        setRemoveTarget(userId);
        return;
      }
      setActionBusy(true);
      try {
        if (action === "add") {
          const ok = await runOptimistic(userId, "request_sent", () => postSendFriendRequest(userId));
          if (!ok) return;
          emitNotification({
            title: "Friend Request",
            description: "You have a new friend request.",
            receiverId: userId,
            type: NOTIFICATION_TYPES.TRANSCATIONAL,
          });
          notify.success(t("community.sentBody"), {
            action: {
              label: t("common.undo", { defaultValue: "Undo" }),
              onPress: () => void runOptimistic(userId, "none", () => postCancelFriendRequest(userId)),
            },
          });
        } else if (action === "cancel") {
          if (await runOptimistic(userId, "none", () => postCancelFriendRequest(userId))) {
            notify.info(t("community.cancelledBody"));
          }
        } else if (action === "accept") {
          const requestId = receivedRequestByUserId.get(userId);
          const ok = await runOptimistic(userId, "friends", async () => {
            if (requestId) await postAcceptFriendRequest(requestId);
          });
          if (ok) showResult("success", t("decisions.friendAccepted"));
        }
      } finally {
        setActionBusy(false);
      }
    },
    [emitNotification, receivedRequestByUserId, t]
  );

  const confirmRemove = () => {
    const userId = removeTarget;
    setRemoveTarget(null);
    if (userId) void runOptimistic(userId, "none", () => postRemoveFriend(userId));
  };

  const handleMessage = useCallback(
    async (userId: string, name: string, picture?: string) => {
      setMessageBusy(true);
      try {
        const convId = await createOrGetConversation(userId);
        if (convId) {
          queryClient.invalidateQueries({ queryKey: queryKeys.chats.conversations });
          setActiveChat({
            conversationId: convId,
            partner: { _id: userId, fullname: name, profile_picture: picture },
            partnerPresenceSeed: { isOnline: isOnline(userId) },
          });
        }
      } catch (e: any) {
        const msg =
          e?.response?.data?.message ??
          e?.response?.data?.error ??
          e?.message ??
          t("community.openChatError");
        notify.error(String(msg));
      } finally {
        setMessageBusy(false);
      }
    },
    [isOnline, queryClient, t]
  );

  if (activeChat) {
    return (
      <ChatRoomScreen
        conversationId={activeChat.conversationId}
        partner={activeChat.partner}
        partnerPresenceSeed={activeChat.partnerPresenceSeed}
        onGoBack={() => {
          setActiveChat(null);
          queryClient.invalidateQueries({ queryKey: queryKeys.chats.conversations });
        }}
      />
    );
  }

  if (isLoading) {
    return (
      <View style={[styles.root, gutter, { paddingTop: space.md }]}>
        <CommunityCardSkeleton rows={3} />
      </View>
    );
  }

  const showFeatured =
    filter === "all" && !trimmedSearch && featuredCoaches.length > 0;

  const listHeader = (
    <View style={styles.headerStack}>
      {/* Pulse strip — fixed four slots so nothing jumps */}
      <View style={styles.statStrip}>
        {(
          [
            ["statOnline", "Online", communityStats.online],
            ["statExperts", "Experts", communityStats.trainers],
            ["statFriends", "Friends", communityStats.friends],
            ["statRequests", "Requests", communityStats.incoming],
          ] as const
        ).map(([key, fallback, value], i) => (
          <View key={key} style={[styles.statCell, i > 0 && styles.statCellDivider]}>
            <Text style={styles.statValue}>{value}</Text>
            <Text style={styles.statLabel}>
              {t(`community.${key}`, { defaultValue: fallback })}
            </Text>
          </View>
        ))}
      </View>

      {showFeatured ? (
        <View style={styles.featuredBlock}>
          <Text style={styles.sectionTitle} accessibilityRole="header">
            {t("community.featuredCoaches", { defaultValue: "Featured experts" })}
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.featuredRail}
            keyboardShouldPersistTaps="handled"
          >
            {featuredCoaches.map((coach: any) => {
              const name = coach?.fullname || coach?.fullName || t("community.memberDefault");
              const uid = String(coach._id ?? "");
              const live = isMemberLive(coach);
              const status = getStatus(uid);
              return (
                <View key={uid} style={styles.featuredCard}>
                  <View style={styles.avatarWrap}>
                    <Avatar uri={coach?.profile_picture} name={name} size={56} />
                    {live ? <View style={styles.onlineDot} /> : null}
                  </View>
                  <Text style={styles.featuredName} numberOfLines={1}>
                    {name}
                  </Text>
                  <Text style={[styles.featuredMeta, live && styles.featuredMetaLive]} numberOfLines={1}>
                    {live
                      ? t("community.trainerOnline", { defaultValue: "Online now" })
                      : t("community.roleTrainer", { defaultValue: "Expert" })}
                  </Text>
                  {status === "none" || status === "request_received" ? (
                    <Pressable
                      style={({ pressed }) => [styles.connectOutline, pressed && { opacity: 0.9 }]}
                      onPress={() => handleAction(uid, status === "none" ? "add" : "accept")}
                      disabled={actionBusy}
                      accessibilityRole="button"
                    >
                      <Text style={styles.connectOutlineText}>
                        {status === "none"
                          ? t("community.connect", { defaultValue: "Connect" })
                          : t("community.accept", { defaultValue: "Accept" })}
                      </Text>
                    </Pressable>
                  ) : status === "friends" ? (
                    <Pressable
                      style={({ pressed }) => [styles.connectOutline, pressed && { opacity: 0.9 }]}
                      onPress={() => handleMessage(uid, name, coach?.profile_picture)}
                      disabled={messageBusy}
                      accessibilityRole="button"
                    >
                      <Text style={styles.connectOutlineText}>
                        {t("community.message", { defaultValue: "Message" })}
                      </Text>
                    </Pressable>
                  ) : (
                    <Text style={styles.pendingMini}>
                      {t("community.pending", { defaultValue: "Pending" })}
                    </Text>
                  )}
                </View>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tagRow}
        keyboardShouldPersistTaps="handled"
      >
        {FILTERS.map((f) => {
          const on = filter === f.key;
          return (
            <Pressable
              key={f.key}
              style={[styles.tagChip, on && styles.tagChipOn]}
              onPress={() => setFilter(f.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.tagLabel, on && styles.tagLabelOn]}>
                {t(f.labelKey, { defaultValue: f.key })}
              </Text>
              <Text style={[styles.tagCount, on && styles.tagLabelOn]}>
                {filterCounts[f.key]}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.listSectionHead}>
        <Text style={styles.sectionTitle} accessibilityRole="header">
          {filter === "friends"
            ? t("community.activeNetwork", {
                defaultValue: "Your friends ({{count}})",
                count: filteredMembers.length,
              })
            : filter === "online"
              ? t("community.liveNow", {
                  defaultValue: "Live now ({{count}})",
                  count: filteredMembers.length,
                })
              : t("community.discoverPeers", {
                  defaultValue: "Discover ({{count}})",
                  count: filteredMembers.length,
                })}
        </Text>
        {isFetching && !isLoading ? (
          <ActivityIndicator size="small" color={c.brandNavy} />
        ) : null}
      </View>
    </View>
  );

  /** Live member stats + invite — not a second page title. */
  const pageHeadEl = (
      <View style={[styles.pageHead, gutter]}>
        <Text style={styles.pageSub} numberOfLines={1}>
          {t("community.pageSub", {
            defaultValue: "{{online}} active now · {{members}} members",
            online: communityStats.online,
            members: communityStats.members,
          })}
        </Text>
        <Pressable
          style={({ pressed }) => [styles.inviteBtn, pressed && { opacity: 0.9 }]}
          onPress={openInviteFriends}
          accessibilityRole="button"
        >
          <Icon name="person-add-outline" size={16} color={c.brandNavy} />
          <Text style={styles.inviteBtnText}>
            {t("community.inviteFriends", { defaultValue: "Invite" })}
          </Text>
        </Pressable>
      </View>
  );

  return (
    <View style={styles.root}>
      <TourTarget id="community.search">
        <View style={[styles.searchWrap, gutter]}>
          <SearchBar
            value={search}
            onChangeText={setSearch}
            placeholder={t("community.searchPlaceholder", {
              defaultValue: "Search by name or skill",
            })}
            clearLabel={t("common.clear", { defaultValue: "Clear search" })}
          />
        </View>
      </TourTarget>

      <MorphRefreshScrollSurface
        style={{ flex: 1 }}
        onRefresh={refetch}
        externalRefreshing={isRefetching}
        tintColor={c.brandNavy}
      >
        {({ refreshControl, onScroll, scrollEventThrottle }) => (
          <FlashList
            keyboardShouldPersistTaps="handled"
            data={filteredMembers}
            keyExtractor={flatListKeyExtractor}
            renderItem={({ item, index }) => {
              const memberId = String(item._id);
              const memberIsTrainer = isCommunityTrainer(item);
              const openProfile = memberIsTrainer
                ? () => setTrainerTarget(item)
                : () => setProfileTarget(item);
              return (
              <MemberCard
                user={item}
                index={index}
                status={getStatus(memberId)}
                showOnline={isMemberLive(item)}
                onAction={handleAction}
                onMessage={handleMessage}
                onPressProfile={openProfile}
                actionBusy={actionBusy}
                messageBusy={messageBusy}
              />
              );
            }}
            contentContainerStyle={listPad}
            refreshControl={refreshControl}
            onScroll={onScroll}
            scrollEventThrottle={scrollEventThrottle}
            ListHeaderComponent={
              <>
                {pageHeadEl}
                {listHeader}
              </>
            }
            {...FLASHLIST_PERF_DEFAULTS}
            ListEmptyComponent={
              isError ? (
                <EmptyState
                  icon="cloud-offline-outline"
                  title={t("community.errorTitle", { defaultValue: "Couldn't load members" })}
                  description={t("community.errorDescription", {
                    defaultValue: "Check your connection and try again.",
                  })}
                  actionLabel={t("common.retry", { defaultValue: "Retry" })}
                  onAction={() => void refetch()}
                />
              ) : (
                <EmptyState
                  icon="people-outline"
                  title={
                    filter === "friends" && !trimmedSearch
                      ? t("community.emptyFriendsTitle", { defaultValue: "No friends yet" })
                      : t("community.emptyTitle")
                  }
                  description={
                    filter === "friends" && !trimmedSearch
                      ? t("community.emptyFriendsDescription", {
                          defaultValue: "Connect with members and they will show up here.",
                        })
                      : filter === "online"
                        ? t("community.emptyOnlineDescription", {
                            defaultValue:
                              "No experts are available for instant lessons right now, and no enthusiasts are active in the app.",
                          })
                        : trimmedSearch
                          ? t("community.emptySearchDescription", { query: truncatedSearchSafe(trimmedSearch) })
                          : t("community.emptyDescription")
                  }
                  actionLabel={
                    trimmedSearch || filter !== "all"
                      ? t("community.clearFilters", { defaultValue: "Clear search & filters" })
                      : undefined
                  }
                  onAction={
                    trimmedSearch || filter !== "all"
                      ? () => {
                          setSearch("");
                          setFilter("all");
                        }
                      : undefined
                  }
                />
              )
            }
          />
        )}
      </MorphRefreshScrollSurface>

      <ConfirmSheet
        visible={!!removeTarget}
        title={t("community.removeTitle")}
        description={t("community.removeBody")}
        confirmLabel={t("community.remove")}
        cancelLabel={t("community.no")}
        destructive
        onConfirm={confirmRemove}
        onCancel={() => setRemoveTarget(null)}
      />

      <TrainerProfileModal
        visible={!!trainerTarget}
        trainer={trainerTarget}
        onDismiss={() => setTrainerTarget(null)}
        onInstant={(tr) => setInstantTrainer(tr)}
        onSchedule={(tr) => setScheduleTrainer(tr)}
      />
      {!isViewerTrainer ? (
        <>
          <InstantLessonBookingWizardModal
            visible={!!instantTrainer}
            trainer={instantTrainer}
            onDismiss={() => setInstantTrainer(null)}
          />
          <ScheduledBookingWizardModal
            visible={!!scheduleTrainer}
            trainer={scheduleTrainer}
            onBooked={() => {
              try {
                navigation.getParent()?.navigate("Schedule" as never);
              } catch {
                /* stay on community */
              }
            }}
            onDismiss={() => setScheduleTrainer(null)}
          />
        </>
      ) : null}

      {profileTarget ? (
        <TraineeProfileModal
          visible
          trainee={profileTarget}
          friendStatus={getStatus(String(profileTarget._id ?? ""))}
          onDismiss={() => setProfileTarget(null)}
          onMessage={
            isViewerTrainer
              ? undefined
              : () => {
                  const id = String(profileTarget._id ?? "");
                  const name = String(profileTarget.fullname ?? profileTarget.fullName ?? "");
                  void handleMessage(id, name, profileTarget.profile_picture);
                }
          }
        />
      ) : null}
    </View>
  );
}

function truncatedSearchSafe(q: string) {
  return q.length > 40 ? `${q.slice(0, 40)}…` : q;
}

function useScreenStyles() {
  const { scheme } = useTheme();
  const isDark = scheme === "dark";
  return useThemedStyles((palette) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: palette.background },
      pageHead: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        paddingTop: space.md,
        paddingBottom: space.sm,
      },
      pageSub: { flex: 1, minWidth: 0, ...typography.bodySm, color: palette.textMuted },
      inviteBtn: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.xs,
        minHeight: layout.minTapTarget,
        paddingHorizontal: space.md,
        borderRadius: radii.pill,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.surfaceElevated,
      },
      inviteBtnText: { ...typography.label, color: palette.brandNavy },
      searchWrap: { paddingBottom: space.sm },
      headerStack: { gap: space.md, marginBottom: space.sm },
      statStrip: {
        flexDirection: "row",
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.xl,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
        paddingVertical: space.md,
        ...themedShadow("sm", isDark),
      },
      statCell: { flex: 1, alignItems: "center", gap: 2 },
      statCellDivider: {
        borderLeftWidth: StyleSheet.hairlineWidth,
        borderLeftColor: palette.border,
      },
      statValue: { ...typography.amountMd, color: palette.textHeading },
      statLabel: { ...typography.caption, color: palette.textMuted },
      featuredBlock: { gap: space.sm },
      sectionTitle: { ...typography.titleSm, color: palette.textHeading },
      featuredRail: { gap: space.sm, paddingRight: space.md },
      featuredCard: {
        width: 144,
        alignItems: "center",
        gap: space.xs,
        padding: space.md,
        borderRadius: radii.xl,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
        backgroundColor: palette.surfaceElevated,
      },
      featuredName: { ...typography.subtitle, color: palette.textHeading, textAlign: "center" },
      featuredMeta: { ...typography.caption, color: palette.textMuted },
      featuredMetaLive: { color: palette.success },
      connectOutline: {
        minHeight: 36,
        justifyContent: "center",
        marginTop: space.xs,
        paddingHorizontal: space.md,
        borderWidth: 1,
        borderColor: palette.brandAccent,
        borderRadius: radii.pill,
      },
      connectOutlineText: { ...typography.captionStrong, color: palette.brandAccent },
      pendingMini: {
        ...typography.captionStrong,
        color: palette.warning,
        marginTop: space.xs,
        minHeight: 36,
        textAlignVertical: "center",
        lineHeight: 36,
      },
      avatarWrap: { position: "relative" },
      onlineDot: {
        position: "absolute",
        right: 0,
        bottom: 0,
        width: 12,
        height: 12,
        borderRadius: 6,
        backgroundColor: palette.success,
        borderWidth: 2,
        borderColor: palette.surfaceElevated,
      },
      tagRow: { flexDirection: "row", gap: space.sm, paddingRight: space.md },
      tagChip: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.xs,
        minHeight: 40,
        paddingHorizontal: space.md,
        borderRadius: radii.pill,
        backgroundColor: palette.surfaceMuted,
      },
      tagChipOn: { backgroundColor: palette.brandNavy },
      tagLabel: { ...typography.label, color: palette.text },
      tagCount: { ...typography.caption, color: palette.textMuted },
      tagLabelOn: { color: palette.brandTextOn },
      listSectionHead: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginTop: space.xs,
      },
    })
  );
}

function useMemberStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      card: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.xl,
        paddingVertical: space.smd,
        paddingHorizontal: space.md,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
      },
      identity: {
        flex: 1,
        minWidth: 0,
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
      },
      avatarWrap: { position: "relative" },
      onlineDot: {
        position: "absolute",
        right: 0,
        bottom: 0,
        width: 12,
        height: 12,
        borderRadius: 6,
        backgroundColor: palette.success,
        borderWidth: 2,
        borderColor: palette.surfaceElevated,
      },
      cardBody: { flex: 1, minWidth: 0, gap: 2 },
      name: { ...typography.subtitle, color: palette.textHeading },
      meta: { ...typography.caption, color: palette.textMuted },
      metaLive: { color: palette.success },
      friendPill: {
        alignSelf: "flex-start",
        paddingHorizontal: space.sm,
        paddingVertical: 2,
        borderRadius: radii.pill,
        marginTop: 2,
      },
      friendPillOn: { backgroundColor: palette.successSubtle },
      friendPillPending: { backgroundColor: palette.warningSubtle ?? palette.surfaceMuted },
      friendPillText: { ...typography.micro },
      friendPillTextOn: { color: palette.success },
      friendPillTextPending: { color: palette.warning },
      actions: { flexDirection: "row", alignItems: "center", gap: space.xs },
      connectBtn: {
        minHeight: layout.minTapTarget,
        justifyContent: "center",
        paddingHorizontal: space.md,
        borderRadius: radii.pill,
        backgroundColor: palette.brandNavy,
      },
      connectBtnText: { ...typography.label, color: palette.brandTextOn },
      pendingChip: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.xs,
        minHeight: layout.minTapTarget,
        paddingHorizontal: space.md,
        borderRadius: radii.pill,
        backgroundColor: palette.warningSubtle,
        borderWidth: 1,
        borderColor: palette.warning,
      },
      pendingChipText: { ...typography.label, color: palette.warning },
      iconBtn: {
        width: layout.minTapTarget,
        height: layout.minTapTarget,
        borderRadius: layout.minTapTarget / 2,
        alignItems: "center",
        justifyContent: "center",
      },
      iconBtnFilled: {
        backgroundColor: palette.brandSubtle,
        borderWidth: 1,
        borderColor: palette.border,
      },
    })
  );
}
