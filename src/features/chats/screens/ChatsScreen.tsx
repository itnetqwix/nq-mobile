import * as ImagePicker from "expo-image-picker";
import { TourTarget } from "../../onboarding/tour";
import { showResult } from "../../../lib/ui/resultPopup";
import { confirmReject } from "../../../lib/ui/confirmReject";
import { notify } from "../../../lib/ui/notify";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { FlashList } from "@shopify/flash-list";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { pageSheetKeyboardOffset } from "../../../lib/ui/useOverlaySheetStyles";
import { KeyboardLiftView } from "../../../components/ui/KeyboardLiftView";
import {
  Avatar as SharedAvatar,
  ChatRowSkeleton,
  EmptyState,
  FriendRowSkeleton,
  MorphRefreshHeader,
  SkeletonGroup,
} from "../../../components/ui";
import {
  FLASHLIST_PERF_DEFAULTS,
} from "../../../lib/lists/flatListPerf";
import { useCombinedScroll } from "../../../lib/refresh/useCombinedScroll";
import { useMorphRefresh } from "../../../lib/refresh/useMorphRefresh";
import { queryKeys } from "../../../lib/queryKeys";
import { useDebouncedValue, SEARCH_LOCAL_DEBOUNCE_MS } from "../../../lib/timing";
import { flatListKeyExtractor } from "../../../lib/lists/trainerListUtils";
import { getS3ImageUrl } from "../../../lib/imageUtils";
import { haptics } from "../../../lib/haptics";
import { FadeInView, PopBadge } from "../../../lib/motion/FadeInView";
import { layout, radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { useAuth } from "../../auth/context/AuthContext";
import { useOnlinePresence } from "../../socket/useOnlinePresence";
import { fetchFriends } from "../../home/api/homeApi";
import { useHomeScrollHandler } from "../../home/hooks/useHomeScrollHandler";
import {
  archiveChatConversation,
  createGroupWithInvites,
  deleteChatConversation,
  fetchGroupInvites,
  respondGroupInvite,
} from "../api/chatActionsApi";
import { useFocusEffect } from "@react-navigation/native";
import { TabScreenShell } from "../../../lib/layout";
import { useFloatingTabBarBottomInset } from "../../../navigation/useFloatingTabBarBottomInset";
import type { MainTabScreenProps } from "../../../navigation/types";
import { useChatRoomChrome } from "../hooks/useChatRoomChrome";
import { ChatRoomScreen } from "./ChatRoomScreen";
import { ScheduledMessagesSheet } from "../components/ScheduledMessagesSheet";
import { GlobalMessageSearchResults } from "../components/GlobalMessageSearchResults";
import {
  getPresignedChatUploadUrl,
  uploadChatFileToS3,
} from "../lib/chatMediaUpload";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Banner, Button, ErrorState, Icon, SegmentedControl, Sheet } from "@/components/ui";
import { ConversationRow } from "../components/ConversationRow";
import { formatLastMessagePreview, rawLastMessage } from "../lib/chatPreviewText";
import {
  applyInboxFilter,
  formatInboxTime,
  inboxCounts,
  withSenderPrefix,
  type InboxFilter,
} from "../lib/chatInboxFormat";
import { createOrGetConversation, fetchConversations } from "../api/chatActionsApi";
import type { PartnerPresenceSeed } from "../hooks/useChatPartnerPresence";
import { partnerPresenceSeedFromConversation } from "../lib/partnerPresenceSeed";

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

type ChatPartner = {
  _id: string;
  fullname?: string;
  profile_picture?: string;
};

export function ChatsScreen({ navigation, route }: MainTabScreenProps<"Chats">) {
  const { t } = useAppTranslation();
  const homeScroll = useHomeScrollHandler();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  // Android draws page sheets under the status bar; iOS already clears it.
  const androidSheetTop = Platform.OS === "android" ? { paddingTop: insets.top + 14 } : null;
  const styles = useThemedStyles((palette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.surface },
  headerIconBtn: {
    width: layout.minTapTarget,
    height: layout.minTapTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: palette.surfaceMuted,
    marginHorizontal: space.md,
    marginBottom: space.xs,
    borderRadius: radii.lg,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    gap: space.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: typography.bodyMd.fontSize,
    fontWeight: typography.bodyMd.fontWeight,
    fontFamily: typography.bodyMd.fontFamily,
    letterSpacing: typography.bodyMd.letterSpacing,
    color: palette.text,
    textAlignVertical: "center",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    gap: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.border,
  },
  avatarWrap: { position: "relative" },
  onlineDot: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: palette.chatPresence,
    borderWidth: 2,
    borderColor: palette.surface,
  },
  rowContent: { flex: 1 },
  rowTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  rowName: { ...typography.subtitle, color: palette.text, flex: 1, marginRight: 8 },
  rowTime: { ...typography.caption, color: palette.textMuted },
  rowBottom: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 3 },
  rowPreviewWrap: { flex: 1, marginRight: 8, minWidth: 0 },
  rowOnline: { ...typography.captionStrong, color: palette.chatPresence, marginBottom: 1 },
  rowPreview: { ...typography.bodySm, color: palette.textMuted },
  unreadBadge: {
    backgroundColor: palette.brandNavy,
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
  },
  unreadText: { fontSize: 11, color: palette.brandTextOn, fontWeight: "700" },
  avatarFallback: {
    backgroundColor: palette.brandNavy,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitial: { color: palette.brandTextOn, fontWeight: "700" },

  fab: {
    position: "absolute",
    right: space.md,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: palette.brandNavy,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 20,
    elevation: 8,
    shadowColor: palette.neutral900,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
  },

  modalRoot: { flex: 1, backgroundColor: palette.surface },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: space.md,
    paddingVertical: 14,
    backgroundColor: palette.surfaceElevated,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.border,
  },
  modalTitle: { ...typography.titleSm, color: palette.text },
  modalSearch: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: palette.surfaceMuted,
    marginHorizontal: space.md,
    marginBottom: space.sm,
    borderRadius: radii.lg,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    gap: space.sm,
  },
  modalSearchInput: {
    flex: 1,
    fontSize: typography.bodyMd.fontSize,
    fontWeight: typography.bodyMd.fontWeight,
    fontFamily: typography.bodyMd.fontFamily,
    letterSpacing: typography.bodyMd.letterSpacing,
    color: palette.text,
    textAlignVertical: "center",
  },
  friendRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingVertical: 10,
    paddingHorizontal: space.sm,
    backgroundColor: palette.surfaceElevated,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: palette.border,
  },
  friendRowSelected: {
    backgroundColor: `${palette.brandNavy}10`,
    borderColor: palette.brandNavy,
  },
  friendName: { ...typography.subtitle, color: palette.text, flex: 1 },
  modalCreateBtn: { color: palette.brandNavy, ...typography.bodyLgStrong },
  groupNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: space.md,
    paddingTop: 12,
  },
  groupIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: palette.brandNavy,
    alignItems: "center",
    justifyContent: "center",
  },
  groupNameInput: {
    flex: 1,
    fontSize: 16,
    color: palette.text,
    borderBottomWidth: 2,
    borderBottomColor: palette.brandNavy,
    paddingVertical: 8,
  },
  selectedCount: {
    paddingHorizontal: space.md,
    paddingTop: 8,
    ...typography.label,
    color: palette.brandNavy,
  },
  inviteSection: {
    paddingHorizontal: space.md,
    paddingBottom: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.border,
  },
  inviteTitle: {
    ...typography.labelStrong,
    color: palette.brandNavy,
    marginBottom: 8,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  inviteRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.border,
  },
  inviteName: { ...typography.subtitle, color: palette.text, flex: 1 },
  inviteBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.sm,
    backgroundColor: palette.brandNavy,
  },
  inviteBtnText: { color: palette.brandTextOn, ...typography.label },
  inviteDecline: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: palette.border,
  },
  inviteDeclineText: { color: palette.textMuted, ...typography.label },
}));
  const tabBarPad = useFloatingTabBarBottomInset(space.md);
  const listPadBottom = useMemo(() => tabBarPad + 56 + space.md, [tabBarPad]);

  const { user } = useAuth();
  const queryClient = useQueryClient();
  const currentUserId = String((user as any)?._id ?? (user as any)?.id ?? "");
  const [search, setSearch] = useState("");
  const [scheduledSheetOpen, setScheduledSheetOpen] = useState(false);
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [actionTarget, setActionTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const debouncedSearch = useDebouncedValue(search, SEARCH_LOCAL_DEBOUNCE_MS);
  const [activeChat, setActiveChat] = useState<{
    conversationId: string;
    partner: ChatPartner & { isGroup?: boolean };
    isGroup?: boolean;
    memberCount?: number;
    groupAdminId?: string;
    groupDescription?: string;
    highlightMessageId?: string;
    partnerPresenceSeed?: PartnerPresenceSeed;
  } | null>(null);
  useChatRoomChrome(!!activeChat);

  // Deep-link entry point: a push-notification tap or any other screen can
  // ask this tab to jump straight into a conversation via `route.params.open`
  // (see `openChatInTab`/`openChatWithUser`). Without this, that param was
  // silently ignored and the user just landed on the chat list.
  const pendingOpen = route?.params?.open;
  useEffect(() => {
    if (!pendingOpen?.conversationId) return;
    setActiveChat({
      conversationId: pendingOpen.conversationId,
      partner: pendingOpen.partner,
      isGroup: pendingOpen.isGroup,
      memberCount: pendingOpen.memberCount,
      groupAdminId: pendingOpen.groupAdminId,
      groupDescription: pendingOpen.groupDescription,
      highlightMessageId: pendingOpen.targetMessageId,
    });
    // Consume the param so re-focusing this tab doesn't reopen the same chat.
    navigation.setParams({ open: undefined } as never);
  }, [pendingOpen, navigation]);

  // Clear drawer/root headers left on by older builds that toggled parent navigators.
  useFocusEffect(
    useCallback(() => {
      navigation.getParent()?.getParent?.()?.setOptions?.({ headerShown: false });
    }, [navigation])
  );

  const [showNewChat, setShowNewChat] = useState(false);
  const [friendSearch, setFriendSearch] = useState("");
  const debouncedFriendSearch = useDebouncedValue(friendSearch, SEARCH_LOCAL_DEBOUNCE_MS);
  const [creatingChat, setCreatingChat] = useState(false);
  const [showGroupCreate, setShowGroupCreate] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [selectedGroupMembers, setSelectedGroupMembers] = useState<Set<string>>(new Set());
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [groupDescription, setGroupDescription] = useState("");
  const [groupAvatarUri, setGroupAvatarUri] = useState<string | null>(null);
  const [showAllSelectedMembers, setShowAllSelectedMembers] = useState(false);
  const { isOnline } = useOnlinePresence();

  const { data: conversations = [], isLoading, isError, isRefetching, refetch } = useQuery({
    queryKey: queryKeys.chats.conversations,
    queryFn: fetchConversations,
    staleTime: 15_000,
    // `ChatNotificationBridge` now patches this cache directly from
    // CHAT_MESSAGE/read events — this interval is just a reconciliation
    // fallback for missed events, not the primary unread-badge driver.
    refetchInterval: 60_000,
  });

  const morphRefresh = useMorphRefresh({
    onRefresh: async () => {
      await refetch();
    },
  });
  const onListScroll = useCombinedScroll(morphRefresh.scrollProps.onScroll, homeScroll.onScroll);

  const { data: groupInvites = [], refetch: refetchGroupInvites } = useQuery({
    queryKey: queryKeys.chats.groupInvites,
    queryFn: fetchGroupInvites,
    staleTime: 20_000,
    refetchInterval: 30_000,
  });

  const { data: friends = [], isLoading: loadingFriends } = useQuery({
    queryKey: queryKeys.friends.list,
    queryFn: fetchFriends,
    staleTime: 120_000,
    enabled: showNewChat || showGroupCreate,
  });

  const getPartner = useCallback(
    (conv: any): ChatPartner & { isGroup?: boolean } => {
      if (conv?.isGroup) {
        return {
          _id: String(conv._id),
          fullname: conv.groupName ?? t("chats.group"),
          profile_picture: conv.groupAvatar,
          isGroup: true,
        };
      }
      const participants: any[] = conv?.participants ?? [];
      const other = participants.find(
        (p: any) => String(p?._id) !== currentUserId
      );
      if (other) {
        return {
          _id: String(other._id),
          fullname: other.fullname ?? other.fullName,
          profile_picture: other.profile_picture,
        };
      }
      const trainer = conv?.trainer_info;
      const trainee = conv?.trainee_info;
      const p = trainer ?? trainee;
      return {
        _id: String(p?._id ?? ""),
        fullname: p?.fullname ?? p?.fullName ?? t("chats.unknownUser"),
        profile_picture: p?.profile_picture,
      };
    },
    [currentUserId, t]
  );

  const toggleGroupMember = useCallback((id: string) => {
    setSelectedGroupMembers((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const counts = useMemo(() => inboxCounts(conversations), [conversations]);

  const filtered = useMemo(() => {
    const byFilter = applyInboxFilter(conversations, filter);
    if (!debouncedSearch.trim()) return byFilter;
    const q = debouncedSearch.toLowerCase();
    return byFilter.filter((c: any) => {
      const p = getPartner(c);
      return (p.fullname ?? "").toLowerCase().includes(q);
    });
  }, [conversations, debouncedSearch, filter, getPartner]);

  /** Optimistically drop the chat from the list, then confirm with the server (restore on failure). */
  const deleteForMe = useCallback(
    async (conversationId: string) => {
      setDeleteBusy(true);
      const previous = queryClient.getQueryData<any[]>(queryKeys.chats.conversations);
      queryClient.setQueryData<any[]>(queryKeys.chats.conversations, (prev) =>
        prev?.filter((c) => String(c?._id) !== conversationId)
      );
      try {
        await deleteChatConversation(conversationId);
        // Cached history belongs to the chat that's now gone from this account's view.
        queryClient.removeQueries({ queryKey: queryKeys.chats.messages(conversationId) });
        haptics.success();
        setActionTarget(null);
      } catch (e: any) {
        queryClient.setQueryData(queryKeys.chats.conversations, previous);
        haptics.error();
        Alert.alert(
          t("common.error"),
          e?.response?.data?.message ??
            t("chats.deleteChatFailed", { defaultValue: "Could not delete the chat. Try again." })
        );
      } finally {
        setDeleteBusy(false);
        void queryClient.invalidateQueries({ queryKey: queryKeys.chats.conversations });
      }
    },
    [queryClient, t]
  );

  const friendsList = useMemo(() => {
    const items: ChatPartner[] = [];
    const seen = new Set<string>();
    for (const f of friends) {
      const receiver = f?.receiverId;
      const sender = f?.senderId;

      let other: any = null;
      if (receiver && typeof receiver === "object" && receiver._id) {
        other = String(receiver._id) !== currentUserId ? receiver : null;
      }
      if (!other && sender && typeof sender === "object" && sender._id) {
        other = String(sender._id) !== currentUserId ? sender : null;
      }
      if (!other && f?._id && String(f._id) !== currentUserId) {
        other = f;
      }

      if (other && other._id) {
        const id = String(other._id);
        if (seen.has(id)) continue;
        seen.add(id);
        items.push({
          _id: id,
          fullname: other.fullname ?? other.fullName ?? t("chats.friendDefault"),
          profile_picture: other.profile_picture,
        });
      }
    }
    if (!debouncedFriendSearch.trim()) return items;
    const q = debouncedFriendSearch.toLowerCase();
    return items.filter((fp) => (fp.fullname ?? "").toLowerCase().includes(q));
  }, [friends, currentUserId, debouncedFriendSearch, t]);

  const selectedMemberList = useMemo(
    () => friendsList.filter((f) => selectedGroupMembers.has(f._id)),
    [friendsList, selectedGroupMembers]
  );

  const pickGroupAvatar = useCallback(async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(t("locker.permissionTitle"), t("chats.permissionPhoto"));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.8,
    });
    if (!result.canceled && result.assets[0]?.uri) {
      setGroupAvatarUri(result.assets[0].uri);
    }
  }, [t]);

  const createGroup = useCallback(async () => {
    if (!groupName.trim() || selectedGroupMembers.size < 2) {
      Alert.alert(t("common.error"), t("chats.groupNameAndMembersError"));
      return;
    }
    setCreatingGroup(true);
    const desc = groupDescription.trim();
    try {
      let groupAvatar: string | null = null;
      if (groupAvatarUri) {
        const fileName = `group-${Date.now()}.jpg`;
        const { uploadUrl, mediaUrl } = await getPresignedChatUploadUrl(fileName, "image/jpeg");
        await uploadChatFileToS3(uploadUrl, groupAvatarUri, "image/jpeg");
        groupAvatar = mediaUrl;
      }
      const res = await createGroupWithInvites({
        participantIds: Array.from(selectedGroupMembers),
        groupName: groupName.trim(),
        groupDescription: desc,
        groupAvatar,
      });
      const body = res as any;
      const conversation = body?.data ?? body?.result ?? body;
      const convId = conversation?._id;
      if (convId) {
        setShowGroupCreate(false);
        setShowNewChat(false);
        setGroupName("");
        setGroupDescription("");
        setGroupAvatarUri(null);
        setSelectedGroupMembers(new Set());
        queryClient.invalidateQueries({ queryKey: queryKeys.chats.conversations });
        Alert.alert(t("chats.groupCreatedTitle"), t("chats.groupCreatedBody"));
        setActiveChat({
          conversationId: convId,
          isGroup: true,
          memberCount: 1,
          groupAdminId: currentUserId,
          groupDescription: desc,
          partner: {
            _id: String(convId),
            fullname: groupName.trim(),
            profile_picture: groupAvatar ?? undefined,
            isGroup: true,
          },
        });
      } else {
        Alert.alert(t("common.error"), t("chats.groupCreateError"));
      }
    } catch (e: any) {
      Alert.alert(
        t("common.error"),
        e?.response?.data?.error ?? e?.message ?? t("chats.groupCreateError")
      );
    } finally {
      setCreatingGroup(false);
    }
  }, [
    groupName,
    groupDescription,
    groupAvatarUri,
    selectedGroupMembers,
    queryClient,
    currentUserId,
    t,
  ]);

  const openChatWithFriend = useCallback(async (friend: ChatPartner) => {
    setCreatingChat(true);
    try {
      const convId = await createOrGetConversation(friend._id);
      if (convId) {
        setShowNewChat(false);
        setFriendSearch("");
        queryClient.invalidateQueries({ queryKey: queryKeys.chats.conversations });
        setActiveChat({
          conversationId: convId,
          partner: friend,
          partnerPresenceSeed: { isOnline: isOnline(friend._id) },
        });
      } else {
        Alert.alert(t("common.error"), t("chats.openChatError"));
      }
    } catch (e: any) {
      const msg = e?.response?.data?.error ?? e?.message ?? t("chats.openChatGenericError");
      Alert.alert(t("common.error"), msg);
    } finally {
      setCreatingChat(false);
    }
  }, [isOnline, queryClient, t]);

  if (activeChat) {
    return (
      <ChatRoomScreen
        conversationId={activeChat.conversationId}
        partner={activeChat.partner}
        isGroup={!!activeChat.isGroup}
        memberCount={activeChat.memberCount}
        groupAdminId={activeChat.groupAdminId}
        groupDescription={activeChat.groupDescription}
        initialHighlightMessageId={activeChat.highlightMessageId}
        partnerPresenceSeed={activeChat.partnerPresenceSeed}
        onGoBack={() => {
          setActiveChat(null);
          refetch();
        }}
      />
    );
  }

  const answerInvite = async (convId: string, accept: boolean) => {
    try {
      await respondGroupInvite(convId, accept);
      showResult(
        accept ? "success" : "declined",
        t(accept ? "decisions.inviteAccepted" : "decisions.inviteDeclined")
      );
    } catch (e) {
      notify.error(getApiErrorMessage(e, t("common.error")));
    } finally {
      void refetchGroupInvites();
      void refetch();
    }
  };

  return (
    <TabScreenShell clearFloatingTabBar={false}>
      <MorphRefreshHeader
        {...morphRefresh.headerProps}
        refreshing={morphRefresh.refreshing || isRefetching}
      />
      <TourTarget id="chats.search">
        <View style={styles.searchBar}>
          <Icon name="search-outline" size={18} color={c.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder={t("chats.searchPlaceholder")}
            placeholderTextColor={c.textMuted}
            value={search}
            onChangeText={setSearch}
          />
          {!!search && (
            <Pressable onPress={() => setSearch("")}>
              <Icon name="close-circle" size={18} color={c.textMuted} />
            </Pressable>
          )}
          <Pressable
            onPress={() => setScheduledSheetOpen(true)}
            style={styles.headerIconBtn}
            accessibilityLabel={t("chats.scheduledMessagesA11y", {
              defaultValue: "Scheduled messages",
            })}
          >
            <Icon name="calendar-outline" size={22} color={c.brandNavy} />
          </Pressable>
          <Pressable
            onPress={() => navigation.navigate("Home", { screen: "ArchivedChats" })}
            style={styles.headerIconBtn}
            accessibilityLabel={t("chats.archivedChatsA11y")}
          >
            <Icon name="archive-outline" size={22} color={c.brandNavy} />
          </Pressable>
        </View>
      </TourTarget>

      {conversations.length > 0 && debouncedSearch.trim().length < 2 ? (
        <SegmentedControl<InboxFilter>
          style={{ marginHorizontal: space.md, marginBottom: space.sm }}
          value={filter}
          onChange={(next) => {
            haptics.tap();
            setFilter(next);
          }}
          options={[
            { key: "all", label: t("chats.filterAll", { defaultValue: "All" }) },
            { key: "unread", label: t("chats.filterUnread", { defaultValue: "Unread" }), badge: counts.unread },
            { key: "groups", label: t("chats.filterGroups", { defaultValue: "Groups" }) },
          ]}
        />
      ) : null}

      {isError && conversations.length > 0 ? (
        <View style={{ paddingHorizontal: space.md, paddingBottom: space.sm }}>
          <Banner
            tone="warning"
            title={t("chats.staleTitle", { defaultValue: "Couldn't refresh your chats" })}
            description={t("chats.staleBody", { defaultValue: "Showing what we have. Pull down to try again." })}
            action={{ label: t("common.retry", { defaultValue: "Retry" }), onPress: () => void refetch() }}
          />
        </View>
      ) : null}

      {groupInvites.length > 0 ? (
        <View style={styles.inviteSection}>
          <Text style={styles.inviteTitle}>{t("chats.groupRequests")}</Text>
          {groupInvites.map((inv: any) => {
            const convId = String(inv.conversationId ?? inv._id ?? "");
            const name = inv.groupName ?? t("chats.group");
            return (
              <View key={convId} style={styles.inviteRow}>
                <Icon name="people-outline" size={22} color={c.brandNavy} />
                <Text style={styles.inviteName} numberOfLines={1}>
                  {name}
                </Text>
                <Pressable
                  style={styles.inviteDecline}
                  onPress={() => {
                    confirmReject({
                      title: t("decisions.declineInviteTitle", { name }),
                      confirmLabel: t("chats.decline"),
                      cancelLabel: t("common.cancel"),
                      onConfirm: () => void answerInvite(convId, false),
                    });
                  }}
                >
                  <Text style={styles.inviteDeclineText}>{t("chats.decline")}</Text>
                </Pressable>
                <Pressable
                  style={styles.inviteBtn}
                  onPress={() => {
                    void answerInvite(convId, true);
                  }}
                >
                  <Text style={styles.inviteBtnText}>{t("chats.accept")}</Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      ) : null}

      {debouncedSearch.trim().length >= 2 ? (
        <GlobalMessageSearchResults
          query={search}
          currentUserId={currentUserId}
          onOpenResult={(conversationId, partner, targetMessageId, isGroup) => {
            setSearch("");
            setActiveChat({
              conversationId,
              partner: partner ?? { _id: conversationId, fullname: "Chat", isGroup },
              isGroup,
              highlightMessageId: targetMessageId,
            });
          }}
        />
      ) : null}

      {isLoading ? (
        <View style={{ padding: space.md }}>
          <SkeletonGroup count={5} renderRow={() => <ChatRowSkeleton />} />
        </View>
      ) : isError && conversations.length === 0 ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : debouncedSearch.trim().length >= 2 ? null : (
        <FlashList<any>
          keyboardShouldPersistTaps="handled"
          data={filtered as any[]}
          keyExtractor={(item, index) => flatListKeyExtractor(item, index)}
          onScroll={onListScroll}
          scrollEventThrottle={16}
          {...FLASHLIST_PERF_DEFAULTS}
          renderItem={({ item, index }) => {
            const partner = getPartner(item);
            const unread = item.unreadCount ?? 0;
            const isGroup = !!(item.isGroup || (partner as any).isGroup);
            const participants: any[] = item?.participants ?? [];
            const otherParticipant = participants.find(
              (p: any) => String(p?._id) !== currentUserId
            );
            const partnerOnline =
              !isGroup &&
              !(otherParticipant as { presenceHidden?: boolean } | undefined)?.presenceHidden &&
              (isOnline(partner._id) || otherParticipant?.isOnline === true);
            const name = partner.fullname ?? t("chats.unknownUser");
            const lastSenderId = String(item.lastMessageSenderId ?? "");
            const sender = participants.find((p: any) => String(p?._id) === lastSenderId);
            const rawPreview = formatLastMessagePreview(rawLastMessage(item), t);
            const preview = rawPreview
              ? withSenderPrefix(rawPreview, {
                  isMine: !!lastSenderId && lastSenderId === currentUserId,
                  isGroup,
                  senderName: sender?.fullname,
                  youLabel: t("chats.you", { defaultValue: "You" }),
                })
              : t("chats.tapToChat");
            const time = formatInboxTime(
              item.lastMessageAt ?? item.updatedAt,
              new Date(),
              { yesterday: t("chats.yesterday", { defaultValue: "Yesterday" }) }
            );
            const conversationId = String(item._id ?? item.id ?? "");
            return (
              <ConversationRow
                index={index}
                name={name}
                avatarUri={item.groupAvatar ?? partner.profile_picture}
                isGroup={isGroup}
                online={partnerOnline}
                preview={preview}
                time={time}
                unread={unread}
                onlineLabel={t("chats.online")}
                a11yLabel={[
                  name,
                  unread > 0
                    ? t("chats.unreadA11y", { count: unread, defaultValue: "{{count}} unread" })
                    : "",
                  time,
                  preview,
                ]
                  .filter(Boolean)
                  .join(", ")}
                onPress={() => {
                  haptics.tap();
                  setActiveChat({
                    conversationId,
                    isGroup,
                    memberCount: participants.length,
                    groupAdminId: item.groupAdmin ? String(item.groupAdmin) : undefined,
                    groupDescription: item.groupDescription ?? "",
                    partner: {
                      _id: partner._id,
                      fullname: partner.fullname,
                      profile_picture: partner.profile_picture,
                      isGroup,
                    },
                    partnerPresenceSeed: isGroup
                      ? undefined
                      : partnerPresenceSeedFromConversation(item, currentUserId, isOnline),
                  });
                }}
                onLongPress={() => {
                  haptics.press();
                  setActionTarget({ id: conversationId, name });
                }}
              />
            );
          }}
          refreshControl={
            <RefreshControl
              refreshing={morphRefresh.refreshing || isRefetching}
              onRefresh={morphRefresh.onRefreshControl}
              tintColor={c.iconPrimary}
            />
          }
          contentContainerStyle={
            filtered.length > 0 ? { paddingBottom: listPadBottom } : undefined
          }
          ListEmptyComponent={
            <EmptyState
              icon="chatbubbles-outline"
              title={
                search
                  ? t("chats.noMatchingConversations")
                  : filter === "unread"
                    ? t("chats.noUnread", { defaultValue: "You're all caught up" })
                    : filter === "groups"
                      ? t("chats.noGroups", { defaultValue: "No group chats yet" })
                      : t("chats.noConversations")
              }
              description={
                search
                  ? t("chats.noMatchingDescription")
                  : filter === "unread"
                    ? t("chats.noUnreadBody", { defaultValue: "No unread messages right now." })
                    : filter === "groups"
                      ? t("chats.noGroupsBody", {
                          defaultValue: "Create a group from the new chat button to message several people at once.",
                        })
                      : t("chats.emptyDescription")
              }
            />
          }
        />
      )}

      <Sheet
        visible={!!actionTarget}
        onClose={() => (deleteBusy ? undefined : setActionTarget(null))}
        title={actionTarget?.name ?? t("chats.chat")}
        description={t("chats.deleteChatConfirmBody", {
          defaultValue: "Delete removes the chat from your list only. The other person keeps their copy.",
        })}
      >
        <View style={{ gap: space.sm, paddingTop: space.sm }}>
          <Button
            label={t("chats.archive")}
            variant="secondary"
            disabled={deleteBusy}
            onPress={() => {
              const id = actionTarget?.id;
              setActionTarget(null);
              if (!id) return;
              void archiveChatConversation(id).then(() =>
                queryClient.invalidateQueries({ queryKey: queryKeys.chats.conversations })
              );
            }}
          />
          <Button
            label={t("chats.deleteForMe", { defaultValue: "Delete for me" })}
            variant="danger"
            loading={deleteBusy}
            onPress={() => actionTarget && void deleteForMe(actionTarget.id)}
          />
          <Button
            label={t("common.cancel")}
            variant="ghost"
            disabled={deleteBusy}
            onPress={() => setActionTarget(null)}
          />
        </View>
      </Sheet>

      {/* New Chat FAB */}
      <Pressable
        style={({ pressed }) => [
          styles.fab,
          { bottom: tabBarPad },
          pressed && { transform: [{ scale: 0.92 }] },
        ]}
        onPress={() => {
          haptics.press();
          setShowNewChat(true);
        }}
      >
        <Icon name="create-outline" size={24} color={c.brandTextOn} />
      </Pressable>

      {/* New Chat Modal — Friend Picker + Group */}
      <Modal
        visible={showNewChat}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => {
          setShowNewChat(false);
          setShowGroupCreate(false);
          setFriendSearch("");
          setGroupName("");
          setGroupDescription("");
          setGroupAvatarUri(null);
          setSelectedGroupMembers(new Set());
        }}
      >
        <KeyboardLiftView style={styles.modalRoot} keyboardVerticalOffset={pageSheetKeyboardOffset(insets)}>
          <View style={[styles.modalHeader, androidSheetTop]}>
            <Pressable onPress={() => {
              if (showGroupCreate) {
                setShowGroupCreate(false);
                setGroupName("");
                setSelectedGroupMembers(new Set());
              } else {
                setShowNewChat(false);
                setFriendSearch("");
              }
            }} hitSlop={12}>
              <Icon name={showGroupCreate ? "arrow-back" : "close"} size={24} color={c.text} />
            </Pressable>
            <Text style={styles.modalTitle}>
              {showGroupCreate ? t("chats.newGroup") : t("chats.newChat")}
            </Text>
            {showGroupCreate ? (
              <Pressable onPress={createGroup} disabled={creatingGroup} hitSlop={12}>
                {creatingGroup ? (
                  <ActivityIndicator size="small" color={c.iconPrimary} />
                ) : (
                  <Text style={[styles.modalCreateBtn, selectedGroupMembers.size < 2 && { opacity: 0.4 }]}>
                    {t("chats.create")}
                  </Text>
                )}
              </Pressable>
            ) : (
              <Pressable onPress={() => setShowGroupCreate(true)} hitSlop={12}>
                <Icon name="people" size={24} color={c.iconPrimary} />
              </Pressable>
            )}
          </View>

          {/* Group name input */}
          {showGroupCreate && (
            <>
              <View style={[styles.groupNameRow, { alignItems: "flex-start" }]}>
                <View style={{ alignItems: "center", width: 56 }}>
                  <Pressable onPress={pickGroupAvatar} style={styles.groupIconCircle}>
                    {groupAvatarUri ? (
                      <Image source={{ uri: groupAvatarUri }} style={{ width: 44, height: 44, borderRadius: 22 }} />
                    ) : (
                      <Icon name="camera-outline" size={22} color={c.brandTextOn} />
                    )}
                  </Pressable>
                  <Text style={{ fontSize: 11, color: c.textMuted, marginTop: 4, textAlign: "center" }}>
                    {t("chats.groupPhoto")}
                  </Text>
                </View>
                <View style={{ flex: 1, gap: 8 }}>
                  <TextInput
                    style={styles.groupNameInput}
                    placeholder={t("chats.groupNamePlaceholder")}
                    placeholderTextColor={c.textMuted}
                    value={groupName}
                    onChangeText={setGroupName}
                    autoFocus
                  />
                  <TextInput
                    style={[styles.groupNameInput, { borderBottomColor: c.border }]}
                    placeholder={t("chats.descriptionOptional")}
                    placeholderTextColor={c.textMuted}
                    value={groupDescription}
                    onChangeText={setGroupDescription}
                  />
                </View>
              </View>
              {selectedGroupMembers.size > 0 && (
                <View style={{ paddingHorizontal: space.md, paddingTop: 8 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={styles.selectedCount}>
                      {t("chats.friendsSelected", { count: selectedGroupMembers.size })}
                    </Text>
                    {selectedGroupMembers.size > 10 ? (
                      <Pressable onPress={() => setShowAllSelectedMembers(true)}>
                        <Text style={styles.modalCreateBtn}>{t("chats.seeAll")}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
                    {selectedMemberList.slice(0, 10).map((m, mi) => (
                      <View key={`${m._id}-${mi}`} style={{ alignItems: "center", marginRight: 10, width: 56 }}>
                        <Avatar uri={m.profile_picture} name={m.fullname} size={44} />
                        <Text style={{ fontSize: 10, color: c.textMuted, marginTop: 4 }} numberOfLines={1}>
                          {(m.fullname ?? "").split(" ")[0]}
                        </Text>
                      </View>
                    ))}
                  </ScrollView>
                </View>
              )}
            </>
          )}

          <View style={[styles.modalSearch, showGroupCreate && { marginTop: 8 }]}>
            <Icon name="search-outline" size={18} color={c.textMuted} />
            <TextInput
              style={styles.modalSearchInput}
              placeholder={showGroupCreate ? t("chats.addParticipants") : t("chats.searchFriends")}
              placeholderTextColor={c.textMuted}
              value={friendSearch}
              onChangeText={setFriendSearch}
            />
            {!!friendSearch && (
              <Pressable onPress={() => setFriendSearch("")}>
                <Icon name="close-circle" size={18} color={c.textMuted} />
              </Pressable>
            )}
          </View>

          {loadingFriends ? (
            <SkeletonGroup count={3} renderRow={() => <FriendRowSkeleton />} />
          ) : (
            <FlashList
              keyboardShouldPersistTaps="handled"
              data={friendsList}
              keyExtractor={flatListKeyExtractor}
              renderItem={({ item, index }) => {
                const isSelected = selectedGroupMembers.has(item._id);
                return (
                  <Pressable
                    style={({ pressed }) => [styles.friendRow, pressed && { opacity: 0.8 }, isSelected && styles.friendRowSelected]}
                    onPress={() => showGroupCreate ? toggleGroupMember(item._id) : openChatWithFriend(item)}
                    disabled={creatingChat}
                  >
                    <Avatar uri={item.profile_picture} name={item.fullname} size={44} />
                    <Text style={styles.friendName} numberOfLines={1}>
                      {item.fullname}
                    </Text>
                    {showGroupCreate ? (
                      <Icon name={isSelected ? "checkmark-circle" : "ellipse-outline"} size={24} color={isSelected ? c.brandNavy : c.textMuted} />
                    ) : creatingChat ? (
                      <ActivityIndicator size="small" color={c.iconPrimary} />
                    ) : (
                      <Icon name="chatbubble-outline" size={20} color={c.iconPrimary} />
                    )}
                  </Pressable>
                );
              }}
              contentContainerStyle={{ padding: space.md, gap: space.xs }}
              ListEmptyComponent={
                <EmptyState
                  icon="people-outline"
                  title={t("chats.noFriendsFound")}
                  description={
                    friendSearch ? t("chats.noFriendsMatch") : t("chats.addFriendsFromCommunity")
                  }
                />
              }
            />
          )}
        </KeyboardLiftView>
      </Modal>

      <Modal
        visible={showAllSelectedMembers}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowAllSelectedMembers(false)}
      >
        <View style={styles.modalRoot}>
          <View style={[styles.modalHeader, androidSheetTop]}>
            <Pressable onPress={() => setShowAllSelectedMembers(false)} hitSlop={12}>
              <Icon name="close" size={24} color={c.text} />
            </Pressable>
            <Text style={styles.modalTitle}>{t("chats.selectedMembers")}</Text>
            <View style={{ width: 24 }} />
          </View>
          <FlashList
            keyboardShouldPersistTaps="handled"
            data={selectedMemberList}
            keyExtractor={flatListKeyExtractor}
            {...FLASHLIST_PERF_DEFAULTS}
            renderItem={({ item }) => (
              <View style={styles.friendRow}>
                <Avatar uri={item.profile_picture} name={item.fullname} size={44} />
                <Text style={styles.friendName}>{item.fullname}</Text>
              </View>
            )}
            contentContainerStyle={{ padding: space.md, gap: space.xs }}
          />
        </View>
      </Modal>

      <ScheduledMessagesSheet
        visible={scheduledSheetOpen}
        onClose={() => setScheduledSheetOpen(false)}
        currentUserId={currentUserId}
      />
    </TabScreenShell>
  );
}


