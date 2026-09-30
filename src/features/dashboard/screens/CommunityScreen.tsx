import React, { useCallback, useMemo, useState } from "react";
import { FlashList } from "@shopify/flash-list";
import { useDebouncedValue, SEARCH_API_DEBOUNCE_MS } from "../../../lib/timing";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
} from "../../../components/ui";
import { notify } from "../../../lib/ui/notify";
import { FLASHLIST_PERF_DEFAULTS } from "../../../lib/lists/flatListPerf";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { radii, space, themedShadow, typography, useTheme, useThemeColors, useThemedStyles } from "../../../theme";
import { queryKeys } from "../../../lib/queryKeys";
import { flatListKeyExtractor } from "../../../lib/lists/trainerListUtils";
import { getS3ImageUrl } from "../../../lib/imageUtils";
import { useHorizontalGutter } from "../../../lib/layout/useHorizontalGutter";
import { apiClient } from "../../../api/client";
import { API_ROUTES } from "../../../config/apiRoutes";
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
import { useAppTranslation } from "@/i18n/useAppTranslation";
import type { MenuStackParamList } from "../../../navigation/types";
import { AccountType } from "../../../constants/accountType";
import { TraineeProfileModal } from "../../students/components/TraineeProfileModal";
import { Icon, type IconName } from "@/components/ui";

type CommunityFilter = "all" | "trainers" | "trainees" | "online" | "friends";

const FILTERS: { key: CommunityFilter; icon: IconName; labelKey: string }[] = [
  { key: "all", icon: "people-outline", labelKey: "community.filterAll" },
  { key: "trainers", icon: "school-outline", labelKey: "community.filterTrainers" },
  { key: "trainees", icon: "fitness-outline", labelKey: "community.filterTrainees" },
  { key: "online", icon: "radio-button-on", labelKey: "community.filterOnline" },
  { key: "friends", icon: "heart-outline", labelKey: "community.filterFriends" },
];

async function fetchCommunityUsers(search?: string): Promise<any[]> {
  const res = await apiClient.get(API_ROUTES.user.getAllUsers, {
    params: search ? { search } : undefined,
  });
  const body = res.data;
  if (Array.isArray(body)) return body;
  if (body && typeof body === "object") {
    const nested = (body as Record<string, unknown>).data ?? (body as Record<string, unknown>).result;
    if (Array.isArray(nested)) return nested;
  }
  return [];
}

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
        <Text style={{ color: c.brandTextOn, fontWeight: "700", fontSize: size * 0.38 }}>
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

  return (
    <FadeInView index={index}>
      <View style={styles.card}>
        <Pressable
          onPress={onPressProfile}
          disabled={!onPressProfile}
          style={styles.avatarWrap}
          accessibilityRole={onPressProfile ? "button" : undefined}
        >
          <Avatar uri={user?.profile_picture} name={name} size={52} />
          {showOnline ? <View style={styles.onlineDot} /> : null}
        </Pressable>
        <Pressable
          onPress={onPressProfile}
          disabled={!onPressProfile}
          style={styles.cardBody}
          accessibilityRole={onPressProfile ? "button" : undefined}
        >
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          {!!role ? (
            <View style={[styles.rolePill, isTrainer ? styles.roleTrainer : styles.roleTrainee]}>
              <Text style={[styles.roleText, isTrainer ? styles.roleTrainerText : styles.roleTraineeText]}>
                {isTrainer ? t("community.roleTrainer", { defaultValue: "Expert" }) : t("community.roleTrainee", { defaultValue: "Enthusiast" })}
              </Text>
            </View>
          ) : null}
          {statusLabel ? (
            <View style={[styles.friendPill, status === "friends" ? styles.friendPillOn : styles.friendPillPending]}>
              <Text style={[styles.friendPillText, status === "friends" ? styles.friendPillTextOn : styles.friendPillTextPending]}>
                {statusLabel}
              </Text>
            </View>
          ) : null}
          {showOnline ? (
            <Text style={styles.liveStatus} numberOfLines={1}>
              {isTrainer
                ? t("community.trainerOnline", {
                    defaultValue: "Online now",
                  })
                : t("community.memberActive", { defaultValue: "Active in app" })}
            </Text>
          ) : null}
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
            >
              <Text style={styles.connectBtnText}>
                {t("community.accept", { defaultValue: "Accept" })}
              </Text>
            </PressableScale>
          ) : null}
          {status === "friends" ? (
            <>
              <Pressable
                style={({ pressed }) => [styles.messageBtn, pressed && { opacity: 0.9 }]}
                onPress={() => onMessage(userId, name, user?.profile_picture)}
                disabled={messageBusy}
              >
                {messageBusy ? (
                  <ActivityIndicator size="small" color={c.brandNavy} />
                ) : (
                  <Icon name="chatbubble-outline" size={16} color={c.brandNavy} />
                )}
              </Pressable>
              <Pressable
                style={({ pressed }) => [styles.iconGhostBtn, pressed && { opacity: 0.9 }]}
                onPress={() => onAction(userId, "remove")}
                disabled={actionBusy}
              >
                <Icon name="ellipsis-vertical" size={16} color={c.textMuted} />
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
  const { isOnline: isSocketOnline } = useOnlinePresence();

  const isMemberLive = useCallback(
    (user: any) =>
      isCommunityMemberLive(String(user?._id ?? ""), user, {
        isTrainerOnline,
        isSocketOnline,
      }),
    [isTrainerOnline, isSocketOnline]
  );
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<CommunityFilter>("all");
  const trimmedSearch = useDebouncedValue(search.trim(), SEARCH_API_DEBOUNCE_MS);
  const [actionBusy, setActionBusy] = useState(false);
  const [messageBusy, setMessageBusy] = useState(false);
  const [activeChat, setActiveChat] = useState<{
    conversationId: string;
    partner: { _id: string; fullname?: string; profile_picture?: string };
  } | null>(null);
  const [profileTarget, setProfileTarget] = useState<any | null>(null);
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

  const { data: members = [], isLoading, isRefetching, refetch } = useQuery({
    queryKey: queryKeys.presence.community(trimmedSearch),
    queryFn: () => fetchCommunityUsers(trimmedSearch || undefined),
    staleTime: 120_000,
  });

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

  const sentRequestIds = useMemo(() => {
    const ids = new Set<string>();
    for (const r of incomingRequests) {
      const sid = r?.senderId?._id ?? r?.senderId;
      if (sid && String(sid) === currentUserId) {
        const rid = r?.receiverId?._id ?? r?.receiverId;
        if (rid) ids.add(String(rid));
      }
    }
    return ids;
  }, [incomingRequests, currentUserId]);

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

  const openInviteFriends = useCallback(() => {
    navigation.navigate("DashboardFeature", {
      featureId: "friends",
      friendsTab: "invite",
    } as any);
  }, [navigation]);

  const openFindExperts = useCallback(() => {
    setFilter("trainers");
  }, []);

  const invalidateAll = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.friends.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.friends.requests }),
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
          if (ok) notify.success(t("community.acceptedBody", { defaultValue: "You are now friends." }));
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
        const res = await apiClient.post(API_ROUTES.chat.conversation, {
          otherUserId: userId,
          participantId: userId,
        });
        const body = (res as any)?.data ?? res;
        const conversation = body?.data ?? body?.result ?? body;
        const convId = conversation?._id ?? conversation?.conversationId;
        if (convId) {
          queryClient.invalidateQueries({ queryKey: queryKeys.chats.conversations });
          setActiveChat({
            conversationId: convId,
            partner: { _id: userId, fullname: name, profile_picture: picture },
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
    [queryClient, t]
  );

  if (activeChat) {
    return (
      <ChatRoomScreen
        conversationId={activeChat.conversationId}
        partner={activeChat.partner}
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

  const listHeader = (
    <View style={styles.headerStack}>
      {/* Hero — community pulse from real counts */}
      <View style={styles.hero}>
        <Text style={styles.heroTitle}>
          {t("community.heroTitle", { defaultValue: "NQ Community Hub" })}
        </Text>
        <Text style={styles.heroBody}>
          {t("community.heroBody", {
            defaultValue:
              "Connect with experts and enthusiasts. {{online}} active now · {{members}} members.",
            online: communityStats.online,
            members: communityStats.members,
          })}
        </Text>
        <View style={styles.heroActions}>
          <Pressable
            style={({ pressed }) => [styles.heroPrimary, pressed && { opacity: 0.92 }]}
            onPress={openFindExperts}
          >
            <Text style={styles.heroPrimaryText}>
              {t("community.findExperts", { defaultValue: "Find Experts" })}
            </Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.heroGhost, pressed && { opacity: 0.92 }]}
            onPress={openInviteFriends}
          >
            <Text style={styles.heroGhostText}>
              {t("community.inviteFriends", { defaultValue: "Invite Friends" })}
            </Text>
          </Pressable>
        </View>
        <View style={styles.statRow}>
          <View style={styles.statChip}>
            <Text style={styles.statValue}>{communityStats.online}</Text>
            <Text style={styles.statLabel}>{t("community.statOnline", { defaultValue: "Online" })}</Text>
          </View>
          <View style={styles.statChip}>
            <Text style={styles.statValue}>{communityStats.trainers}</Text>
            <Text style={styles.statLabel}>{t("community.statExperts", { defaultValue: "Experts" })}</Text>
          </View>
          <View style={styles.statChip}>
            <Text style={styles.statValue}>{communityStats.friends}</Text>
            <Text style={styles.statLabel}>{t("community.statFriends", { defaultValue: "Friends" })}</Text>
          </View>
          {communityStats.incoming > 0 ? (
            <View style={[styles.statChip, styles.statChipAccent]}>
              <Text style={styles.statValue}>{communityStats.incoming}</Text>
              <Text style={styles.statLabel}>
                {t("community.statRequests", { defaultValue: "Requests" })}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* Featured coaches — real trainer members */}
      {featuredCoaches.length > 0 ? (
        <View style={styles.featuredBlock}>
          <Text style={styles.sectionTitle}>
            {t("community.featuredCoaches", { defaultValue: "Featured Experts" })}
          </Text>
          {featuredCoaches.map((coach: any) => {
            const name = coach?.fullname || coach?.fullName || t("community.memberDefault");
            const uid = String(coach._id ?? "");
            const live = isMemberLive(coach);
            const status = getStatus(uid);
            return (
              <View key={uid} style={styles.featuredRow}>
                <View style={styles.avatarWrap}>
                  <Avatar uri={coach?.profile_picture} name={name} size={48} />
                  {live ? <View style={styles.onlineDot} /> : null}
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.featuredName} numberOfLines={1}>
                    {name}
                  </Text>
                  <Text style={styles.featuredMeta} numberOfLines={1}>
                    {live
                      ? t("community.trainerAvailable", {
                          defaultValue: "Available for instant lesson",
                        })
                      : t("community.roleTrainer", { defaultValue: "Expert" })}
                  </Text>
                </View>
                {status === "none" ? (
                  <Pressable
                    style={({ pressed }) => [styles.connectOutline, pressed && { opacity: 0.9 }]}
                    onPress={() => handleAction(uid, "add")}
                    disabled={actionBusy}
                  >
                    <Text style={styles.connectOutlineText}>
                      {t("community.connect", { defaultValue: "Connect" })}
                    </Text>
                  </Pressable>
                ) : status === "friends" ? (
                  <Pressable
                    style={({ pressed }) => [styles.messageBtn, pressed && { opacity: 0.9 }]}
                    onPress={() => handleMessage(uid, name, coach?.profile_picture)}
                    disabled={messageBusy}
                  >
                    <Icon name="chatbubble-outline" size={16} color={c.brandNavy} />
                  </Pressable>
                ) : status === "request_received" ? (
                  <Pressable
                    style={({ pressed }) => [styles.connectOutline, pressed && { opacity: 0.9 }]}
                    onPress={() => handleAction(uid, "accept")}
                    disabled={actionBusy}
                  >
                    <Text style={styles.connectOutlineText}>
                      {t("community.accept", { defaultValue: "Accept" })}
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
        </View>
      ) : null}

      {/* Navy hub CTA */}
      <View style={styles.hubCard}>
        <Text style={styles.hubTitle}>
          {t("community.hubTitle", { defaultValue: "Grow your network" })}
        </Text>
        <Text style={styles.hubBody}>
          {t("community.hubBody", {
            defaultValue:
              "{{friends}} friends connected. Invite athletes and book sessions together.",
            friends: communityStats.friends,
          })}
        </Text>
        <View style={styles.hubAvatars}>
          {filteredMembers.slice(0, 4).map((m: any) => (
            <View key={String(m._id)} style={styles.hubAvatarWrap}>
              <Avatar
                uri={m?.profile_picture}
                name={m?.fullname || m?.fullName}
                size={28}
              />
            </View>
          ))}
          {communityStats.members > 4 ? (
            <View style={styles.hubMore}>
              <Text style={styles.hubMoreText}>+{Math.min(communityStats.members - 4, 99)}</Text>
            </View>
          ) : null}
        </View>
        <Pressable
          style={({ pressed }) => [styles.hubBtn, pressed && { opacity: 0.92 }]}
          onPress={openInviteFriends}
        >
          <Text style={styles.hubBtnText}>
            {t("community.inviteFriends", { defaultValue: "Invite Friends" })}
          </Text>
        </Pressable>
      </View>

      {/* Popular filters as tags */}
      <Text style={styles.sectionTitle}>
        {t("community.browseBy", { defaultValue: "Browse by" })}
      </Text>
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
                {f.key === "online" ? "#" : ""}
                {t(f.labelKey, { defaultValue: f.key })}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.listSectionHead}>
        <Text style={styles.sectionTitle}>
          {filter === "friends"
            ? t("community.activeNetwork", {
                defaultValue: "Active Network ({{count}})",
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
      </View>
    </View>
  );

  return (
    <View style={styles.root}>
      <View style={[styles.searchWrap, gutter]}>
        <View style={styles.searchBar}>
          <Icon name="search-outline" size={18} color={c.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder={t("community.searchPlaceholder", {
              defaultValue: "Search athletes, experts, or skills…",
            })}
            placeholderTextColor={c.textMuted}
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
            autoCorrect={false}
          />
          {!!search ? (
            <Pressable onPress={() => setSearch("")} hitSlop={8}>
              <Icon name="close-circle" size={18} color={c.textMuted} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <MorphRefreshScrollSurface
        style={{ flex: 1 }}
        onRefresh={refetch}
        externalRefreshing={isRefetching}
        tintColor={c.brandNavy}
      >
        {({ refreshControl, onScroll, scrollEventThrottle }) => (
          <FlashList
            data={filteredMembers}
            keyExtractor={flatListKeyExtractor}
            renderItem={({ item, index }) => {
              const memberId = String(item._id);
              const memberIsTrainer = isCommunityTrainer(item);
              const openProfile =
                !memberIsTrainer
                  ? () => setProfileTarget(item)
                  : undefined;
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
            ListHeaderComponent={listHeader}
            {...FLASHLIST_PERF_DEFAULTS}
            ListEmptyComponent={
              <EmptyState
                icon="people-outline"
                title={t("community.emptyTitle")}
                description={
                  filter === "online"
                    ? t("community.emptyOnlineDescription", {
                        defaultValue:
                          "No experts are available for instant lessons right now, and no enthusiasts are active in the app.",
                      })
                    : trimmedSearch
                    ? t("community.emptySearchDescription", { query: truncatedSearchSafe(trimmedSearch) })
                    : t("community.emptyDescription")
                }
              />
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
      searchWrap: {
        paddingTop: space.md,
        paddingBottom: space.sm,
      },
      searchBar: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.pill,
        borderWidth: 1,
        borderColor: palette.border,
        paddingHorizontal: space.md,
        paddingVertical: 12,
        ...themedShadow("sm", isDark),
      },
      searchInput: {
        flex: 1,
        ...typography.bodyMd,
        color: palette.text,
        paddingVertical: 0,
      },
      headerStack: { gap: space.md, marginBottom: space.sm },
      hero: {
        borderRadius: radii.xl ?? 20,
        padding: space.lg,
        backgroundColor: palette.brandNavy,
        gap: space.sm,
        ...themedShadow("md", isDark),
      },
      heroTitle: {
        fontSize: 22,
        lineHeight: 28,
        fontWeight: "800",
        color: palette.brandTextOn,
      },
      heroBody: {
        ...typography.bodySm,
        color: palette.brandTextOn,
        opacity: 0.88,
        lineHeight: 20,
      },
      heroActions: { flexDirection: "row", gap: space.sm, marginTop: space.xs },
      heroPrimary: {
        backgroundColor: "#54a0fe",
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderRadius: radii.pill,
      },
      heroPrimaryText: {
        ...typography.label,
        fontWeight: "700",
        color: "#fff",
        fontSize: 13,
      },
      heroGhost: {
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.45)",
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderRadius: radii.pill,
      },
      heroGhostText: {
        ...typography.label,
        fontWeight: "700",
        color: palette.brandTextOn,
        fontSize: 13,
      },
      statRow: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.sm },
      statChip: {
        backgroundColor: "rgba(255,255,255,0.12)",
        borderRadius: radii.md,
        paddingHorizontal: 10,
        paddingVertical: 6,
        minWidth: 64,
      },
      statChipAccent: { backgroundColor: "rgba(84,160,254,0.35)" },
      statValue: {
        ...typography.label,
        fontWeight: "800",
        color: palette.brandTextOn,
        fontSize: 16,
      },
      statLabel: {
        ...typography.caption,
        color: palette.brandTextOn,
        opacity: 0.75,
        fontSize: 10,
      },
      featuredBlock: {
        backgroundColor: palette.surfaceMuted ?? palette.surface,
        borderRadius: radii.xl ?? 20,
        padding: space.md,
        borderWidth: 1,
        borderColor: palette.border,
        gap: space.sm,
      },
      sectionTitle: {
        ...typography.titleSm,
        fontWeight: "700",
        color: palette.brandNavy ?? palette.text,
        marginBottom: 2,
      },
      featuredRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        paddingVertical: space.sm,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: palette.border,
      },
      featuredName: { ...typography.subtitle, fontWeight: "700", color: palette.text },
      featuredMeta: { ...typography.caption, color: palette.textMuted, marginTop: 2 },
      connectOutline: {
        borderWidth: 1,
        borderColor: "#005faf",
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: radii.pill,
      },
      connectOutlineText: {
        fontSize: 12,
        fontWeight: "700",
        color: "#005faf",
      },
      pendingMini: { ...typography.caption, color: palette.warning, fontWeight: "600" },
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
      hubCard: {
        backgroundColor: palette.brandNavy,
        borderRadius: radii.xl ?? 20,
        padding: space.lg,
        gap: space.sm,
      },
      hubTitle: {
        fontSize: 18,
        fontWeight: "800",
        color: palette.brandTextOn,
      },
      hubBody: {
        ...typography.bodySm,
        color: palette.brandTextOn,
        opacity: 0.85,
        lineHeight: 20,
      },
      hubAvatars: { flexDirection: "row", alignItems: "center", marginVertical: space.xs },
      hubAvatarWrap: {
        marginRight: -8,
        borderRadius: 16,
        borderWidth: 2,
        borderColor: palette.brandNavy,
      },
      hubMore: {
        width: 28,
        height: 28,
        borderRadius: 14,
        backgroundColor: "rgba(255,255,255,0.2)",
        alignItems: "center",
        justifyContent: "center",
        marginLeft: 4,
      },
      hubMoreText: { fontSize: 10, fontWeight: "700", color: palette.brandTextOn },
      hubBtn: {
        marginTop: space.xs,
        backgroundColor: "#fff",
        borderRadius: radii.pill,
        paddingVertical: 12,
        alignItems: "center",
      },
      hubBtnText: {
        ...typography.label,
        fontWeight: "800",
        color: palette.brandNavy,
      },
      tagRow: { flexDirection: "row", gap: space.sm, paddingBottom: space.xs },
      tagChip: {
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: radii.pill,
        backgroundColor: palette.brandSubtle ?? palette.surfaceMuted,
        borderWidth: 1,
        borderColor: "transparent",
      },
      tagChipOn: {
        backgroundColor: palette.brandNavy,
      },
      tagLabel: {
        ...typography.caption,
        fontWeight: "700",
        color: palette.brandNavy,
      },
      tagLabelOn: { color: palette.brandTextOn },
      listSectionHead: { marginTop: space.xs },
      messageBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: palette.brandSubtle,
        borderWidth: 1,
        borderColor: palette.border,
        alignItems: "center",
        justifyContent: "center",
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
        gap: space.md,
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.xl ?? 16,
        padding: space.md,
        borderWidth: 1,
        borderColor: palette.border,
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
      cardBody: { flex: 1, minWidth: 0, gap: 4 },
      name: { ...typography.subtitle, color: palette.text, fontWeight: "700" },
      rolePill: {
        alignSelf: "flex-start",
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: radii.pill,
      },
      roleTrainer: { backgroundColor: palette.brandSubtle },
      roleTrainee: { backgroundColor: palette.successSubtle },
      roleText: { ...typography.caption, fontWeight: "700", fontSize: 11 },
      roleTrainerText: { color: palette.brandNavy },
      roleTraineeText: { color: palette.success },
      liveStatus: {
        ...typography.caption,
        color: palette.success,
        fontWeight: "600",
        fontSize: 11,
      },
      friendPill: {
        alignSelf: "flex-start",
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: radii.pill,
      },
      friendPillOn: { backgroundColor: palette.successSubtle },
      friendPillPending: { backgroundColor: palette.warningSubtle ?? palette.surfaceMuted },
      friendPillText: { ...typography.caption, fontWeight: "700", fontSize: 10 },
      friendPillTextOn: { color: palette.success },
      friendPillTextPending: { color: palette.warning },
      actions: { flexDirection: "row", alignItems: "center", gap: space.xs },
      connectBtn: {
        backgroundColor: palette.brandNavy,
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: radii.pill,
      },
      connectBtnText: {
        fontSize: 12,
        fontWeight: "700",
        color: palette.brandTextOn,
      },
      pendingChip: {
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: 10,
        paddingVertical: 7,
        borderRadius: radii.pill,
        backgroundColor: palette.warningSubtle,
        borderWidth: 1,
        borderColor: palette.warning,
      },
      pendingChipText: {
        fontSize: 11,
        fontWeight: "700",
        color: palette.warning,
      },
      messageBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: palette.brandSubtle,
        borderWidth: 1,
        borderColor: palette.border,
        alignItems: "center",
        justifyContent: "center",
      },
      iconGhostBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: "center",
        justifyContent: "center",
      },
    })
  );
}
