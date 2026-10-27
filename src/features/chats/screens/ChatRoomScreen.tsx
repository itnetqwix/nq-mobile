import { blockUserById, reportUserById } from "../../settings/api/privacyApi";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import type { TFunction } from "i18next";
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  Animated,
  BackHandler,
  Image,
  Keyboard,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FLASHLIST_PERF_DEFAULTS } from "../../../lib/lists/flatListPerf";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChatMessageListSkeleton, KeyboardStickyComposerLayout } from "../../../components/ui";
import { space, useThemeColors } from "../../../theme";
import { getS3ImageUrl } from "../../../lib/imageUtils";
import { haptics } from "../../../lib/haptics";
import { queryKeys } from "../../../lib/queryKeys";
import { useDebouncedValue, SEARCH_LOCAL_DEBOUNCE_MS } from "../../../lib/timing";
import { useAuth } from "../../auth/context/AuthContext";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useSocket } from "../../socket/SocketContext";
import { useChatPartnerPresence, type PartnerPresenceSeed } from "../hooks/useChatPartnerPresence";
import { useNetworkOnline } from "../../../lib/networkStatusStore";
import { ChatMediaViewerModal } from "../components/ChatMediaViewerModal";
import { ChatVideoThumbnail } from "../components/ChatVideoThumbnail";
import { LockerViewerModal } from "../../dashboard/components/locker/LockerViewerModal";
import {
  buildChatMediaList,
  buildChatSharedMediaList,
  inferChatMediaKind,
  resolveChatMediaUri,
  type ChatSharedItem,
} from "../lib/chatMediaUtils";
import { newClientMessageId } from "../lib/chatClientId";
import { formatTypingLabel } from "../lib/typingLabel";
import { useTypingIndicator } from "../hooks/useTypingIndicator";
import { ChatDaySeparator } from "../components/ChatDaySeparator";
import { MessageBubble } from "../components/MessageBubble";
import { computeClusterFlags } from "../lib/chatClusters";
import { ChatMessageStatus } from "../components/ChatMessageStatus";
import { ChatPinnedBanner } from "../components/ChatPinnedBanner";
import {
  fetchGroupDetail,
  fetchGroupMembers,
  fetchPinnedMessage,
  pinChatMessage,
  reactToMessage,
  setConversationDisappearingTtl,
  transcribeVoiceMessage,
  unpinChatMessage,
} from "../api/chatActionsApi";
import {
  performDeleteChatMessage,
  performEditChatMessage,
} from "../lib/chatMessageActions";
import { GroupMembersSheet } from "../components/GroupMembersSheet";
import {
  MessageActionsSheet,
  type MessageAction,
} from "../components/MessageActionsSheet";
import { ForwardPickerSheet } from "../components/ForwardPickerSheet";
import { ScheduledMessageComposer } from "../components/ScheduledMessageComposer";
import {
  findMessageFlatRowIndex,
  formatChatDayLabel,
  groupMessagesByDayAsc,
  sortMessagesAsc,
} from "../lib/chatDateUtils";
import {
  getSearchableText,
  groupMessagesByDay,
  highlightQueryParts,
  messageMatchesQuery,
} from "../lib/chatSearchUtils";
import { useChatE2E } from "../hooks/useChatE2E";
import { useChatMessageHistory } from "../hooks/useChatMessageHistory";
import { useChatRoomActive } from "../hooks/useChatRoomActive";
import { useZizzyStore } from "../../ai/zizzyStore";
import { syncZizzyNavScreen } from "../../ai/ZizzyHost";
import { useChatRoomSocketSync } from "../hooks/useChatRoomSocketSync";
import { setActiveChatConversation } from "../lib/activeChatConversation";
import type { ChatMessage, SenderRef } from "../lib/chatMessageModel";
import { groupedReactions, userReactionEmoji } from "../lib/chatReactionDisplay";
import { isEncryptedChatContent } from "../crypto/chatEncryption";
import { postChatMessage, uploadAndSendChatMedia } from "../lib/chatSendHelper";
import { Icon } from "@/components/ui";
import {
  clearFailedChatSend,
  enqueueChatMessage,
  flushOfflineChatQueue,
  removeFromOfflineChatQueue,
  usePendingChatQueueCountForConversation,
  useFailedChatSends,
  type QueuedChatMessage,
} from "../lib/offlineChatQueue";
import { fetchChatPolicy } from "../api/chatActionsApi";
import { VoicePlayer } from "../components/VoicePlayer";
import { VoiceMicButton, type VoiceMode } from "../components/VoiceMicButton";
import { VoiceRecordingOverlay } from "../components/VoiceRecordingOverlay";
import { useVoiceNoteRecorder, type VoiceNoteResult } from "../hooks/useVoiceNoteRecorder";
import { waveformToMeta } from "../lib/voiceWaveform";
import { GamePlanMessageCard } from "../components/GamePlanMessageCard";
import { useGamePlanViewer } from "../../sessions/hooks/useGamePlanViewer";
import { isGamePlanMeta } from "../../sessions/lib/gamePlanChatMeta";
import { delay, formatDuration, formatLastSeenRelative, formatTime } from "../lib/chatFormat";
import { useChatRoomStyles } from "./chatRoomStyles";

type Props = {
  conversationId: string;
  partner: {
    _id: string;
    fullname?: string;
    profile_picture?: string;
    isGroup?: boolean;
  };
  isGroup?: boolean;
  memberCount?: number;
  groupAdminId?: string;
  groupDescription?: string;
  onGoBack: () => void;
  /** Open chat scrolled to this message (global search). */
  initialHighlightMessageId?: string;
  /** From inbox row / conversations API — keeps room presence in sync with the list. */
  partnerPresenceSeed?: PartnerPresenceSeed | null;
};

type ChatListRow =
  | { rowType: "day"; key: string; title: string }
  | { rowType: "message"; key: string; message: ChatMessage; first: boolean; last: boolean };

type Message = ChatMessage;

const resolveSenderId = (sender: SenderRef): string =>
  typeof sender === "object" && sender?._id ? String(sender._id) : String(sender);

const EMOJI_LIST = [
  "😀","😂","🥰","😍","😎","🤩","😢","😡","👍","👎",
  "❤️","🔥","🎉","💪","🙏","👏","🤝","💯","✅","⭐",
  "😊","🤗","😇","🤔","😏","🥳","😱","💀","👀","🙌",
];

const REPORT_REASON_KEYS = [
  "harassment",
  "spam",
  "inappropriate",
  "fakeAccount",
  "other",
] as const;

// ─── Main component ─────────────────────────────────────────────────────────

export function ChatRoomScreen({
  conversationId,
  partner,
  isGroup = false,
  memberCount,
  groupDescription: groupDescriptionProp,
  onGoBack,
  initialHighlightMessageId,
  partnerPresenceSeed,
}: Props) {
  const themeColors = useThemeColors();
  const { t } = useAppTranslation();
  const styles = useChatRoomStyles();
  const insets = useSafeAreaInsets();
  const { user: authUser } = useAuth();
  const { socket, isConnected } = useSocket();
  const deviceOnline = useNetworkOnline();
  const queryClient = useQueryClient();
  const flashListRef = useRef<FlashListRef<ChatListRow>>(null);
  const [text, setText] = useState("");
  const [localMessages, setLocalMessages] = useState<Message[]>([]);
  const [showAttach, setShowAttach] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [voiceMode, setVoiceMode] = useState<VoiceMode>("idle");
  const [voiceHint, setVoiceHint] = useState(false);
  const voiceCancelProgress = useRef(new Animated.Value(0)).current;
  const voiceLockProgress = useRef(new Animated.Value(0)).current;
  const [mediaViewer, setMediaViewer] = useState<{ index: number } | null>(null);
  const [pdfViewer, setPdfViewer] = useState<{ uri: string; title: string } | null>(null);
  const { openGamePlan, busySessionId: gamePlanBusyId, viewer: gamePlanViewer } = useGamePlanViewer();
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(
    initialHighlightMessageId ?? null
  );
  const { active: roomActive, activeRef: roomActiveRef } = useChatRoomActive();
  useEffect(() => {
    useZizzyStore.getState().setThreadOpen(roomActive);
    if (roomActive) useZizzyStore.getState().setAvoid("chat", 72 + insets.bottom);
    else useZizzyStore.getState().clearAvoid("chat");
    syncZizzyNavScreen();
    return () => {
      useZizzyStore.getState().setThreadOpen(false);
      useZizzyStore.getState().clearAvoid("chat");
      syncZizzyNavScreen();
    };
  }, [roomActive, insets.bottom]);
  const didInitialScrollRef = useRef(false);
  const isNearBottomRef = useRef(true);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const [unseenBelow, setUnseenBelow] = useState(0);
  const [profileSearch, setProfileSearch] = useState("");
  const debouncedProfileSearch = useDebouncedValue(profileSearch, SEARCH_LOCAL_DEBOUNCE_MS);
  const [profileTab, setProfileTab] = useState<"info" | "media" | "search">("info");
  const { partnerOnline, partnerLastSeen } = useChatPartnerPresence({
    partnerId: partner?._id,
    enabled: !isGroup,
    seed: partnerPresenceSeed,
  });
  const [disappearingTtlMinutes, setDisappearingTtlMinutes] = useState(0);
  const currentUserId = String((authUser as any)?._id ?? (authUser as any)?.id ?? "");
  const chatE2E = useChatE2E(isGroup ? undefined : partner?._id);
  const [showGroupSheet, setShowGroupSheet] = useState(false);
  const [liveMemberCount, setLiveMemberCount] = useState(memberCount ?? 0);

  const { data: groupMembersData } = useQuery({
    queryKey: queryKeys.chats.groupMembers(conversationId),
    queryFn: () => fetchGroupMembers(conversationId),
    enabled: isGroup,
    staleTime: 30_000,
  });

  const pendingSendCount = usePendingChatQueueCountForConversation(
    conversationId,
    isGroup ? undefined : partner?._id
  );

  const retryFailedMessage = useCallback(
    async (item: Message) => {
      if (item.status !== "failed") return;
      // A failed media bubble's `mediaUrl` is the local file path — retry must re-upload it
      // (queue flush does that when `mediaUrl` is empty and the local file is present).
      const local = item._local ?? null;
      await enqueueChatMessage({
        clientId: item._id,
        conversationId,
        receiverId: isGroup ? null : partner?._id ?? null,
        content: item.content,
        type: (item.type as QueuedChatMessage["type"]) ?? "text",
        mediaUrl: local ? null : item.mediaUrl ?? null,
        localFileUri: local?.fileUri ?? null,
        fileName: local?.fileName ?? null,
        mimeType: local?.mimeType ?? null,
        meta: item.meta ?? null,
        replyToMessageId: item.replyToMessageId ?? null,
        enqueuedAt: Date.now(),
        attempts: 0,
      });
      setLocalMessages((prev) => {
        const patched = { ...item, status: "sending" as const, pending: true };
        // The failed bubble may have been synthesized from the persisted
        // failed-sends store (not `localMessages` at all) when this screen
        // remounted after the failure happened elsewhere — add it if so.
        if (!prev.some((m) => m._id === item._id)) return [...prev, patched];
        return prev.map((m) => (m._id === item._id ? patched : m));
      });
      void flushOfflineChatQueue();
    },
    [conversationId, isGroup, partner?._id]
  );

  const applyEditMessage = useCallback(
    async (messageId: string, plain: string) => {
      const trimmed = plain.trim();
      if (!trimmed) return;
      const content = chatE2E.canEncrypt ? chatE2E.encryptForSend(trimmed) : trimmed;
      try {
        const result = await performEditChatMessage({
          messageId,
          content,
          conversationId,
        });
        if (result.queued) {
          haptics.warning();
          Alert.alert(t("chats.room.alerts.queuedTitle"), t("chats.room.alerts.editQueuedBody"));
        }
        queryClient.invalidateQueries({ queryKey: queryKeys.chats.messages(conversationId) });
      } catch (e: any) {
        Alert.alert(
          t("chats.room.alerts.editFailedTitle"),
          e?.response?.data?.message ?? t("chats.room.alerts.editFailedBody")
        );
      }
    },
    [chatE2E, conversationId, queryClient, t]
  );

  const applyDeleteMessage = useCallback(
    async (messageId: string) => {
      // A message that never reached the server (failed / queued) only exists locally.
      if (!/^[0-9a-f]{24}$/i.test(messageId)) {
        setLocalMessages((prev) => prev.filter((m) => m._id !== messageId));
        await removeFromOfflineChatQueue(messageId);
        await clearFailedChatSend(messageId);
        return;
      }
      try {
        const result = await performDeleteChatMessage({ messageId, conversationId });
        if (result.queued) {
          haptics.warning();
          setLocalMessages((prev) => prev.filter((m) => m._id !== messageId));
          Alert.alert(t("chats.room.alerts.queuedTitle"), t("chats.room.alerts.deleteQueuedBody"));
        } else {
          setLocalMessages((prev) => prev.filter((m) => m._id !== messageId));
        }
        queryClient.invalidateQueries({ queryKey: queryKeys.chats.messages(conversationId) });
      } catch (e: any) {
        Alert.alert(
          t("chats.room.alerts.deleteFailedTitle"),
          e?.response?.data?.message ?? t("chats.room.alerts.deleteFailedBody")
        );
      }
    },
    [conversationId, queryClient, t]
  );

  const groupAvatarUrl = isGroup
    ? getS3ImageUrl(groupMembersData?.groupAvatar ?? partner?.profile_picture)
    : null;

  useEffect(() => {
    if (groupMembersData?.members?.length) {
      setLiveMemberCount(groupMembersData.members.length);
    }
  }, [groupMembersData]);
  const [chatPolicy, setChatPolicy] = useState<{
    hasPaidSession: boolean;
    remainingToday: number;
    dailyLimit: number;
  } | null>(null);
  const [rateLimited, setRateLimited] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editTarget, setEditTarget] = useState<Message | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [actionMessage, setActionMessage] = useState<Message | null>(null);
  const [forwardMessageId, setForwardMessageId] = useState<string | null>(null);
  const [scheduleComposerOpen, setScheduleComposerOpen] = useState(false);

  useEffect(() => {
    if (isGroup || !partner?._id) return;
    (async () => {
      try {
        const data = await fetchChatPolicy(partner._id);
        if (data) setChatPolicy(data);
      } catch { /* non-critical */ }
    })();
  }, [partner?._id, isGroup]);

  // Android hardware back closes the thread (modals above it consume back first).
  // Focus-scoped so a thread left mounted on another tab never hijacks back.
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "android") return undefined;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        onGoBack();
        return true;
      });
      return () => sub.remove();
    }, [onGoBack])
  );

  useEffect(() => {
    didInitialScrollRef.current = false;
    isNearBottomRef.current = true;
    lastSeenLastIdRef.current = null;
    setUnseenBelow(0);
    setShowJumpToLatest(false);
  }, [conversationId]);

  useFocusEffect(
    useCallback(() => {
      setActiveChatConversation(conversationId);
      return () => setActiveChatConversation(null);
    }, [conversationId])
  );

  const { typingIds, emitTyping, stopTyping } = useTypingIndicator({
    socket,
    conversationId,
    currentUserId,
  });
  const partnerTyping = typingIds.length > 0;

  const handleTextChange = useCallback((t: string) => {
    setText(t);
    emitTyping();
  }, [emitTyping]);

  const {
    serverMessages,
    messagesLoading,
    messagesError,
    refetchMessages,
    hasMoreOlder,
    loadingOlder,
    loadEarlierMessages,
    patchServerMessages,
    messagesKey,
  } = useChatMessageHistory(conversationId, roomActiveRef);

  const { data: pinnedPayload } = useQuery({
    queryKey: queryKeys.chats.pinned(conversationId),
    queryFn: () => fetchPinnedMessage(conversationId),
    enabled: !!conversationId,
    staleTime: 30_000,
  });

  useChatRoomSocketSync({
    active: roomActive,
    activeRef: roomActiveRef,
    socket,
    isConnected,
    conversationId,
    currentUserId,
    queryClient,
    messagesKey,
    setLocalMessages,
    resolveSenderId,
    onDisappearingTtlChange: setDisappearingTtlMinutes,
  });

  useEffect(() => {
    if (!conversationId) return;
    void (async () => {
      try {
        if (isGroup) {
          const detail = await fetchGroupDetail(conversationId);
          if (typeof detail?.disappearingTtlMinutes === "number") {
            setDisappearingTtlMinutes(detail.disappearingTtlMinutes);
          }
        } else {
          const convs = queryClient.getQueryData<any[]>(queryKeys.chats.conversations);
          const conv = convs?.find((c) => String(c._id ?? c.id) === conversationId);
          if (typeof conv?.disappearingTtlMinutes === "number") {
            setDisappearingTtlMinutes(conv.disappearingTtlMinutes);
          }
        }
      } catch {
        /* non-critical */
      }
    })();
  }, [conversationId, isGroup, queryClient]);

  // Reconstructs "failed, tap to retry" bubbles for sends that exhausted
  // their retries while this screen wasn't mounted — otherwise those
  // messages just silently vanished with no trace in the thread.
  const persistedFailedSends = useFailedChatSends(
    conversationId,
    isGroup ? undefined : partner?._id
  );

  const allMessages = useMemo(() => {
    const seen = new Set<string>();
    const merged: Message[] = [];
    for (const m of serverMessages) {
      if (!seen.has(m._id)) { seen.add(m._id); merged.push(m); }
    }
    for (const m of localMessages) {
      if (!seen.has(m._id)) { seen.add(m._id); merged.push(m); }
    }
    for (const f of persistedFailedSends) {
      if (seen.has(f.clientId)) continue;
      seen.add(f.clientId);
      merged.push({
        _id: f.clientId,
        conversationId: f.conversationId ?? conversationId,
        senderId: currentUserId,
        receiverId: isGroup ? "" : (partner?._id ?? f.receiverId ?? ""),
        content: f.content,
        type: f.type,
        mediaUrl: f.localFileUri ?? f.mediaUrl ?? null,
        meta: f.meta ?? null,
        _local:
          f.localFileUri && f.fileName && f.mimeType
            ? { fileUri: f.localFileUri, fileName: f.fileName, mimeType: f.mimeType }
            : null,
        replyToMessageId: f.replyToMessageId ?? null,
        status: "failed",
        createdAt: new Date(f.failedAt).toISOString(),
        pending: false,
      } as Message);
    }
    return sortMessagesAsc(merged);
  }, [serverMessages, localMessages, persistedFailedSends, conversationId, currentUserId, isGroup, partner?._id]);

  useEffect(() => {
    setLocalMessages((prev) => {
      const serverIds = new Set(serverMessages.map((m) => m._id));
      const remaining = prev.filter((m) => !serverIds.has(m._id));
      return remaining.length === prev.length ? prev : remaining;
    });
  }, [serverMessages]);

  const senderNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of groupMembersData?.members ?? []) {
      map.set(String(m._id), m.fullname ?? t("chats.room.member"));
    }
    for (const m of allMessages) {
      const s = m.senderId;
      if (s && typeof s === "object" && s.fullname) {
        map.set(String(s._id), s.fullname);
      }
    }
    return map;
  }, [groupMembersData, allMessages, t]);

  // Keep each message object's identity across recomputes unless its source row or its
  // decrypted content changed, so memoized bubbles don't re-render on every new message.
  const displayCacheRef = useRef(new Map<string, { src: Message; out: Message & { _encrypted: boolean } }>());
  const displayMessages = useMemo(() => {
    const nextCache = new Map<string, { src: Message; out: Message & { _encrypted: boolean } }>();
    const rows = allMessages.map((m) => {
      const content = isGroup ? m.content : chatE2E.decryptForDisplay(m.content);
      const prev = displayCacheRef.current.get(m._id);
      if (prev && prev.src === m && prev.out.content === content) {
        nextCache.set(m._id, prev);
        return prev.out;
      }
      const out = {
        ...m,
        content,
        _encrypted: !isGroup && isEncryptedChatContent(m.content),
      };
      nextCache.set(m._id, { src: m, out });
      return out;
    });
    displayCacheRef.current = nextCache;
    return rows;
  }, [allMessages, chatE2E.decryptForDisplay, isGroup]);

  const messageById = useMemo(() => {
    const map = new Map<string, Message>();
    for (const m of displayMessages) map.set(m._id, m);
    return map;
  }, [displayMessages]);

  const dayLabels = useMemo(
    () => ({
      today: t("chats.room.dayToday", { defaultValue: "Today" }),
      yesterday: t("chats.room.dayYesterday", { defaultValue: "Yesterday" }),
      earlier: t("chats.room.dayEarlier", { defaultValue: "Earlier" }),
    }),
    [t]
  );
  const messageSections = useMemo(
    () => groupMessagesByDayAsc(displayMessages, dayLabels),
    [displayMessages, dayLabels]
  );

  const chatListRows = useMemo((): ChatListRow[] => {
    const rows: ChatListRow[] = [];
    for (const section of messageSections) {
      rows.push({ rowType: "day", key: `day-${section.title}`, title: section.title });
      const flags = computeClusterFlags(
        section.data.map((m) => ({
          senderKey: m.type === "system" ? null : resolveSenderId(m.senderId),
          createdAt: m.createdAt,
        }))
      );
      section.data.forEach((message, i) => {
        rows.push({
          rowType: "message",
          key: message._id,
          message,
          first: flags[i].first,
          last: flags[i].last,
        });
      });
    }
    return rows;
  }, [messageSections]);

  const scrollToLatestMessage = useCallback((animated: boolean) => {
    const list = flashListRef.current;
    if (!list || chatListRows.length === 0) return;
    try {
      list.scrollToEnd({ animated });
    } catch {
      /* FlashList not laid out yet */
    }
  }, [chatListRows.length]);

  // Only follow the conversation to the bottom when the user is already there (or sent
  // the message). Loading older history or receiving a message while reading back must
  // not yank the list; instead surface a "new messages" jump pill.
  const lastMessage = allMessages[allMessages.length - 1];
  const lastMessageId = lastMessage?._id ?? null;
  const lastMessageIsMine = !!lastMessage && resolveSenderId(lastMessage.senderId) === currentUserId;
  const lastSeenLastIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!lastMessageId) return;
    const prevId = lastSeenLastIdRef.current;
    lastSeenLastIdRef.current = lastMessageId;
    if (!didInitialScrollRef.current) {
      didInitialScrollRef.current = true;
      const t = setTimeout(() => scrollToLatestMessage(false), 60);
      return () => clearTimeout(t);
    }
    if (prevId === lastMessageId) return;
    if (isNearBottomRef.current || lastMessageIsMine) {
      const t = setTimeout(() => scrollToLatestMessage(true), 60);
      return () => clearTimeout(t);
    }
    setUnseenBelow((n) => n + 1);
  }, [lastMessageId, lastMessageIsMine, scrollToLatestMessage]);

  const onMessageListScroll = useCallback(
    (e: { nativeEvent: { contentOffset: { y: number }; contentSize: { height: number }; layoutMeasurement: { height: number } } }) => {
      const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
      const distance = contentSize.height - contentOffset.y - layoutMeasurement.height;
      const near = distance < 160;
      isNearBottomRef.current = near;
      setShowJumpToLatest(distance > 320);
      if (near) setUnseenBelow(0);
    },
    []
  );

  const jumpToLatest = useCallback(() => {
    setUnseenBelow(0);
    scrollToLatestMessage(true);
  }, [scrollToLatestMessage]);

  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const onShow = () => {
      if (allMessages.length > 0) {
        setTimeout(() => scrollToLatestMessage(true), Platform.OS === "ios" ? 60 : 140);
      }
    };
    const showSub = Keyboard.addListener(showEvent, onShow);
    return () => showSub.remove();
  }, [allMessages.length, scrollToLatestMessage]);

  const applyReaction = useCallback(
    (messageId: string, emoji: string) => {
      const patch = (rows: ChatMessage[]) =>
        rows.map((m) => {
          if (m._id !== messageId) return m;
          const existing = m.reactions ?? [];
          const mine = existing.find((r) => String(r.user_id) === currentUserId);
          let next = existing.filter((r) => String(r.user_id) !== currentUserId);
          if (!mine || mine.emoji !== emoji) {
            next = [...next, { user_id: currentUserId, emoji }];
          }
          return { ...m, reactions: next };
        });
      setLocalMessages(patch);
      patchServerMessages(patch);
    },
    [currentUserId, patchServerMessages]
  );

  const markLocalFailed = useCallback((tempId: string) => {
    setLocalMessages((prev) =>
      prev.map((m) => (m._id === tempId ? { ...m, status: "failed" as const, pending: false } : m))
    );
  }, []);

  // ─── Send text ──────────────────────────────────────────────────────────────

  const sendMessage = useCallback(async () => {
    const plain = text.trim();
    if (!plain) return;
    if (!isGroup && !partner?._id) return;
    const content = chatE2E.canEncrypt ? chatE2E.encryptForSend(plain) : plain;
    setText("");
    setShowEmoji(false);
    const replyId = replyTo?._id ?? null;
    setReplyTo(null);
    stopTyping();
    const tempId = newClientMessageId();
    const tempMsg: Message = {
      _id: tempId,
      senderId: currentUserId,
      receiverId: isGroup ? "" : partner._id,
      content,
      type: "text",
      status: "sending",
      pending: true,
      createdAt: new Date().toISOString(),
    };
    setLocalMessages((prev) => [...prev, tempMsg]);
    try {
      const result = await postChatMessage({
        clientMessageId: tempId,
        conversationId,
        receiverId: isGroup ? undefined : partner._id,
        content,
        type: "text",
        replyToMessageId: replyId,
      });
      if (!result.ok) {
        if (result.status === 429) {
          // Not retriable today: drop the bubble and give the text back to the composer.
          setLocalMessages((prev) => prev.filter((m) => m._id !== tempId));
          setText((cur) => (cur.trim() ? cur : plain));
          haptics.warning();
          setRateLimited(true);
          setChatPolicy((p) =>
            p
              ? {
                  ...p,
                  remainingToday: Number(result.policy?.remainingToday ?? 0),
                }
              : p
          );
          Alert.alert(
            t("chats.room.alerts.limitReachedTitle"),
            result.error ?? t("chats.room.alerts.limitReachedBody")
          );
        } else {
          // Keep the message as a failed bubble ("tap to retry") instead of losing the text.
          markLocalFailed(tempId);
          haptics.error();
          Alert.alert(
            t("chats.room.alerts.sendFailedTitle"),
            result.error ?? t("chats.room.alerts.sendFailedBody")
          );
        }
        return;
      }
      if (result.queued) {
        haptics.warning();
        setLocalMessages((prev) =>
          prev.map((m) =>
            m._id === tempId ? { ...m, status: "sending" as const, pending: true } : m
          )
        );
        Alert.alert(
          t("chats.room.alerts.queuedTitle"),
          t("chats.room.alerts.queuedOffline")
        );
        return;
      }
      setLocalMessages((prev) =>
        prev.map((m) =>
          m._id === tempId
            ? {
                ...(result.message as Message),
                _id: String((result.message as Message)._id),
                status: "sent" as const,
                pending: false,
              }
            : m
        )
      );
      queryClient.invalidateQueries({ queryKey: queryKeys.chats.conversations });
      if (chatPolicy && !chatPolicy.hasPaidSession) {
        setChatPolicy((p) => (p ? { ...p, remainingToday: Math.max(0, p.remainingToday - 1) } : p));
      }
    } catch {
      haptics.error();
      markLocalFailed(tempId);
    }
  }, [
    text,
    partner,
    isGroup,
    currentUserId,
    socket,
    conversationId,
    queryClient,
    chatPolicy,
    chatE2E,
    replyTo,
    markLocalFailed,
    stopTyping,
    t,
  ]);

  // ─── Send media ─────────────────────────────────────────────────────────────

  const sendMediaMessage = useCallback(
    async (
      fileUri: string,
      fileName: string,
      mimeType: string,
      type: "image" | "video" | "voice" | "file",
      meta?: Record<string, unknown> | null
    ) => {
      if (!isGroup && !partner?._id) return;
      const tempId = newClientMessageId();
      const label =
        type === "image"
          ? t("chats.room.mediaPhoto")
          : type === "video"
            ? t("chats.room.mediaVideo")
            : type === "voice"
              ? t("chats.room.mediaVoice")
              : fileName;
      setLocalMessages((prev) => [...prev, {
        _id: tempId,
        senderId: currentUserId,
        receiverId: isGroup ? "" : partner._id,
        content: label,
        type,
        mediaUrl: fileUri,
        meta: meta ?? null,
        _local: { fileUri, fileName, mimeType },
        status: "sending",
        pending: true,
        createdAt: new Date().toISOString(),
      }]);
      try {
        const result = await uploadAndSendChatMedia({
          clientMessageId: tempId,
          conversationId,
          receiverId: isGroup ? undefined : partner._id,
          content: label,
          type,
          fileUri,
          fileName,
          mimeType,
          meta,
        });
        if (!result.ok) {
          if (result.status === 429) {
            setLocalMessages((prev) => prev.filter((m) => m._id !== tempId));
            setRateLimited(true);
            Alert.alert(
              t("chats.room.alerts.limitReachedTitle"),
              result.error ?? t("chats.room.alerts.limitReachedBody")
            );
          } else {
            markLocalFailed(tempId);
            Alert.alert(
              t("chats.room.alerts.uploadFailedTitle"),
              result.error ?? t("chats.room.alerts.uploadFailedBody")
            );
          }
          return;
        }
        if (result.queued) {
          Alert.alert(
            t("chats.room.alerts.queuedTitle"),
            t("chats.room.alerts.queuedOffline")
          );
          return;
        }
        if (result.message) {
          setLocalMessages((prev) =>
            prev.map((m) =>
              m._id === tempId
                ? {
                    ...(result.message as Message),
                    _id: String((result.message as Message)._id),
                    status: "sent" as const,
                    pending: false,
                  }
                : m
            )
          );
        }
        queryClient.invalidateQueries({ queryKey: queryKeys.chats.conversations });
        if (chatPolicy && !chatPolicy.hasPaidSession) {
          setChatPolicy((p) => (p ? { ...p, remainingToday: Math.max(0, p.remainingToday - 1) } : p));
        }
      } catch (e: any) {
        markLocalFailed(tempId);
        Alert.alert(
          t("chats.room.alerts.uploadFailedTitle"),
          e?.message ?? t("chats.room.alerts.uploadFailedBody")
        );
      }
    },
    [partner, isGroup, currentUserId, conversationId, queryClient, chatPolicy, markLocalFailed, t]
  );

  // ─── Pick/capture media ─────────────────────────────────────────────────────

  const pickImage = useCallback(async () => {
    setShowAttach(false);
    await delay(600);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          t("chats.room.alerts.permissionTitle"),
          t("chats.room.alerts.permissionPhotoLibrary")
        );
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const ext = (asset.uri.split(".").pop() ?? "jpg").toLowerCase();
      await sendMediaMessage(asset.uri, `photo_${Date.now()}.${ext}`, asset.mimeType ?? `image/${ext}`, "image");
    } catch (e: any) {
      Alert.alert(t("common.error"), e?.message ?? t("chats.room.alerts.couldNotPickImage"));
    }
  }, [sendMediaMessage, t]);

  const pickDocument = useCallback(async () => {
    setShowAttach(false);
    await delay(400);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "application/pdf",
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      await sendMediaMessage(
        asset.uri,
        asset.name || `document_${Date.now()}.pdf`,
        asset.mimeType || "application/pdf",
        "file"
      );
    } catch (e: any) {
      Alert.alert(t("common.error"), e?.message ?? t("chats.room.alerts.uploadFailedBody"));
    }
  }, [sendMediaMessage, t]);

  const takePhoto = useCallback(async () => {
    setShowAttach(false);
    await delay(600);
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          t("chats.room.alerts.permissionTitle"),
          t("chats.room.alerts.permissionCamera")
        );
        return;
      }
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.8 });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const ext = (asset.uri.split(".").pop() ?? "jpg").toLowerCase();
      await sendMediaMessage(asset.uri, `camera_${Date.now()}.${ext}`, asset.mimeType ?? `image/${ext}`, "image");
    } catch (e: any) {
      Alert.alert(t("common.error"), e?.message ?? t("chats.room.alerts.couldNotTakePhoto"));
    }
  }, [sendMediaMessage, t]);

  const pickVideo = useCallback(async () => {
    setShowAttach(false);
    await delay(600);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          t("chats.room.alerts.permissionTitle"),
          t("chats.room.alerts.permissionPhotoLibrary")
        );
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["videos"], quality: 0.7, videoMaxDuration: 120 });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const ext = (asset.uri.split(".").pop() ?? "mp4").toLowerCase();
      await sendMediaMessage(asset.uri, `video_${Date.now()}.${ext}`, asset.mimeType ?? `video/${ext}`, "video");
    } catch (e: any) {
      Alert.alert(t("common.error"), e?.message ?? t("chats.room.alerts.couldNotPickVideo"));
    }
  }, [sendMediaMessage, t]);

  // ─── Voice recording ────────────────────────────────────────────────────────

  const handleVoiceResult = useCallback(
    (result: VoiceNoteResult) => {
      setVoiceMode("idle");
      if (result.recording) {
        const { uri, durationMs, waveform } = result.recording;
        void sendMediaMessage(uri, `voice_${Date.now()}.m4a`, "audio/mp4", "voice", {
          durationMs,
          waveform: waveformToMeta(waveform),
          mimeType: "audio/mp4",
        });
        return;
      }
      if (result.error === "permission") {
        Alert.alert(
          t("chats.room.alerts.permissionTitle"),
          t("chats.room.alerts.permissionMicrophone"),
          [
            { text: t("common.cancel"), style: "cancel" },
            {
              text: t("chats.room.alerts.openSettings", { defaultValue: "Open Settings" }),
              onPress: () => void Linking.openSettings(),
            },
          ]
        );
      } else if (result.error === "tooShort") {
        setVoiceHint(true);
      } else if (result.error === "record") {
        Alert.alert(t("common.error"), result.message ?? t("chats.room.alerts.couldNotStartRecording"));
      }
    },
    [sendMediaMessage, t]
  );

  const voice = useVoiceNoteRecorder({ onResult: handleVoiceResult });

  useEffect(() => {
    if (!voiceHint) return;
    const timer = setTimeout(() => setVoiceHint(false), 2200);
    return () => clearTimeout(timer);
  }, [voiceHint]);

  /** "Voice" in the attach sheet: start a hands-free (locked) recording. */
  const startLockedRecording = useCallback(async () => {
    setShowAttach(false);
    await delay(300);
    setVoiceMode("locked");
    await voice.start();
    if (voice.stateRef.current !== "recording") setVoiceMode("idle");
  }, [voice]);

  const cancelVoiceRecording = useCallback(() => {
    setVoiceMode("idle");
    void voice.cancel();
  }, [voice]);

  const sendVoiceRecording = useCallback(() => {
    haptics.press();
    void voice.stop();
  }, [voice]);

  const insertEmoji = useCallback((emoji: string) => setText((prev) => prev + emoji), []);

  const messageActions = useMemo((): MessageAction[] => {
    if (!actionMessage) return [];
    const item = actionMessage;
    const senderId = resolveSenderId(item.senderId);
    const isMine = senderId === currentUserId;
    const actions: MessageAction[] = [
      {
        id: "reply",
        label: t("chats.room.actions.reply"),
        icon: "arrow-undo-outline",
        onPress: () => setReplyTo(item),
      },
    ];

    const plainText = chatE2E.decryptForDisplay(item.content);
    if (item.type === "text" || plainText.trim()) {
      actions.push({
        id: "copy",
        label: t("chats.room.actions.copy"),
        icon: "copy-outline",
        onPress: () => {
          void (async () => {
            const Clipboard = require("expo-clipboard") as {
              setStringAsync: (value: string) => Promise<void>;
            };
            await Clipboard.setStringAsync(plainText);
          })();
        },
      });
    }

    actions.push({
      id: "forward",
      label: t("chats.room.actions.forward"),
      icon: "arrow-redo-outline",
      onPress: () => setForwardMessageId(item._id),
    });

    actions.push({
      id: "pin",
      label:
        pinnedPayload?.message?._id === item._id
          ? t("chats.room.actions.unpin")
          : t("chats.room.actions.pin"),
      icon: "pin-outline",
      onPress: () => {
        void (async () => {
          try {
            if (pinnedPayload?.message?._id === item._id) {
              await unpinChatMessage(conversationId);
            } else {
              await pinChatMessage(item._id);
            }
            await queryClient.invalidateQueries({
              queryKey: queryKeys.chats.pinned(conversationId),
            });
          } catch (e: any) {
            Alert.alert(
              t("chats.room.alerts.pinFailedTitle"),
              e?.response?.data?.message ?? t("chats.room.alerts.pinFailedBody")
            );
          }
        })();
      },
    });

    if (item.type === "voice") {
      actions.push({
        id: "transcribe",
        label: item.transcript
          ? t("chats.room.actions.viewTranscript")
          : t("chats.room.actions.transcribe"),
        icon: "text-outline",
        onPress: () => {
          if (item.transcript) {
            Alert.alert(t("chats.room.alerts.transcriptTitle"), item.transcript);
            return;
          }
          void transcribeVoiceMessage(item._id)
            .then((res: any) => {
              const text = res?.transcript ?? res?.message?.transcript;
              if (text) {
                patchServerMessages((rows) =>
                  rows.map((m) =>
                    m._id === item._id ? { ...m, transcript: text, transcriptStatus: "ready" } : m
                  )
                );
                Alert.alert(t("chats.room.alerts.transcriptTitle"), text);
              } else {
                queryClient.invalidateQueries({ queryKey: messagesKey });
              }
            })
            .catch((e: any) => {
              Alert.alert(
                t("chats.room.alerts.transcribeFailedTitle"),
                e?.response?.data?.message ?? t("chats.room.alerts.transcribeFailedBody")
              );
            });
        },
      });
    }

    if (isMine && item.type === "text") {
      const canEdit = Date.now() - new Date(item.createdAt).getTime() < 30 * 60 * 1000;
      if (canEdit) {
        actions.push({
          id: "edit",
          label: t("chats.room.actions.edit"),
          icon: "create-outline",
          onPress: () => {
            if (Platform.OS === "ios") {
              Alert.prompt(t("chats.room.sheets.editMessage"), undefined, (value) => {
                if (!value?.trim()) return;
                void applyEditMessage(item._id, value);
              }, "plain-text", plainText);
            } else {
              setEditDraft(plainText);
              setEditTarget(item);
            }
          },
        });
      }
    }

    if (isMine) {
      actions.push({
        id: "delete",
        label: t("chats.room.actions.delete"),
        icon: "trash-outline",
        destructive: true,
        onPress: () => {
          void applyDeleteMessage(item._id);
        },
      });
    } else if (!isMine) {
      actions.push({
        id: "report",
        label: t("chats.room.actions.report"),
        icon: "flag-outline",
        destructive: true,
        onPress: () => {
          Alert.alert(t("chats.room.alerts.reportReasonTitle"), "", [
            ...REPORT_REASON_KEYS.map((reasonKey) => ({
              text: t(`chats.room.reportReasons.${reasonKey}`),
              onPress: async () => {
                try {
                  await reportUserById(partner?._id, t(`chats.room.reportReasons.${reasonKey}`));
                  Alert.alert(
                    t("chats.room.alerts.reportSubmittedTitle"),
                    t("chats.room.alerts.reportSubmittedBody")
                  );
                } catch (err: any) {
                  Alert.alert(
                    t("common.error"),
                    err?.response?.data?.error ?? t("chats.room.alerts.reportFailedBody")
                  );
                }
              },
            })),
            { text: t("common.cancel"), style: "cancel" },
          ]);
        },
      });
    }

    return actions;
  }, [
    actionMessage,
    chatE2E,
    conversationId,
    currentUserId,
    partner?._id,
    pinnedPayload?.message?._id,
    patchServerMessages,
    messagesKey,
    applyEditMessage,
    applyDeleteMessage,
    queryClient,
    resolveSenderId,
    t,
  ]);

  const openDisappearingPicker = useCallback(() => {
    const options = [
      t("chats.room.disappearing.off"),
      t("chats.room.disappearing.24hours"),
      t("chats.room.disappearing.7days"),
      t("common.cancel"),
    ];
    const apply = async (minutes: number) => {
      try {
        await setConversationDisappearingTtl(conversationId, minutes);
        setDisappearingTtlMinutes(minutes);
      } catch (e: any) {
        Alert.alert(
          t("common.error"),
          e?.response?.data?.message ?? t("chats.room.alerts.disappearingUpdateFailed")
        );
      }
    };
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        { options, cancelButtonIndex: 3 },
        (i) => {
          if (i === 0) void apply(0);
          if (i === 1) void apply(1440);
          if (i === 2) void apply(10080);
        }
      );
    } else {
      Alert.alert(
        t("chats.room.alerts.disappearingTitle"),
        t("chats.room.alerts.disappearingPrompt"),
        [
          { text: t("chats.room.disappearing.off"), onPress: () => void apply(0) },
          { text: t("chats.room.disappearing.24hours"), onPress: () => void apply(1440) },
          { text: t("chats.room.disappearing.7days"), onPress: () => void apply(10080) },
          { text: t("common.cancel"), style: "cancel" },
        ]
      );
    }
  }, [conversationId, t]);

  const disappearingLabel =
    disappearingTtlMinutes <= 0
      ? t("chats.room.disappearing.off")
      : disappearingTtlMinutes >= 10080
        ? t("chats.room.disappearing.7days")
        : disappearingTtlMinutes >= 1440
          ? t("chats.room.disappearing.24hours")
          : t("chats.room.disappearing.minutes", { count: disappearingTtlMinutes });

  const pinnedMessage = pinnedPayload?.message as ChatMessage | undefined;
  const pinnedPreview = pinnedMessage
    ? (() => {
        const text = isGroup
          ? pinnedMessage.content
          : chatE2E.decryptForDisplay(pinnedMessage.content);
        if (text?.trim()) return text;
        if (pinnedMessage.type === "voice") return t("chats.room.pinnedPreviewVoice");
        if (pinnedMessage.type === "image") return t("chats.room.pinnedPreviewPhoto");
        if (pinnedMessage.type === "video") return t("chats.room.pinnedPreviewVideo");
        return t("chats.room.pinnedPreviewDefault");
      })()
    : "";

  // Older history now loads automatically as the user scrolls to the top
  // (`onStartReached` below) — this header is just the loading spinner while
  // that fetch is in flight, plus a tap-to-retry fallback if it ever stalls
  // (e.g. `onStartReached` didn't fire because the list never got tall
  // enough to scroll).
  const loadEarlierHeader = useMemo(
    () =>
      hasMoreOlder ? (
        <Pressable
          style={styles.loadEarlierBtn}
          onPress={() => void loadEarlierMessages()}
          disabled={loadingOlder}
        >
          {loadingOlder ? (
            <ActivityIndicator size="small" color={themeColors.brandNavy} />
          ) : (
            <Text style={styles.loadEarlierText}>{t("chats.room.loadEarlier")}</Text>
          )}
        </Pressable>
      ) : null,
    [hasMoreOlder, loadEarlierMessages, loadingOlder, styles.loadEarlierBtn, styles.loadEarlierText, themeColors.brandNavy, t]
  );

  const onStartReached = useCallback(() => {
    if (hasMoreOlder && !loadingOlder) void loadEarlierMessages();
  }, [hasMoreOlder, loadingOlder, loadEarlierMessages]);

  // ─── Profile actions ──────────────────────────────────────────────────────

  const handleProfileAction = useCallback(() => {
    const displayName = partner?.fullname ?? t("chats.room.defaultChatName");
    if (isGroup) {
      const options = [t("chats.room.disappearingSetting"), t("common.cancel")];
      if (Platform.OS === "ios") {
        ActionSheetIOS.showActionSheetWithOptions(
          { options, cancelButtonIndex: 1, title: displayName },
          (idx) => {
            if (idx === 0) openDisappearingPicker();
          }
        );
      } else {
        Alert.alert(displayName, undefined, [
          { text: t("chats.room.disappearingSetting"), onPress: openDisappearingPicker },
          { text: t("common.cancel"), style: "cancel" },
        ]);
      }
      return;
    }
    const options = [
      t("chats.room.alerts.blockUserTitle"),
      t("chats.room.alerts.reportUser"),
      t("common.cancel"),
    ];
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options,
          destructiveButtonIndex: 0,
          cancelButtonIndex: 2,
          title: partner?.fullname ?? t("chats.room.defaultUserName"),
        },
        async (idx) => {
          if (idx === 0) {
            Alert.alert(
              t("chats.room.alerts.blockUserTitle"),
              t("chats.room.alerts.blockConfirmBody", { name: partner?.fullname }),
              [
                { text: t("common.cancel"), style: "cancel" },
                {
                  text: t("chats.room.alerts.blockAction"),
                  style: "destructive",
                  onPress: async () => {
                    try {
                      await blockUserById(partner._id);
                      Alert.alert(t("common.done"), t("chats.room.alerts.blockDoneBody"));
                      onGoBack();
                    } catch (e: any) {
                      Alert.alert(
                        t("common.error"),
                        e?.response?.data?.error ?? t("chats.room.alerts.blockFailedBody")
                      );
                    }
                  },
                },
              ]
            );
          } else if (idx === 1) {
            ActionSheetIOS.showActionSheetWithOptions(
              {
                options: [
                  ...REPORT_REASON_KEYS.map((key) => t(`chats.room.reportReasons.${key}`)),
                  t("common.cancel"),
                ],
                cancelButtonIndex: REPORT_REASON_KEYS.length,
                title: t("chats.room.alerts.reportReasonTitle"),
              },
              async (rIdx) => {
                if (rIdx >= REPORT_REASON_KEYS.length) return;
                const reasonKey = REPORT_REASON_KEYS[rIdx];
                try {
                  await reportUserById(partner._id, t(`chats.room.reportReasons.${reasonKey}`));
                  Alert.alert(
                    t("chats.room.alerts.reportSubmittedTitle"),
                    t("chats.room.alerts.reportSubmittedBody")
                  );
                } catch (e: any) {
                  Alert.alert(
                    t("common.error"),
                    e?.response?.data?.error ?? t("chats.room.alerts.reportFailedBody")
                  );
                }
              }
            );
          }
        }
      );
    } else {
      Alert.alert(
        partner?.fullname ?? t("chats.room.defaultUserName"),
        t("chats.room.alerts.chooseAction"),
        [
          {
            text: t("chats.room.alerts.blockUserTitle"),
            style: "destructive",
            onPress: () => {
              Alert.alert(
                t("chats.room.alerts.blockConfirmTitle"),
                t("chats.room.alerts.blockConfirmBody", { name: partner?.fullname }),
                [
                  { text: t("common.cancel"), style: "cancel" },
                  {
                    text: t("chats.room.alerts.blockAction"),
                    style: "destructive",
                    onPress: async () => {
                      try {
                        await blockUserById(partner._id);
                        Alert.alert(t("common.done"), t("chats.room.alerts.blockDoneBody"));
                        onGoBack();
                      } catch (e: any) {
                        Alert.alert(
                          t("common.error"),
                          e?.response?.data?.error ?? t("chats.room.alerts.blockFailedBody")
                        );
                      }
                    },
                  },
                ]
              );
            },
          },
          {
            text: t("chats.room.alerts.reportUser"),
            onPress: () => {
              Alert.alert(t("chats.room.alerts.reportReasonTitle"), "", [
                ...REPORT_REASON_KEYS.map((reasonKey) => ({
                  text: t(`chats.room.reportReasons.${reasonKey}`),
                  onPress: async () => {
                    try {
                      await reportUserById(partner._id, t(`chats.room.reportReasons.${reasonKey}`));
                      Alert.alert(
                        t("chats.room.alerts.reportSubmittedTitle"),
                        t("chats.room.alerts.reportSubmittedShort")
                      );
                    } catch (e: any) {
                      Alert.alert(
                        t("common.error"),
                        e?.response?.data?.error ?? t("chats.room.alerts.reportFailedBody")
                      );
                    }
                  },
                })),
                { text: t("common.cancel"), style: "cancel" as const },
              ]);
            },
          },
          { text: t("common.cancel"), style: "cancel" },
        ]
      );
    }
  }, [isGroup, onGoBack, openDisappearingPicker, partner, t]);

  const chatMediaItems = useMemo(() => buildChatMediaList(allMessages), [allMessages]);
  const sharedMediaItems = useMemo(() => buildChatSharedMediaList(allMessages), [allMessages]);

  const openMediaViewer = useCallback(
    (messageId: string) => {
      const index = chatMediaItems.findIndex((m) => m.id === messageId);
      if (index >= 0) setMediaViewer({ index });
    },
    [chatMediaItems]
  );

  const jumpToMessage = useCallback(
    (messageId: string) => {
      const rowIndex = findMessageFlatRowIndex(messageSections, messageId);
      if (rowIndex == null) return;
      setShowProfile(false);
      setHighlightedMessageId(messageId);
      requestAnimationFrame(() => {
        try {
          flashListRef.current?.scrollToIndex({
            index: rowIndex,
            animated: true,
            viewPosition: 0.5,
          });
        } catch {
          /* ignore if list not ready */
        }
      });
      setTimeout(() => setHighlightedMessageId(null), 2500);
    },
    [messageSections]
  );

  useEffect(() => {
    if (!initialHighlightMessageId || allMessages.length === 0) return;
    const t = setTimeout(() => jumpToMessage(initialHighlightMessageId), 320);
    return () => clearTimeout(t);
  }, [initialHighlightMessageId, allMessages.length, jumpToMessage]);

  // ─── Render message ─────────────────────────────────────────────────────────

  const handleBubbleLongPress = useCallback((m: Message) => setActionMessage(m), []);
  const handleOpenPdf = useCallback((uri: string, title: string) => setPdfViewer({ uri, title }), []);
  const openSharedMediaItem = useCallback(
    (item: ChatSharedItem) => {
      setShowProfile(false);
      if (item.kind === "image" || item.kind === "video") {
        const index = chatMediaItems.findIndex((m) => m.id === item.id);
        if (index >= 0) setMediaViewer({ index });
        return;
      }
      if (item.kind === "file" && item.uri) {
        handleOpenPdf(item.uri, item.title ?? t("chats.room.mediaFile", { defaultValue: "PDF document" }));
        return;
      }
      if (item.kind === "game_plan" && item.sessionId) {
        void openGamePlan(item.sessionId, item.title);
      }
    },
    [chatMediaItems, handleOpenPdf, openGamePlan, t]
  );
  const handleBubbleReact = useCallback(
    (messageId: string, emoji: string) => {
      applyReaction(messageId, emoji);
      void reactToMessage(messageId, emoji).catch(() => {
        queryClient.invalidateQueries({ queryKey: messagesKey });
      });
    },
    [applyReaction, messagesKey, queryClient]
  );

  const renderMessage = useCallback(
    ({ item, first, last }: { item: Message; first: boolean; last: boolean }) => {
      const senderId = resolveSenderId(item.senderId);
      const isMine = senderId === currentUserId;

      // Server-posted system cards (game plan ready) render centered, not as a bubble.
      if (item.type === "system") {
        if (isGamePlanMeta(item.meta)) {
          return (
            <GamePlanMessageCard
              meta={item.meta}
              createdAt={item.createdAt}
              busy={gamePlanBusyId === item.meta.sessionId}
              onOpen={openGamePlan}
            />
          );
        }
        return (
          <View style={{ alignItems: "center", paddingHorizontal: space.md, marginVertical: space.sm }}>
            <Text style={styles.bubbleTime}>{item.content}</Text>
          </View>
        );
      }

      const senderLabel = isGroup
        ? isMine
          ? t("chats.room.you")
          : senderNameById.get(senderId) ?? t("chats.room.member")
        : null;
      const replyTarget = item.replyToMessageId ? messageById.get(item.replyToMessageId) : undefined;
      const replyText = replyTarget
        ? replyTarget.type === "text" || replyTarget.type === "system"
          ? chatE2E.decryptForDisplay(replyTarget.content)
          : getSearchableText(replyTarget)
        : null;
      const replySender = replyTarget
        ? resolveSenderId(replyTarget.senderId) === currentUserId
          ? t("chats.room.you")
          : isGroup
            ? senderNameById.get(resolveSenderId(replyTarget.senderId)) ?? null
            : partner?.fullname ?? null
        : null;

      return (
        <MessageBubble
          item={item}
          styles={styles}
          isMine={isMine}
          isGroup={isGroup}
          senderLabel={senderLabel}
          isHighlighted={item._id === highlightedMessageId}
          isFirst={first}
          isLast={last}
          replyText={replyText}
          replySender={replySender}
          onLongPress={handleBubbleLongPress}
          onRetry={retryFailedMessage}
          onOpenMedia={openMediaViewer}
          onOpenPdf={handleOpenPdf}
          onReact={handleBubbleReact}
        />
      );
    },
    [
      chatE2E,
      currentUserId,
      gamePlanBusyId,
      handleBubbleLongPress,
      handleBubbleReact,
      handleOpenPdf,
      highlightedMessageId,
      isGroup,
      messageById,
      openGamePlan,
      openMediaViewer,
      partner?.fullname,
      retryFailedMessage,
      senderNameById,
      styles,
      t,
    ]
  );

  const renderChatRow = useCallback(
    ({ item }: { item: ChatListRow }) => {
      if (item.rowType === "day") {
        return <ChatDaySeparator label={item.title} />;
      }
      return renderMessage({ item: item.message, first: item.first, last: item.last });
    },
    [renderMessage]
  );

  const partnerName = partner?.fullname ?? t("chats.room.defaultChatName");
  const partnerAvatar = getS3ImageUrl(partner?.profile_picture);
  const showPolicyBanner = !isGroup && !!(chatPolicy && !chatPolicy.hasPaidSession);

  const sharedMedia = sharedMediaItems;

  const searchHits = useMemo(() => {
    const q = debouncedProfileSearch.trim();
    if (!q) return [];
    return displayMessages
      .filter((m) => messageMatchesQuery(m, q))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [displayMessages, debouncedProfileSearch]);

  const searchSections = useMemo(
    () => groupMessagesByDay(searchHits),
    [searchHits]
  );

  const typingText = formatTypingLabel(
    typingIds.map((id) => senderNameById.get(id) ?? ""),
    typingIds.length,
    {
      generic: t("chats.room.typing"),
      one: (name) => t("chats.room.typingOne", { name, defaultValue: "{{name}} is typing…" }),
      two: (a, b) => t("chats.room.typingTwo", { a, b, defaultValue: "{{a}} and {{b}} are typing…" }),
      many: (count) => t("chats.room.typingMany", { count, defaultValue: "{{count}} people are typing…" }),
    }
  );

  // Priority: queued > typing > (group) members > online > last seen > encryption status.
  // Encryption status used to outrank presence, hiding "Online" in every E2E chat.
  const headerSubtitle = pendingSendCount > 0
    ? t("chats.room.queued", { count: pendingSendCount })
    : partnerTyping
      ? typingText
      : isGroup
        ? t("chats.room.members", { count: liveMemberCount || memberCount || 0 })
        : partnerOnline
          ? t("chats.room.online")
          : partnerLastSeen
            ? t("chats.room.lastSeen", { time: formatLastSeenRelative(partnerLastSeen, t) })
            : chatE2E.isE2EActive
              ? t("chats.room.e2eEncrypted")
              : chatE2E.ready && !chatE2E.canEncrypt
                ? t("chats.room.notEncrypted")
                : "";

  const openPartnerProfile = useCallback(() => {
    if (isGroup) {
      setShowGroupSheet(true);
      return;
    }
    setProfileTab("info");
    setProfileSearch("");
    setShowProfile(true);
  }, [isGroup]);

  return (
    <View style={[styles.root, { backgroundColor: themeColors.background }]}>
      {/* Header */}
      <View
        style={[
          styles.header,
          {
            paddingTop: insets.top + space.sm,
            backgroundColor: themeColors.surfaceElevated,
            borderBottomColor: themeColors.border,
          },
        ]}
      >
        <Pressable
          onPress={onGoBack}
          hitSlop={12}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel={t("common.back", { defaultValue: "Back" })}
        >
          <Icon name="chevron-back" size={26} color={themeColors.text} />
        </Pressable>
        <Pressable
          onPress={openPartnerProfile}
          style={styles.headerProfileTap}
          accessibilityRole="button"
          accessibilityLabel={t("chats.room.profileA11y", { name: partnerName })}
        >
          <View>
            {isGroup ? (
              groupAvatarUrl ? (
                <Image source={{ uri: groupAvatarUrl }} style={styles.headerAvatar} />
              ) : (
                <View style={[styles.headerAvatar, styles.headerAvatarFb]}>
                  <Icon name="people" size={20} color={themeColors.brandTextOn} />
                </View>
              )
            ) : partnerAvatar ? (
              <Image source={{ uri: partnerAvatar }} style={styles.headerAvatar} />
            ) : (
              <View style={[styles.headerAvatar, styles.headerAvatarFb]}>
                <Text style={styles.headerAvatarInitial}>{partnerName[0]?.toUpperCase()}</Text>
              </View>
            )}
            {!isGroup && partnerOnline && <View style={styles.onlineDot} />}
          </View>
          <View style={styles.headerInfo}>
            <Text style={styles.headerName} numberOfLines={1}>{partnerName}</Text>
            {!!headerSubtitle && (
              <Text style={[styles.headerSub, partnerTyping && styles.headerSubTyping]} numberOfLines={1}>
                {headerSubtitle}
              </Text>
            )}
          </View>
        </Pressable>
        <Pressable
          onPress={() => setScheduleComposerOpen(true)}
          hitSlop={10}
          style={styles.headerMore}
          accessibilityRole="button"
          accessibilityLabel={t("chats.room.scheduleMessageA11y")}
        >
          <Icon name="calendar-outline" size={20} color={themeColors.textMuted} />
        </Pressable>
        <Pressable
          onPress={handleProfileAction}
          hitSlop={10}
          style={styles.headerMore}
          accessibilityRole="button"
          accessibilityLabel={t("chats.room.moreOptionsA11y", { defaultValue: "More options" })}
        >
          <Icon name="ellipsis-vertical" size={20} color={themeColors.textMuted} />
        </Pressable>
      </View>

      {pinnedMessage ? (
        <ChatPinnedBanner
          conversationId={conversationId}
          title={t("chats.room.pinnedBannerTitle")}
          preview={pinnedPreview}
          onPress={() => jumpToMessage(pinnedMessage._id)}
        />
      ) : null}

      <KeyboardStickyComposerLayout
        style={styles.keyboardWrap}
        composer={
          <View style={styles.composer}>
            {!deviceOnline ? (
              <View style={styles.offlineChip} accessibilityLiveRegion="polite">
                <Icon name="cloud-offline-outline" size={14} color={themeColors.textInverse} />
                <Text style={styles.offlineChipText} numberOfLines={1}>
                  {t("chats.room.composerOffline", {
                    defaultValue: "You're offline — messages will send when you're back",
                  })}
                </Text>
              </View>
            ) : null}
            {replyTo ? (
              <View style={styles.replyBar}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.replyBarLabel}>{t("chats.room.replyingTo")}</Text>
                  <Text style={styles.replyBarText} numberOfLines={1}>
                    {chatE2E.decryptForDisplay(replyTo.content)}
                  </Text>
                </View>
                <Pressable
                  onPress={() => setReplyTo(null)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t("chats.room.cancelReplyA11y", { defaultValue: "Cancel reply" })}
                >
                  <Icon name="close-circle" size={22} color={themeColors.textMuted} />
                </Pressable>
              </View>
            ) : null}
            {showEmoji && voiceMode === "idle" && (
              <View style={styles.emojiTray}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="always"
                  contentContainerStyle={styles.emojiScroll}
                >
                  {EMOJI_LIST.map((e) => (
                    <Pressable key={e} onPress={() => insertEmoji(e)} style={styles.emojiBtn}>
                      <Text style={styles.emojiText}>{e}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            )}

            {voiceHint ? (
              <Text style={styles.voiceHint} accessibilityLiveRegion="polite">
                {t("chats.room.voice.holdHint", { defaultValue: "Hold to record, release to send" })}
              </Text>
            ) : null}
            <View style={styles.inputWrap}>
              <View style={styles.inputBar}>
                {rateLimited ? (
                  <View style={styles.limitedBar}>
                    <Icon name="lock-closed-outline" size={18} color={themeColors.textMuted} />
                    <Text style={styles.limitedText}>{t("chats.room.rateLimited")}</Text>
                  </View>
                ) : (
                  <>
                    <Pressable
                      onPress={() => {
                        haptics.tap();
                        setShowAttach(true);
                      }}
                      hitSlop={8}
                      style={styles.iconBtn}
                      accessibilityRole="button"
                      accessibilityLabel={t("chats.room.attachA11y", { defaultValue: "Attach" })}
                    >
                      <Icon name="add-circle-outline" size={26} color={themeColors.brandNavy} />
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        haptics.select();
                        if (showEmoji) {
                          setShowEmoji(false);
                        } else {
                          Keyboard.dismiss();
                          setShowEmoji(true);
                        }
                      }}
                      hitSlop={8}
                      style={styles.iconBtn}
                      accessibilityRole="button"
                      accessibilityLabel={t("chats.room.emojiA11y", { defaultValue: "Emoji" })}
                    >
                      <Icon
                        name={showEmoji ? "happy" : "happy-outline"}
                        size={24}
                        color={showEmoji ? themeColors.brandNavy : themeColors.textMuted}
                      />
                    </Pressable>
                    <TextInput
                      style={styles.textInput}
                      value={text}
                      onChangeText={handleTextChange}
                      placeholder={t("chats.room.composerPlaceholder")}
                      placeholderTextColor={themeColors.textMuted}
                      multiline
                      maxLength={2000}
                      onFocus={() => setShowEmoji(false)}
                    />
                    {text.trim() ? (
                      <Pressable
                        style={styles.sendBtn}
                        accessibilityRole="button"
                        accessibilityLabel={t("chats.room.sendA11y", { defaultValue: "Send message" })}
                        onPress={() => {
                          haptics.press();
                          void sendMessage();
                        }}
                      >
                        <Icon name="send" size={18} color={themeColors.brandTextOn} />
                      </Pressable>
                    ) : (
                      <VoiceMicButton
                        recorder={voice}
                        mode={voiceMode}
                        setMode={setVoiceMode}
                        cancelProgress={voiceCancelProgress}
                        lockProgress={voiceLockProgress}
                        accessibilityLabel={t("chats.room.voice.micA11y", {
                          defaultValue: "Record voice message. Hold to record, release to send, or double tap to start.",
                        })}
                      />
                    )}
                  </>
                )}
              </View>
              {voiceMode !== "idle" ? (
                <VoiceRecordingOverlay
                  mode={voiceMode}
                  subscribeTick={voice.subscribeTick}
                  maxDurationMs={voice.maxDurationMs}
                  finalizing={voice.state === "finalizing"}
                  cancelProgress={voiceCancelProgress}
                  onCancel={cancelVoiceRecording}
                  onSend={sendVoiceRecording}
                />
              ) : null}
            </View>
          </View>
        }
      >
        {showPolicyBanner && (
          <View style={styles.policyBanner}>
            <Icon name="information-circle-outline" size={16} color={themeColors.warning} />
            <Text style={styles.policyText}>
              {rateLimited || chatPolicy!.remainingToday <= 0
                ? t("chats.room.policyLimitReached")
                : t("chats.room.policyRemaining", { count: chatPolicy!.remainingToday })}
            </Text>
          </View>
        )}
        {messagesLoading && allMessages.length === 0 ? (
          <ChatMessageListSkeleton rows={7} />
        ) : messagesError && allMessages.length === 0 ? (
          <View style={styles.emptyChat}>
            <Text style={styles.emptyChatText}>
              {t("chats.room.loadError", { defaultValue: "Couldn't load messages." })}
            </Text>
            <Pressable
              style={styles.retryLoadBtn}
              onPress={() => void refetchMessages()}
              accessibilityRole="button"
              accessibilityLabel={t("common.retry", { defaultValue: "Retry" })}
            >
              <Text style={styles.retryLoadText}>{t("common.retry", { defaultValue: "Retry" })}</Text>
            </Pressable>
          </View>
        ) : (
          <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
            <FlashList
              ref={flashListRef}
              data={chatListRows}
              keyExtractor={(item) => item.key}
              renderItem={renderChatRow}
              // Per-type recycling pools: a voice row must never be recycled into a text/image
              // row (or another voice row's player) — VoicePlayer holds native player state.
              getItemType={(item) => (item.rowType === "day" ? "day" : `m-${item.message.type}`)}
              onScroll={onMessageListScroll}
              scrollEventThrottle={64}
              maintainVisibleContentPosition={{
                startRenderingFromBottom: true,
                autoscrollToBottomThreshold: 0.2,
              }}
              contentContainerStyle={[
                styles.messageList,
                allMessages.length === 0 && styles.messageListEmpty,
              ]}
              ListEmptyComponent={
                <View style={styles.emptyChat}>
                  <Text style={styles.emptyChatText}>
                    {t("chats.room.emptyChat")}
                  </Text>
                </View>
              }
              ListHeaderComponent={loadEarlierHeader}
              onStartReached={onStartReached}
              onStartReachedThreshold={0.3}
              style={styles.messageArea}
              keyboardDismissMode="interactive"
              keyboardShouldPersistTaps="handled"
              {...FLASHLIST_PERF_DEFAULTS}
            />
          </TouchableWithoutFeedback>
        )}
        {showJumpToLatest ? (
          <Pressable
            style={styles.jumpToLatest}
            onPress={jumpToLatest}
            accessibilityRole="button"
            accessibilityLabel={
              unseenBelow > 0
                ? t("chats.room.newMessagesJump", { defaultValue: "{{count}} new messages, jump to latest", count: unseenBelow })
                : t("chats.room.jumpToLatest", { defaultValue: "Jump to latest message" })
            }
          >
            <Icon name="chevron-down" size={22} color={themeColors.brandNavy} />
            {unseenBelow > 0 ? (
              <View style={styles.jumpBadge}>
                <Text style={styles.jumpBadgeText}>{unseenBelow > 99 ? "99+" : unseenBelow}</Text>
              </View>
            ) : null}
          </Pressable>
        ) : null}
      </KeyboardStickyComposerLayout>

      <Modal visible={!!editTarget} transparent animationType="fade" onRequestClose={() => setEditTarget(null)}>
        <View style={styles.editModalBackdrop}>
          <View style={styles.editModalCard}>
            <Text style={styles.editModalTitle}>{t("chats.room.sheets.editMessage")}</Text>
            <TextInput
              style={styles.editModalInput}
              value={editDraft}
              onChangeText={setEditDraft}
              multiline
              autoFocus
            />
            <View style={styles.editModalActions}>
              <Pressable onPress={() => setEditTarget(null)}>
                <Text style={styles.editModalCancel}>{t("common.cancel")}</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  if (!editTarget || !editDraft.trim()) return;
                  void applyEditMessage(editTarget._id, editDraft);
                  setEditTarget(null);
                }}
              >
                <Text style={styles.editModalSave}>{t("common.save")}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Attachment sheet */}
      <Modal visible={showAttach} transparent animationType="fade" onRequestClose={() => setShowAttach(false)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setShowAttach(false)}>
          <View style={{ flex: 1 }} />
        </Pressable>
        <View style={[styles.sheetCard, { paddingBottom: insets.bottom + 20 }]}>
          <View style={styles.sheetHandle} />
          <Text style={styles.sheetTitle}>{t("chats.room.sheets.share")}</Text>
          <View style={styles.sheetGrid}>
            <Pressable style={styles.sheetOption} onPress={pickImage}>
              <View style={[styles.sheetIcon, { backgroundColor: themeColors.success }]}>
                <Icon name="image-outline" size={28} color={themeColors.brandTextOn} />
              </View>
              <Text style={styles.sheetLabel}>{t("chats.room.sheets.gallery")}</Text>
            </Pressable>
            <Pressable style={styles.sheetOption} onPress={takePhoto}>
              <View style={[styles.sheetIcon, { backgroundColor: themeColors.warning }]}>
                <Icon name="camera-outline" size={28} color={themeColors.brandTextOn} />
              </View>
              <Text style={styles.sheetLabel}>{t("chats.room.sheets.camera")}</Text>
            </Pressable>
            <Pressable style={styles.sheetOption} onPress={pickVideo}>
              <View style={[styles.sheetIcon, { backgroundColor: themeColors.info }]}>
                <Icon name="videocam-outline" size={28} color={themeColors.brandTextOn} />
              </View>
              <Text style={styles.sheetLabel}>{t("chats.room.sheets.video")}</Text>
            </Pressable>
            <Pressable style={styles.sheetOption} onPress={pickDocument}>
              <View style={[styles.sheetIcon, { backgroundColor: themeColors.brandNavy }]}>
                <Icon name="document-text-outline" size={28} color={themeColors.brandTextOn} />
              </View>
              <Text style={styles.sheetLabel}>{t("chats.room.mediaFile", { defaultValue: "PDF" })}</Text>
            </Pressable>
            <Pressable style={styles.sheetOption} onPress={() => void startLockedRecording()}>
              <View style={[styles.sheetIcon, { backgroundColor: themeColors.danger }]}>
                <Icon name="mic-outline" size={28} color={themeColors.brandTextOn} />
              </View>
              <Text style={styles.sheetLabel}>{t("chats.room.sheets.voice")}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <ChatMediaViewerModal
        visible={mediaViewer != null}
        items={chatMediaItems}
        initialIndex={mediaViewer?.index ?? 0}
        onClose={() => setMediaViewer(null)}
      />

      <LockerViewerModal
        visible={pdfViewer != null}
        onClose={() => setPdfViewer(null)}
        uri={pdfViewer?.uri ?? ""}
        title={pdfViewer?.title ?? t("chats.room.mediaFile", { defaultValue: "PDF document" })}
        mode="pdf"
      />
      {gamePlanViewer}

      {/* User profile modal */}
      <Modal visible={showProfile} transparent animationType="slide" onRequestClose={() => setShowProfile(false)}>
        <View style={styles.profileBackdrop}>
          <View style={[styles.profileCard, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }]}>
            <Pressable onPress={() => setShowProfile(false)} style={styles.profileClose}>
              <Icon name="close" size={28} color={themeColors.text} />
            </Pressable>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <View style={styles.profileCenter}>
                {partnerAvatar ? (
                  <Image source={{ uri: partnerAvatar }} style={styles.profileAvatar} />
                ) : (
                  <View style={[styles.profileAvatar, styles.profileAvatarFb]}>
                    <Text style={styles.profileAvatarInitial}>{partnerName[0]?.toUpperCase()}</Text>
                  </View>
                )}
                <Text style={styles.profileName}>{partnerName}</Text>
                <View style={styles.profileStatusRow}>
                  <View style={[styles.profileDot, partnerOnline ? styles.profileDotOnline : styles.profileDotOffline]} />
                  <Text style={styles.profileStatusText}>
                    {partnerOnline
                      ? t("chats.room.profileOnline")
                      : partnerLastSeen
                        ? t("chats.room.profileLastSeen", {
                            time: formatLastSeenRelative(partnerLastSeen, t),
                          })
                        : t("chats.room.offline")}
                  </Text>
                </View>
              </View>

              <View style={styles.profileTabs}>
                {(["info", "media", "search"] as const).map((tab) => (
                  <Pressable
                    key={tab}
                    onPress={() => setProfileTab(tab)}
                    style={[styles.profileTab, profileTab === tab && styles.profileTabActive]}
                  >
                    <Text style={[styles.profileTabText, profileTab === tab && styles.profileTabTextActive]}>
                      {tab === "media" && sharedMedia.length > 0
                        ? `${t("chats.room.profileTabs.media")} (${sharedMedia.length})`
                        : t(`chats.room.profileTabs.${tab}`)}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {profileTab === "info" && (
                <>
                  <Text style={styles.profileSectionLabel}>{t("chats.room.profile.settingsSection", { defaultValue: "Settings" })}</Text>
                  <Pressable style={styles.profileSettingRow} onPress={openDisappearingPicker}>
                    <Text style={styles.profileSettingLabel}>{t("chats.room.disappearingSetting")}</Text>
                    <Text style={styles.profileSettingValue}>{disappearingLabel}</Text>
                  </Pressable>

                  <Text style={styles.profileSectionLabel}>{t("chats.room.profile.safetySection", { defaultValue: "Safety" })}</Text>
                  <View style={styles.profileActions}>
                    <Pressable
                      style={styles.profileActionBtn}
                      onPress={() => {
                        setShowProfile(false);
                        Alert.alert(
                          t("chats.room.alerts.blockUserTitle"),
                          t("chats.room.alerts.blockConfirmBody", { name: partnerName }),
                          [
                            { text: t("common.cancel"), style: "cancel" },
                            {
                              text: t("chats.room.alerts.blockAction"),
                              style: "destructive",
                              onPress: async () => {
                                try {
                                  await blockUserById(partner._id);
                                  Alert.alert(t("common.done"), t("chats.room.alerts.blockDoneBody"));
                                  onGoBack();
                                } catch (e: any) {
                                  Alert.alert(
                                    t("common.error"),
                                    e?.response?.data?.error ?? t("chats.room.alerts.blockFailedShort")
                                  );
                                }
                              },
                            },
                          ]
                        );
                      }}
                    >
                      <Icon name="ban-outline" size={18} color={themeColors.danger} />
                      <Text style={[styles.profileActionText, { color: themeColors.danger }]}>
                        {t("chats.room.profile.block")}
                      </Text>
                    </Pressable>
                    <View style={styles.profileActionDivider} />
                    <Pressable
                      style={styles.profileActionBtn}
                      onPress={() => { setShowProfile(false); handleProfileAction(); }}
                    >
                      <Icon name="flag-outline" size={18} color={themeColors.danger} />
                      <Text style={[styles.profileActionText, { color: themeColors.danger }]}>
                        {t("chats.room.profile.report")}
                      </Text>
                    </Pressable>
                  </View>
                </>
              )}

              {profileTab === "media" && (
                <View style={styles.mediaSection}>
                  {sharedMedia.length === 0 ? (
                    <Text style={styles.profileEmptyText}>{t("chats.room.profile.noMedia")}</Text>
                  ) : (
                    <>
                      <Text style={styles.mediaSectionCount}>
                        {t("chats.room.profile.mediaCount", {
                          count: sharedMedia.length,
                          defaultValue: "{{count}} shared items",
                        })}
                      </Text>
                      <View style={styles.mediaGrid}>
                        {sharedMedia.map((item) => (
                          <Pressable
                            key={item.id}
                            onPress={() => openSharedMediaItem(item)}
                            accessibilityRole="button"
                            accessibilityLabel={
                              item.kind === "game_plan"
                                ? t("chats.room.profile.gamePlanTileA11y", {
                                    title: item.title ?? "Game plan",
                                    defaultValue: "Game plan: {{title}}",
                                  })
                                : item.kind === "file"
                                  ? item.title ?? t("chats.room.mediaFile", { defaultValue: "Document" })
                                  : item.kind === "video"
                                    ? t("chats.room.mediaVideo")
                                    : t("chats.room.mediaPhoto")
                            }
                          >
                            {item.kind === "video" && item.uri ? (
                              <ChatVideoThumbnail
                                uri={item.uri}
                                style={styles.mediaGridItem}
                                onPress={() => openSharedMediaItem(item)}
                              />
                            ) : item.kind === "image" && item.uri ? (
                              <Image source={{ uri: item.uri }} style={styles.mediaGridItem} resizeMode="cover" />
                            ) : (
                              <View style={[styles.mediaGridItem, styles.mediaGridDoc]}>
                                <Icon
                                  name={item.kind === "game_plan" ? "clipboard-outline" : "document-text-outline"}
                                  size={28}
                                  color={themeColors.brandNavy}
                                />
                                <Text style={styles.mediaGridDocTitle} numberOfLines={3}>
                                  {item.title ??
                                    (item.kind === "game_plan"
                                      ? t("chats.room.profile.gamePlanDefault", { defaultValue: "Game plan" })
                                      : t("chats.room.mediaFile", { defaultValue: "Document" }))}
                                </Text>
                              </View>
                            )}
                          </Pressable>
                        ))}
                      </View>
                    </>
                  )}
                </View>
              )}

              {profileTab === "search" && (
                <View style={styles.searchSection}>
                  <View style={styles.profileSearchBar}>
                    <Icon name="search-outline" size={18} color={themeColors.textMuted} />
                    <TextInput
                      style={styles.profileSearchInput}
                      placeholder={t("chats.room.profile.searchPlaceholder")}
                      placeholderTextColor={themeColors.textMuted}
                      value={profileSearch}
                      onChangeText={setProfileSearch}
                    />
                  </View>
                  {profileSearch.trim() ? (
                    searchHits.length === 0 ? (
                      <Text style={styles.profileEmptyText}>{t("chats.room.profile.noMessagesFound")}</Text>
                    ) : (
                      searchSections.map((section) => (
                        <View key={section.title}>
                          <Text style={styles.searchDayHeader}>{section.title}</Text>
                          {section.data.map((m, hitIndex) => {
                            const text = getSearchableText(m);
                            const parts = highlightQueryParts(text, profileSearch);
                            return (
                              <Pressable
                                key={`${m._id}-${hitIndex}`}
                                style={styles.searchHit}
                                onPress={() => jumpToMessage(m._id)}
                              >
                                <Text style={styles.searchHitTime}>
                                  {formatChatDayLabel(m.createdAt)} · {formatTime(m.createdAt)}
                                </Text>
                                <Text style={styles.searchHitText}>
                                  {parts.map((p, i) => (
                                    <Text
                                      key={`${m._id}-${i}`}
                                      style={p.highlight ? styles.searchHitHighlight : undefined}
                                    >
                                      {p.text}
                                    </Text>
                                  ))}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      ))
                    )
                  ) : (
                    <Text style={styles.profileEmptyText}>{t("chats.room.profile.searchHint")}</Text>
                  )}
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {isGroup ? (
        <GroupMembersSheet
          visible={showGroupSheet}
          conversationId={conversationId}
          groupName={partnerName}
          currentUserId={currentUserId}
          onClose={() => setShowGroupSheet(false)}
          onLeftGroup={onGoBack}
        />
      ) : null}

      <MessageActionsSheet
        visible={!!actionMessage}
        onClose={() => setActionMessage(null)}
        actions={messageActions}
        currentReaction={
          actionMessage
            ? userReactionEmoji(actionMessage.reactions, currentUserId)
            : null
        }
        onReact={(emoji) => {
          if (!actionMessage) return;
          applyReaction(actionMessage._id, emoji);
          void reactToMessage(actionMessage._id, emoji).catch(() => {
            queryClient.invalidateQueries({ queryKey: messagesKey });
          });
        }}
      />
      <ForwardPickerSheet
        visible={!!forwardMessageId}
        messageId={forwardMessageId ?? ""}
        currentUserId={currentUserId}
        excludeConversationId={conversationId}
        onClose={() => setForwardMessageId(null)}
      />
      <ScheduledMessageComposer
        visible={scheduleComposerOpen}
        conversationId={conversationId}
        onClose={() => setScheduleComposerOpen(false)}
      />
    </View>
  );
}
