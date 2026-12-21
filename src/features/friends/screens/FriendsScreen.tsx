import { blockUserById, reportUserById } from "../../settings/api/privacyApi";
import { showResult } from "../../../lib/ui/resultPopup";
import { confirmReject } from "../../../lib/ui/confirmReject";
import { refreshBlockState } from "../../safety/blockContact";
import { cancelFriendRequest, removeFriend } from "../api/friendsApi";
import { useNavigation } from "@react-navigation/native";
import React, { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { FlashList } from "@shopify/flash-list";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../../../lib/queryKeys";
import { flatListKeyExtractor } from "../../../lib/lists/trainerListUtils";
import {
  Avatar as SharedAvatar,
  Button,
  Chip,
  EmptyState,
  FriendRowSkeleton,
  MorphRefreshScrollSurface,
  PressableScale,
  PresenceDot,
  SegmentedControl,
  SkeletonGroup,
  StickyBar,
} from "../../../components/ui";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { FLASHLIST_PERF_DEFAULTS } from "../../../lib/lists/flatListPerf";
import { durations, radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import Animated, { FadeIn } from "react-native-reanimated";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import { useOnlinePresence } from "../../socket/useOnlinePresence";
import {
  fetchFriends,
  fetchFriendRequests,
  fetchSentFriendRequests,
  postAcceptFriendRequest,
  postRejectFriendRequest,
} from "../../home/api/homeApi";
import { ShareClipsPanel } from "../components/ShareClipsPanel";
import { InviteFriendsScreen } from "../../dashboard/screens/InviteFriendsScreen";
import { PartnerProgramPanel } from "../../referral/PartnerProgramPanel";
import { fetchPartnerMe } from "../../referral/api/affiliateMemberApi";
import { useChatRoomChrome } from "../../chats/hooks/useChatRoomChrome";
import { ChatRoomScreen } from "../../chats/screens/ChatRoomScreen";
import type { PartnerPresenceSeed } from "../../chats/hooks/useChatPartnerPresence";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { FriendDetailScreen } from "./FriendDetailScreen";
import { ErrorState, Icon } from "@/components/ui";
import { notify } from "../../../lib/ui/notify";
import { FriendActionsSheet, type FriendActionTarget } from "../components/FriendActionsSheet";
import { createOrGetConversation } from "../../chats/api/chatActionsApi";
import { registerShellNestedBackHandler } from "../../../navigation/shellNestedBackRegistry";

const PRIMARY_TABS = [
  { key: "friends", labelKey: "friends.tabs.friends" },
  { key: "requests", labelKey: "friends.tabs.requests" },
  { key: "sent", labelKey: "friends.tabs.sent" },
] as const;

const SECONDARY_TABS = [
  { key: "share", labelKey: "friends.tabs.shareClips" },
  { key: "invite", labelKey: "friends.tabs.invite" },
] as const;

/** Shown only to approved affiliate members (apply from Settings > Be an Affiliate Member). */
const EARN_TAB = { key: "earn", labelKey: "friends.tabs.earn" } as const;

type PrimaryTab = (typeof PRIMARY_TABS)[number]["key"];
type SecondaryTab = (typeof SECONDARY_TABS)[number]["key"] | "earn";
type Tab = PrimaryTab | SecondaryTab;

type FriendsScreenProps = {
  initialTab?: Tab;
  preselectedFriendId?: string;
};

const REPORT_REASON_KEYS = [
  "friends.reportReasons.harassment",
  "friends.reportReasons.spam",
  "friends.reportReasons.inappropriate",
  "friends.reportReasons.fake",
  "friends.reportReasons.other",
] as const;

const friendUserId = (f: any) => String((f?.receiverId ?? f?.senderId ?? f)?._id ?? "");
const apiError = (e: any, fallback: string) => e?.response?.data?.error ?? fallback;

/** Thin wrapper over the shared `Avatar` that preserves this screen's exact pixel sizing. */
function Avatar({ uri, name, size = 48 }: { uri?: string; name?: string; size?: number }) {
  return (
    <SharedAvatar
      uri={uri}
      name={name}
      style={{ width: size, height: size, borderRadius: size / 2 }}
    />
  );
}

function FriendCard({
  friend,
  index,
  onMessage,
  messageBusy,
  onMore,
  onOpen,
}: {
  friend: any;
  index: number;
  onMessage: (userId: string, name: string, picture?: string) => void;
  messageBusy: boolean;
  onMore: (target: FriendActionTarget) => void;
  onOpen: (friend: any) => void;
}) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useFriendsScreenStyles();
  const { isOnline } = useOnlinePresence();
  const user = friend?.receiverId ?? friend?.senderId ?? friend;
  const name = user?.fullname || user?.fullName || t("friends.friendDefault");
  const userId = String(user?._id ?? "");
  const online = isOnline(userId) || !!user?.is_online;

  return (
    <FadeInView index={index}>
      <View style={styles.card}>
        <PressableScale style={styles.cardTapArea} pressedScale={0.98} onPress={() => onOpen(friend)}>
          <View style={styles.avatarWrap}>
            <Avatar uri={user?.profile_picture} name={name} size={44} />
            {online ? (
              <View style={styles.presenceDot}>
                <PresenceDot online size={10} ring />
              </View>
            ) : null}
          </View>
          <View style={styles.cardBody}>
            <Text style={styles.rowName} numberOfLines={1}>
              {name}
            </Text>
            {!!user?.email && (
              <Text style={styles.rowSub} numberOfLines={1}>
                {user.email}
              </Text>
            )}
            <Text style={styles.rowHint} numberOfLines={1}>
              {t("friends.card.viewVideos", { defaultValue: "View videos" })}
            </Text>
          </View>
          <Icon name="chevron-forward" size={16} color={c.textMuted} />
        </PressableScale>
        <View style={styles.cardActions}>
          <PressableScale
            style={styles.iconBtn}
            pressedScale={0.9}
            onPress={() => onMessage(userId, name, user?.profile_picture)}
            disabled={messageBusy}
            accessibilityLabel={t("friends.message")}
          >
            {messageBusy ? (
              <ActivityIndicator size="small" color={c.brandNavy} />
            ) : (
              <Icon name="chatbubble-outline" size={20} color={c.brandNavy} />
            )}
          </PressableScale>
          <PressableScale
            onPress={() => onMore({ userId, name })}
            hitSlop={8}
            pressedScale={0.9}
            style={styles.iconBtn}
            accessibilityLabel={t("friends.chooseAction")}
          >
            <Icon name="ellipsis-horizontal" size={20} color={c.textMuted} />
          </PressableScale>
        </View>
      </View>
    </FadeInView>
  );
}

function RequestCard({
  request,
  index,
  onAccept,
  onReject,
}: {
  request: any;
  index: number;
  onAccept: (id: string) => void;
  onReject: (id: string) => void;
}) {
  const { t } = useAppTranslation();
  const styles = useFriendsScreenStyles();
  const sender = request?.senderId;
  const name = sender?.fullname || sender?.fullName || t("friends.userDefault");
  return (
    <FadeInView index={index}>
      <View style={styles.card}>
        <Avatar uri={sender?.profile_picture} name={name} size={44} />
        <View style={styles.cardBody}>
          <Text style={styles.rowName}>{name}</Text>
          <Text style={styles.rowSub}>{t("friends.sentYouRequest")}</Text>
        </View>
        <View style={styles.reqActions}>
          <Button
            label={t("friends.accept")}
            size="sm"
            fullWidth={false}
            onPress={() => onAccept(request._id)}
          />
          <Button
            label={t("friends.reject")}
            size="sm"
            variant="ghost"
            fullWidth={false}
            onPress={() => onReject(request._id)}
          />
        </View>
      </View>
    </FadeInView>
  );
}

function SentRequestCard({
  request,
  index,
  onCancel,
  cancelBusy,
}: {
  request: any;
  index: number;
  onCancel: (receiverId: string) => void;
  cancelBusy: boolean;
}) {
  const { t } = useAppTranslation();
  const styles = useFriendsScreenStyles();
  const receiver = request?.receiverId;
  const name = receiver?.fullname || receiver?.fullName || t("friends.userDefault");
  const status: string = request?.status ?? "pending";
  const isPending = status === "pending";

  return (
    <FadeInView index={index}>
      <View style={styles.card}>
        <Avatar uri={receiver?.profile_picture} name={name} size={44} />
        <View style={styles.cardBody}>
          <Text style={styles.rowName}>{name}</Text>
          <Text style={styles.rowSub}>
            {isPending ? t("friends.pending") : t("friends.accepted")}
          </Text>
        </View>
        {isPending ? (
          <Button
            label={t("friends.cancel")}
            size="sm"
            variant="ghost"
            fullWidth={false}
            onPress={() => onCancel(String(receiver?._id))}
            disabled={cancelBusy}
          />
        ) : null}
      </View>
    </FadeInView>
  );
}

function resolveInitialTab(initialTab?: Tab): Tab {
  if (!initialTab) return "friends";
  return initialTab;
}

function isSecondaryTab(tab: Tab): tab is SecondaryTab {
  return tab === "share" || tab === "invite" || tab === "earn";
}

export function FriendsScreen({ initialTab = "friends", preselectedFriendId }: FriendsScreenProps) {
  const reduceMotion = useReduceMotion();
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useFriendsScreenStyles();
  const navigation = useNavigation();
  const partnerMe = useQuery({ queryKey: queryKeys.referral.partnerMe, queryFn: fetchPartnerMe, staleTime: 60_000 });
  const isPartner = partnerMe.data?.state === "active" || partnerMe.data?.state === "paused";
  const secondaryTabs = isPartner ? [...SECONDARY_TABS, EARN_TAB] : SECONDARY_TABS;
  const resolved = resolveInitialTab(initialTab);
  const [tab, setTab] = useState<Tab>(resolved);
  const [messageBusy, setMessageBusy] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);

  useEffect(() => {
    if (initialTab) {
      setTab(initialTab);
    }
  }, [initialTab]);
  const [activeChat, setActiveChat] = useState<{
    conversationId: string;
    partner: { _id: string; fullname?: string; profile_picture?: string };
    partnerPresenceSeed?: PartnerPresenceSeed;
  } | null>(null);
  const { isOnline } = useOnlinePresence();
  const [activeFriend, setActiveFriend] = useState<any | null>(null);
  useChatRoomChrome(!!activeChat);
  const queryClient = useQueryClient();

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: !activeFriend && !activeChat });
  }, [navigation, activeFriend, activeChat]);

  useEffect(() => {
    if (!activeFriend && !activeChat) return;
    return registerShellNestedBackHandler({
      canGoBack: () => true,
      goBack: () => {
        if (activeChat) setActiveChat(null);
        else setActiveFriend(null);
      },
    });
  }, [activeFriend, activeChat]);

  const { data: friends = [], isLoading: loadingFriends, isError: errorFriends, isRefetching: refreshingFriends, refetch: refetchFriends } = useQuery({
    queryKey: queryKeys.friends.list,
    queryFn: fetchFriends,
    staleTime: 120_000,
  });

  const { data: requests = [], isLoading: loadingReqs, isError: errorReqs, isRefetching: refreshingReqs, refetch: refetchReqs } = useQuery({
    queryKey: queryKeys.friends.requests,
    queryFn: fetchFriendRequests,
    staleTime: 60_000,
  });

  const { data: sentRequests = [], isLoading: loadingSent, isError: errorSent, isRefetching: refreshingSent, refetch: refetchSent } = useQuery({
    queryKey: queryKeys.friends.sentRequests,
    queryFn: fetchSentFriendRequests,
    staleTime: 60_000,
  });

  const [actionTarget, setActionTarget] = useState<FriendActionTarget | null>(null);
  const reportReasons = REPORT_REASON_KEYS.map((key) => t(key));

  /** Optimistically drop matching rows; returns a rollback. */
  const dropFrom = useCallback(
    (key: readonly unknown[], match: (row: any) => boolean) => {
      const prev = queryClient.getQueryData<any[]>(key);
      if (Array.isArray(prev)) queryClient.setQueryData(key, prev.filter((row) => !match(row)));
      return () => queryClient.setQueryData(key, prev);
    },
    [queryClient]
  );

  const handleAccept = async (requestId: string) => {
    const rollback = dropFrom(queryKeys.friends.requests, (r) => r?._id === requestId);
    try {
      await postAcceptFriendRequest(requestId);
      showResult("success", t("decisions.friendAccepted"));
    } catch (e: any) {
      rollback();
      notify.error(apiError(e, t("common.error")));
    } finally {
      queryClient.invalidateQueries({ queryKey: queryKeys.friends.requests });
      queryClient.invalidateQueries({ queryKey: queryKeys.friends.list });
    }
  };

  const handleReject = (requestId: string) =>
    confirmReject({
      title: t("decisions.rejectFriendTitle"),
      body: t("decisions.rejectFriendBody"),
      confirmLabel: t("friends.reject"),
      cancelLabel: t("common.cancel"),
      onConfirm: () => void rejectRequest(requestId),
    });

  const rejectRequest = async (requestId: string) => {
    const rollback = dropFrom(queryKeys.friends.requests, (r) => r?._id === requestId);
    try {
      await postRejectFriendRequest(requestId);
      showResult("declined", t("decisions.friendRejected"));
    } catch (e: any) {
      rollback();
      notify.error(apiError(e, t("common.error")));
    } finally {
      queryClient.invalidateQueries({ queryKey: queryKeys.friends.requests });
    }
  };

  const handleCancelRequest = async (receiverId: string) => {
    setCancelBusy(true);
    const rollback = dropFrom(
      queryKeys.friends.sentRequests,
      (r) => String(r?.receiverId?._id ?? r?.receiverId) === receiverId
    );
    try {
      await cancelFriendRequest(receiverId);
    } catch (e: any) {
      rollback();
      notify.error(apiError(e, t("friends.couldNotCancel")));
    } finally {
      setCancelBusy(false);
      queryClient.invalidateQueries({ queryKey: queryKeys.friends.sentRequests });
    }
  };

  // ponytail: undo = delay the remove call 5s; a refetch inside that window briefly re-shows the row.
  const handleRemoveFriend = useCallback(
    ({ userId, name }: FriendActionTarget) => {
      const rollback = dropFrom(queryKeys.friends.list, (f) => friendUserId(f) === userId);
      let undone = false;
      const timer = setTimeout(async () => {
        if (undone) return;
        try {
          await removeFriend(userId);
        } catch (e: any) {
          rollback();
          notify.error(apiError(e, t("friends.couldNotRemove")));
        } finally {
          queryClient.invalidateQueries({ queryKey: queryKeys.friends.list });
        }
      }, 5000);
      notify.success(t("friends.removedBody", { name }), {
        durationMs: 5000,
        action: {
          label: t("common.undo", { defaultValue: "Undo" }),
          onPress: () => {
            undone = true;
            clearTimeout(timer);
            rollback();
          },
        },
      });
    },
    [dropFrom, queryClient, t]
  );

  const handleBlockUser = useCallback(
    async ({ userId, name }: FriendActionTarget) => {
      const rollback = dropFrom(queryKeys.friends.list, (f) => friendUserId(f) === userId);
      try {
        await blockUserById(userId);
        notify.success(t("friends.blockedBody", { name }));
        refreshBlockState(queryClient);
      } catch (e: any) {
        rollback();
        notify.error(apiError(e, t("friends.couldNotBlock")));
      } finally {
        queryClient.invalidateQueries({ queryKey: queryKeys.friends.list });
      }
    },
    [dropFrom, queryClient, t]
  );

  const handleReportUser = useCallback(
    async ({ userId }: FriendActionTarget, reason: string) => {
      try {
        await reportUserById(userId, reason);
        notify.success(t("friends.reportedBody"));
      } catch (e: any) {
        notify.error(apiError(e, t("friends.couldNotReport")));
      }
    },
    [t]
  );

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
        } else {
          notify.error(t("friends.couldNotOpenChat"));
        }
      } catch (e: any) {
        const msg =
          e?.response?.data?.message ??
          e?.response?.data?.error ??
          e?.message ??
          t("friends.couldNotOpenChat");
        notify.error(String(msg));
      } finally {
        setMessageBusy(false);
      }
    },
    [isOnline, queryClient, t]
  );

  /** Non-list tabs (share / invite) own their scrolling. */
  const renderTabBody = () => {
    if (tab === "share") {
      return <ShareClipsPanel preselectedFriendId={preselectedFriendId} />;
    }
    if (tab === "earn") {
      return <PartnerProgramPanel />;
    }
    return <InviteFriendsScreen />;
  };

  type FriendsRow =
    | { kind: "tabs"; key: string }
    | { kind: "links"; key: string }
    | { kind: "hub"; key: string }
    | { kind: "skeleton"; key: string }
    | { kind: "error"; key: string }
    | { kind: "empty"; key: string }
    | { kind: "item"; key: string; item: any; index: number };

  const segmentControl = (
    <SegmentedControl
      options={PRIMARY_TABS.map((item) => ({
        key: item.key,
        label: t(item.labelKey),
        badge: item.key === "requests" ? requests.length : undefined,
      }))}
      value={isSecondaryTab(tab) ? null : tab}
      onChange={(key) => setTab(key)}
    />
  );

  const quickLinksRow = (
    <View style={styles.quickLinks}>
      {secondaryTabs.map((item) => (
        <Chip
          key={item.key}
          label={t(item.labelKey)}
          icon={item.key === "share" ? "share-social-outline" : item.key === "earn" ? "cash-outline" : "person-add-outline"}
          selected={tab === item.key}
          onPress={() => setTab(item.key)}
          style={styles.quickLink}
        />
      ))}
    </View>
  );

  const hubBanner = (
    <Pressable
      style={({ pressed }) => [styles.hubBanner, pressed && { opacity: 0.94 }]}
      onPress={() => setTab("invite")}
    >
      <View style={{ flex: 1 }}>
        <Text style={styles.hubBannerTitle}>
          {t("friends.hubTitle", { defaultValue: "Team Up for Success" })}
        </Text>
        <Text style={styles.hubBannerBody}>
          {t("friends.hubBody", {
            defaultValue: "Invite friends and grow your training network.",
          })}
        </Text>
      </View>
      <View style={styles.hubBannerCta}>
        <Text style={styles.hubBannerCtaText}>
          {t("friends.tabs.invite", { defaultValue: "Invite" })}
        </Text>
      </View>
    </Pressable>
  );

  /**
   * Friends / Requests / Sent: one scrolling list. The title scrolls away, the tab switcher
   * sticks to the top, and shortcuts + banner scroll under it.
   */
  const renderListTab = () => {
    const tabKey = tab as PrimaryTab;
    const isLoading =
      tabKey === "friends" ? loadingFriends : tabKey === "requests" ? loadingReqs : loadingSent;
    const isRefetching =
      tabKey === "friends" ? refreshingFriends : tabKey === "requests" ? refreshingReqs : refreshingSent;
    const refetch =
      tabKey === "friends" ? refetchFriends : tabKey === "requests" ? refetchReqs : refetchSent;
    const data =
      tabKey === "friends" ? friends : tabKey === "requests" ? requests : sentRequests;
    const isError =
      tabKey === "friends" ? errorFriends : tabKey === "requests" ? errorReqs : errorSent;

    const rows: FriendsRow[] = [
      { kind: "tabs", key: "tabs" },
      { kind: "links", key: "links" },
      { kind: "hub", key: "hub" },
    ];
    if (isLoading) {
      for (let i = 0; i < 3; i++) rows.push({ kind: "skeleton", key: `sk-${i}` });
    } else if (isError && data.length === 0) {
      rows.push({ kind: "error", key: "error" });
    } else if (data.length === 0) {
      rows.push({ kind: "empty", key: "empty" });
    } else {
      data.forEach((item: any, index: number) =>
        rows.push({ kind: "item", key: flatListKeyExtractor(item, index), item, index })
      );
    }

    return (
      <MorphRefreshScrollSurface onRefresh={refetch} externalRefreshing={isRefetching} tintColor={c.brandNavy}>
        {({ refreshControl, onScroll, scrollEventThrottle }) => (
          <FlashList
            data={rows}
            keyExtractor={(row) => row.key}
            getItemType={(row) => row.kind}
            stickyHeaderIndices={[0]}
            renderItem={({ item: row }) => {
              switch (row.kind) {
                case "tabs":
                  return <StickyBar gutter={0}>{segmentControl}</StickyBar>;
                case "links":
                  return quickLinksRow;
                case "hub":
                  return hubBanner;
                case "skeleton":
                  return (
                    <View style={[styles.skeletonCard, styles.rowPad]}>
                      <FriendRowSkeleton />
                    </View>
                  );
                case "error":
                  return <ErrorState onRetry={() => void refetch()} />;
                case "empty":
                  return (
                    <EmptyState
                      icon={
                        tabKey === "friends"
                          ? "people-outline"
                          : tabKey === "sent"
                            ? "paper-plane-outline"
                            : "person-add-outline"
                      }
                      title={
                        tabKey === "friends"
                          ? t("friends.emptyFriends")
                          : tabKey === "sent"
                            ? t("friends.emptySent")
                            : t("friends.emptyRequests")
                      }
                      description={
                        tabKey === "friends"
                          ? t("friends.emptyFriendsDescription")
                          : tabKey === "sent"
                            ? t("friends.emptySentDescription")
                            : t("friends.emptyRequestsDescription")
                      }
                    />
                  );
                default:
                  return (
                    <View style={styles.rowPad}>
                      {tabKey === "friends" ? (
                        <FriendCard
                          friend={row.item}
                          index={row.index}
                          onMessage={handleMessage}
                          messageBusy={messageBusy}
                          onMore={setActionTarget}
                          onOpen={setActiveFriend}
                        />
                      ) : tabKey === "sent" ? (
                        <SentRequestCard
                          request={row.item}
                          index={row.index}
                          onCancel={handleCancelRequest}
                          cancelBusy={cancelBusy}
                        />
                      ) : (
                        <RequestCard
                          request={row.item}
                          index={row.index}
                          onAccept={handleAccept}
                          onReject={handleReject}
                        />
                      )}
                    </View>
                  );
              }
            }}
            contentContainerStyle={{ paddingBottom: space.xl }}
            refreshControl={refreshControl}
            onScroll={onScroll}
            scrollEventThrottle={scrollEventThrottle}
            {...FLASHLIST_PERF_DEFAULTS}
          />
        )}
      </MorphRefreshScrollSurface>
    );
  };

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

  if (activeFriend) {
    return <FriendDetailScreen friend={activeFriend} onBack={() => setActiveFriend(null)} />;
  }

  const actionsSheet = (
    <FriendActionsSheet
      target={actionTarget}
      reportReasons={reportReasons}
      onClose={() => setActionTarget(null)}
      onRemove={handleRemoveFriend}
      onBlock={handleBlockUser}
      onReport={handleReportUser}
    />
  );

  if (!isSecondaryTab(tab)) {
    return (
      <View style={styles.root}>
        <Animated.View
          key={tab}
          entering={reduceMotion ? undefined : FadeIn.duration(durations.base)}
          style={styles.body}
        >
          {renderListTab()}
        </Animated.View>
        {actionsSheet}
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {segmentControl}
      {quickLinksRow}
      <Animated.View
        key={tab}
        entering={reduceMotion ? undefined : FadeIn.duration(durations.base)}
        style={styles.body}
      >
        {renderTabBody()}
      </Animated.View>
      {actionsSheet}
    </View>
  );
}

function useFriendsScreenStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: palette.background },
      body: { flex: 1 },
      hubBanner: {
        marginHorizontal: space.md,
        marginBottom: space.sm,
        padding: space.md,
        borderRadius: radii.xl ?? 16,
        backgroundColor: palette.brandNavy,
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
      },
      hubBannerTitle: { ...typography.subtitle, color: palette.brandTextOn },
      hubBannerBody: {
        ...typography.caption,
        color: palette.brandTextOn,
        opacity: 0.85,
        marginTop: 2,
      },
      hubBannerCta: {
        backgroundColor: palette.brandAccent,
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: radii.pill,
      },
      hubBannerCtaText: { ...typography.captionStrong, color: palette.brandTextOn },
      quickLinks: {
        flexDirection: "row",
        gap: space.sm,
        paddingHorizontal: space.md,
        paddingBottom: space.sm,
      },
      quickLink: { flex: 1, justifyContent: "center" },
      rowPad: { paddingHorizontal: space.md },

      list: { padding: space.md, gap: space.sm, paddingBottom: space.xl },
      skeletonCard: {
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.xl ?? 16,
        borderWidth: 1,
        borderColor: palette.border,
        overflow: "hidden",
      },

      card: {
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.xl ?? 16,
        padding: space.md,
        gap: space.md,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
        marginBottom: space.sm,
      },
      avatarWrap: { position: "relative" },
      presenceDot: { position: "absolute", right: -2, bottom: -2 },
      cardBody: { flex: 1, minWidth: 0 },
      cardActions: { flexDirection: "row", alignItems: "center", gap: 4 },
      cardTapArea: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: space.md },
      iconBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.brandSubtle,
      },

      rowName: { ...typography.subtitle, color: palette.textHeading },
      rowSub: { ...typography.caption, color: palette.textMuted, marginTop: 2 },
      rowHint: { ...typography.captionStrong, color: palette.brandNavy, marginTop: 4 },

      reqActions: { alignItems: "flex-end", gap: 6 },
    })
  );
}
