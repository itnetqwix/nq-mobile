import {
  AudioModule,
  createAudioPlayer,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  type AudioPlayer,
  type AudioRecorder,
} from "expo-audio";
import * as ImagePicker from "expo-image-picker";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import type { TFunction } from "i18next";
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  Keyboard,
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
import {
  CHAT_MESSAGE_ROW_ESTIMATED_HEIGHT,
  FLASHLIST_PERF_DEFAULTS,
} from "../../../lib/lists/flatListPerf";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChatMessageListSkeleton, KeyboardStickyComposerLayout } from "../../../components/ui";
import { apiClient } from "../../../api/client";
import { API_ROUTES } from "../../../config/apiRoutes";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { getS3ImageUrl } from "../../../lib/imageUtils";
import { haptics } from "../../../lib/haptics";
import { queryKeys } from "../../../lib/queryKeys";
import { useDebouncedValue, SEARCH_LOCAL_DEBOUNCE_MS } from "../../../lib/timing";
import { useAuth } from "../../auth/context/AuthContext";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useSocket } from "../../socket/SocketContext";
import { useOnlinePresence } from "../../socket/useOnlinePresence";
import { useNetworkOnline } from "../../../lib/networkStatusStore";
import { ChatMediaViewerModal } from "../components/ChatMediaViewerModal";
import { ChatVideoThumbnail } from "../components/ChatVideoThumbnail";
import {
  buildChatMediaList,
  inferChatMediaKind,
  resolveChatMediaUri,
} from "../lib/chatMediaUtils";
import { ChatDaySeparator } from "../components/ChatDaySeparator";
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
import { useChatRoomSocketSync } from "../hooks/useChatRoomSocketSync";
import { setActiveChatConversation } from "../lib/activeChatConversation";
import type { ChatMessage, SenderRef } from "../lib/chatMessageModel";
import { groupedReactions, userReactionEmoji } from "../lib/chatReactionDisplay";
import { isEncryptedChatContent } from "../crypto/chatEncryption";
import { postChatMessage, uploadAndSendChatMedia } from "../lib/chatSendHelper";
import { Icon } from "@/components/ui";
import {
  enqueueChatMessage,
  flushOfflineChatQueue,
  usePendingChatQueueCountForConversation,
  useFailedChatSends,
  type QueuedChatMessage,
} from "../lib/offlineChatQueue";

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
};

type ChatListRow =
  | { rowType: "day"; key: string; title: string }
  | { rowType: "message"; key: string; message: ChatMessage };

type Message = ChatMessage;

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

function formatTime(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function formatDuration(ms: number): string {
  const secs = Math.floor(ms / 1000);
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function formatLastSeenRelative(dateStr: string | null | undefined, t: TFunction): string {
  if (!dateStr) return "";
  try {
    const d = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return t("chats.room.lastSeenJustNow");
    if (diffMin < 60) return t("chats.room.lastSeenMinutes", { count: diffMin });
    const diffHrs = Math.floor(diffMin / 60);
    if (diffHrs < 24) return t("chats.room.lastSeenHours", { count: diffHrs });
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

function delay(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function useChatRoomStyles() {
  return useThemedStyles((themeColors) => StyleSheet.create({
  root: { flex: 1, backgroundColor: themeColors.surface },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingBottom: 12,
    backgroundColor: themeColors.surfaceElevated,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: themeColors.border,
  },
  keyboardWrap: { flex: 1 },
  backBtn: { marginRight: -2 },
  headerProfileTap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minWidth: 0,
  },
  headerAvatar: { width: 36, height: 36, borderRadius: 18 },
  headerAvatarFb: { backgroundColor: themeColors.brandNavy, alignItems: "center", justifyContent: "center" },
  headerAvatarInitial: { color: themeColors.brandTextOn, fontWeight: "700", fontSize: 14 },
  onlineDot: {
    width: 10, height: 10, borderRadius: 5, backgroundColor: themeColors.chatPresence,
    position: "absolute", bottom: 0, right: -1, borderWidth: 2, borderColor: themeColors.surfaceElevated,
  },
  headerInfo: { flex: 1 },
  headerName: { ...typography.titleSm, color: themeColors.text, fontSize: 16 },
  headerSub: { fontSize: 12, color: themeColors.textMuted, marginTop: 1 },
  headerSubTyping: { color: themeColors.chatPresence, fontStyle: "italic" },
  headerMore: { padding: 6 },
  messageArea: { flex: 1 },
  messageList: {
    paddingHorizontal: space.md,
    paddingTop: space.sm,
    paddingBottom: space.lg,
    flexGrow: 1,
  },
  messageListEmpty: {
    flexGrow: 1,
    paddingTop: space.lg,
  },
  messageRow: {
    width: "100%",
    paddingVertical: 5,
  },
  messageRowMine: { alignItems: "flex-end" },
  messageRowTheirs: { alignItems: "flex-start" },
  messageColumn: {
    maxWidth: "82%",
    gap: 3,
  },
  messageColumnMine: { alignItems: "flex-end" },
  messageColumnTheirs: { alignItems: "flex-start" },
  bubblePressable: {
    alignSelf: "stretch",
  },
  bubble: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
  },
  bubbleMine: {
    backgroundColor: themeColors.chatBubbleOutgoing,
    borderBottomRightRadius: 6,
  },
  bubbleTheirs: {
    backgroundColor: themeColors.chatBubbleIncoming,
    borderBottomLeftRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: themeColors.borderSubtle,
  },
  composer: {
    backgroundColor: themeColors.surfaceElevated,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: themeColors.border,
  },
  offlineChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginHorizontal: 12,
    marginTop: 8,
    marginBottom: 2,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: themeColors.neutral900,
    alignSelf: "center",
    maxWidth: "94%",
  },
  offlineChipText: {
    flexShrink: 1,
    color: themeColors.textInverse,
    fontSize: 11,
    fontWeight: "600",
  },
  replyBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: themeColors.border,
    backgroundColor: themeColors.surfaceMuted,
  },
  replyBarLabel: { fontSize: 11, fontWeight: "700", color: themeColors.primary },
  replyBarText: { fontSize: 13, color: themeColors.textMuted, marginTop: 2 },
  replyQuote: {
    borderLeftWidth: 3,
    borderLeftColor: themeColors.primary,
    paddingLeft: 10,
    paddingVertical: 4,
    marginBottom: 8,
    opacity: 0.9,
  },
  replyQuoteText: { fontSize: 12, color: themeColors.textMuted },
  senderName: {
    fontSize: 12,
    fontWeight: "700",
    color: themeColors.primary,
    paddingHorizontal: 2,
  },
  senderNameMine: {
    color: themeColors.textMuted,
    fontWeight: "600",
  },
  bubbleText: {
    ...typography.bodyMd,
    color: themeColors.chatBubbleIncomingText ?? themeColors.text,
    lineHeight: 22,
  },
  bubbleTextMine: { color: themeColors.chatBubbleOutgoingText },
  bubbleFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    marginTop: 6,
    gap: 4,
  },
  failedHint: {
    ...typography.caption,
    color: themeColors.dangerText,
    fontSize: 11,
    marginTop: 4,
    alignSelf: "flex-end",
  },
  forwardedLabel: {
    ...typography.caption,
    fontSize: 11,
    fontWeight: "600",
    color: themeColors.textMuted,
    marginBottom: 4,
    fontStyle: "italic",
  },
  transcriptText: {
    ...typography.caption,
    fontSize: 12,
    color: themeColors.textMuted,
    marginTop: 6,
    fontStyle: "italic",
  },
  reactionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
    marginTop: 4,
    alignSelf: "flex-start",
  },
  reactionRowMine: { alignSelf: "flex-end" },
  reactionChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    backgroundColor: themeColors.surfaceMuted,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: themeColors.border,
  },
  reactionChipMine: {
    backgroundColor: themeColors.brandSubtle,
    borderColor: themeColors.brandNavy,
  },
  reactionEmoji: { fontSize: 14 },
  reactionCount: { fontSize: 11, color: themeColors.textMuted, fontWeight: "600" },
  loadEarlierBtn: {
    alignSelf: "center",
    paddingVertical: 10,
    paddingHorizontal: 16,
    marginBottom: space.sm,
  },
  loadEarlierText: { ...typography.caption, color: themeColors.brandNavy, fontWeight: "600" },
  profileSettingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: themeColors.border,
    marginTop: 8,
  },
  profileSettingLabel: { fontSize: 15, color: themeColors.text },
  profileSettingValue: { fontSize: 14, color: themeColors.textMuted },
  bubbleTime: { ...typography.caption, color: themeColors.textMuted, fontSize: 11 },
  bubbleTimeMine: { color: themeColors.textMuted },
  mediaThumbnail: { width: 200, height: 200, borderRadius: radii.md, marginBottom: 6 },
  videoContainer: { position: "relative", width: 200, height: 120, borderRadius: radii.md, overflow: "hidden" },
  videoPlaceholder: { flex: 1, backgroundColor: "rgba(0,0,0,0.1)", alignItems: "center", justifyContent: "center" },
  playOverlay: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  emojiTray: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: themeColors.border,
    maxHeight: 220,
  },
  emojiScroll: { paddingHorizontal: 8, paddingVertical: 10, gap: 2 },
  emojiBtn: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  emojiText: { fontSize: 24 },
  inputBar: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 4,
    paddingHorizontal: 8,
    paddingTop: 8,
  },
  iconBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  textInput: {
    flex: 1, fontSize: 15, color: themeColors.text, backgroundColor: themeColors.surfaceMuted,
    borderRadius: 20, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 8,
    maxHeight: 100, textAlignVertical: "center",
  },
  sendBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: themeColors.brandNavy, alignItems: "center", justifyContent: "center" },
  recordBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  emptyChat: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: space.xl,
    paddingHorizontal: space.lg,
  },
  emptyChatText: {
    ...typography.bodyMd,
    color: themeColors.textMuted,
    textAlign: "center",
  },
  recordDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: themeColors.danger },
  recordTime: { fontSize: 16, fontWeight: "600", color: themeColors.text, fontVariant: ["tabular-nums"] },
  recordLabel: { fontSize: 13, color: themeColors.textMuted },
  recordCancel: { padding: 6 },
  recordSend: { width: 40, height: 40, borderRadius: 20, backgroundColor: themeColors.brandNavy, alignItems: "center", justifyContent: "center" },
  uploadingOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.3)", alignItems: "center", justifyContent: "center" },
  uploadingCard: {
    backgroundColor: themeColors.surfaceElevated,
    borderRadius: 16,
    padding: 32,
    alignItems: "center",
    gap: 12,
    elevation: 8,
  },
  editModalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    padding: space.lg,
  },
  editModalCard: {
    backgroundColor: themeColors.surfaceElevated,
    borderRadius: radii.md,
    padding: space.md,
    gap: space.sm,
  },
  editModalTitle: { ...typography.titleSm, color: themeColors.text },
  editModalInput: {
    minHeight: 80,
    borderWidth: 1,
    borderColor: themeColors.border,
    borderRadius: radii.sm,
    padding: space.sm,
    color: themeColors.text,
    textAlignVertical: "top",
  },
  editModalActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: space.md,
  },
  editModalCancel: { color: themeColors.textMuted, fontWeight: "600" },
  editModalSave: { color: themeColors.brandNavy, fontWeight: "700" },

  profileTabs: {
    flexDirection: "row",
    marginTop: 24,
    marginHorizontal: 20,
    borderRadius: radii.md,
    backgroundColor: themeColors.surfaceMuted,
    padding: 4,
  },
  profileTab: { flex: 1, paddingVertical: 8, alignItems: "center", borderRadius: radii.sm },
  profileTabActive: { backgroundColor: themeColors.surfaceElevated },
  profileTabText: { fontSize: 13, color: themeColors.textMuted, fontWeight: "500" },
  profileTabTextActive: { color: themeColors.brandNavy, fontWeight: "700" },
  mediaSection: { paddingHorizontal: 20, paddingTop: 16 },
  mediaGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  mediaGridItem: { width: 100, height: 100, borderRadius: radii.sm },
  searchSection: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 24 },
  profileSearchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: themeColors.surfaceMuted,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  profileSearchInput: { flex: 1, fontSize: 15, color: themeColors.text },
  profileEmptyText: { textAlign: "center", color: themeColors.textMuted, marginTop: 20, fontSize: 14 },
  bubbleHighlight: {
    borderWidth: 2,
    borderColor: themeColors.brandAccent,
  },
  searchDayHeader: {
    ...typography.label,
    color: themeColors.brandNavy,
    fontWeight: "700",
    marginTop: space.md,
    marginBottom: space.xs,
    paddingHorizontal: 2,
  },
  searchHitHighlight: {
    backgroundColor: themeColors.chatSearchHighlight,
    fontWeight: "700",
    color: themeColors.text,
  },
  mediaGridVideo: {
    flex: 1,
    backgroundColor: themeColors.brandNavy,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.sm,
  },
  searchHit: {
    marginTop: 12,
    padding: 12,
    backgroundColor: themeColors.surfaceMuted,
    borderRadius: radii.md,
  },
  searchHitTime: { fontSize: 11, color: themeColors.textMuted, marginBottom: 4 },
  searchHitText: { fontSize: 14, color: themeColors.text, lineHeight: 20 },
  sheetBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)" },
  sheetCard: { backgroundColor: themeColors.surfaceElevated, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 12, paddingHorizontal: 24 },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: themeColors.border, alignSelf: "center", marginBottom: 16 },
  sheetTitle: { ...typography.titleSm, color: themeColors.text, marginBottom: 20, fontSize: 18 },
  sheetGrid: { flexDirection: "row", justifyContent: "space-around" },
  sheetOption: { alignItems: "center", gap: 8, width: 72 },
  sheetIcon: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  sheetLabel: { fontSize: 13, color: themeColors.text, fontWeight: "500" },
  policyBanner: {
    flexDirection: "row", alignItems: "center", gap: 8,
    paddingHorizontal: 14, paddingVertical: 8,
    backgroundColor: themeColors.warningSubtle,
  },
  policyText: { flex: 1, fontSize: 12, color: themeColors.warningText, lineHeight: 16 },
  limitedBar: {
    flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 8, paddingVertical: 10,
  },
  limitedText: { fontSize: 14, color: themeColors.textMuted, fontWeight: "500" },
  previewBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.95)", justifyContent: "center", alignItems: "center" },
  previewClose: { position: "absolute", right: 16, zIndex: 10 },
  profileBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)" },
  profileCard: { flex: 1, backgroundColor: themeColors.surfaceElevated },
  profileClose: { position: "absolute", top: 52, right: 16, zIndex: 10, padding: 4 },
  profileCenter: { alignItems: "center", marginTop: 40 },
  profileAvatar: { width: 100, height: 100, borderRadius: 50 },
  profileAvatarFb: { backgroundColor: themeColors.brandNavy, alignItems: "center", justifyContent: "center" },
  profileAvatarInitial: { color: themeColors.brandTextOn, fontWeight: "700", fontSize: 40 },
  profileName: { fontSize: 22, fontWeight: "700", color: themeColors.text, marginTop: 16 },
  profileStatusRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 },
  profileDot: { width: 10, height: 10, borderRadius: 5 },
  profileDotOnline: { backgroundColor: themeColors.chatPresence },
  profileDotOffline: { backgroundColor: themeColors.textMuted },
  profileStatusText: { fontSize: 14, color: themeColors.textMuted },
  profileActions: { flexDirection: "row", justifyContent: "center", gap: 40, marginTop: 40 },
  profileActionBtn: { alignItems: "center", gap: 6 },
  profileActionText: { fontSize: 13, color: themeColors.textMuted, fontWeight: "500" },
}));
}

// ─── Voice note player ──────────────────────────────────────────────────────

function VoicePlayer({ uri, isMine }: { uri: string; isMine: boolean }) {
  const themeColors = useThemeColors();
  const { t } = useAppTranslation();
  const [player, setPlayer] = useState<AudioPlayer | null>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(0);

  useEffect(() => {
    return () => {
      if (!player) return;
      try {
        player.pause();
        player.remove();
      } catch {
        /* ignore */
      }
    };
  }, [player]);

  const toggle = useCallback(async () => {
    if (playing && player) {
      player.pause();
      setPlaying(false);
      return;
    }
    if (player) {
      player.play();
      setPlaying(true);
      return;
    }
    try {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      const p = createAudioPlayer({ uri });
      p.addListener("playbackStatusUpdate", (st) => {
        setPos((st.currentTime ?? 0) * 1000);
        setDur((st.duration ?? 0) * 1000);
        setPlaying(!!st.playing);
        if (st.didJustFinish) {
          setPlaying(false);
          void p.seekTo(0);
        }
      });
      setPlayer(p);
      p.play();
      setPlaying(true);
    } catch {
      Alert.alert(t("common.error"), t("chats.room.alerts.couldNotPlayAudio"));
    }
  }, [uri, player, playing, t]);

  const progress = dur > 0 ? pos / dur : 0;
  const fg = isMine ? themeColors.chatBubbleOutgoingText : themeColors.primary;
  const barBg = isMine ? "rgba(30, 58, 90, 0.12)" : themeColors.borderSubtle;
  const barFill = isMine ? themeColors.primary : themeColors.primary;
  const timeFg = themeColors.textMuted;

  return (
    <Pressable onPress={toggle} style={voiceStyles.row}>
      <Icon name={playing ? "pause" : "play"} size={22} color={fg} />
      <View style={[voiceStyles.bar, { backgroundColor: barBg }]}>
        <View style={[voiceStyles.fill, { flex: progress, backgroundColor: barFill }]} />
        <View style={{ flex: 1 - progress }} />
      </View>
      <Text style={[voiceStyles.time, { color: timeFg }]}>{formatDuration(playing ? pos : dur)}</Text>
    </Pressable>
  );
}

const voiceStyles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8, minWidth: 180 },
  bar: { flex: 1, height: 4, borderRadius: 2, flexDirection: "row", overflow: "hidden" },
  fill: {},
  time: { fontSize: 11, minWidth: 36, textAlign: "right" },
});

// ─── Main component ─────────────────────────────────────────────────────────

export function ChatRoomScreen({
  conversationId,
  partner,
  isGroup = false,
  memberCount,
  groupDescription: groupDescriptionProp,
  onGoBack,
  initialHighlightMessageId,
}: Props) {
  const themeColors = useThemeColors();
  const { t } = useAppTranslation();
  const styles = useChatRoomStyles();
  const insets = useSafeAreaInsets();
  const { user: authUser } = useAuth();
  const { socket, isConnected } = useSocket();
  const { isOnline: isUserOnline } = useOnlinePresence();
  const deviceOnline = useNetworkOnline();
  const queryClient = useQueryClient();
  const flashListRef = useRef<FlashListRef<ChatListRow>>(null);
  const [text, setText] = useState("");
  const [localMessages, setLocalMessages] = useState<Message[]>([]);
  const [uploading, setUploading] = useState(false);
  const [showAttach, setShowAttach] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [recording, setRecording] = useState<AudioRecorder | null>(null);
  const [recordSecs, setRecordSecs] = useState(0);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [mediaViewer, setMediaViewer] = useState<{ index: number } | null>(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(
    initialHighlightMessageId ?? null
  );
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const didInitialScrollRef = useRef(false);
  const [profileSearch, setProfileSearch] = useState("");
  const debouncedProfileSearch = useDebouncedValue(profileSearch, SEARCH_LOCAL_DEBOUNCE_MS);
  const [profileTab, setProfileTab] = useState<"info" | "media" | "search">("info");
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [partnerOnline, setPartnerOnline] = useState(false);
  const [partnerLastSeen, setPartnerLastSeen] = useState<string | null>(null);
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

  const resolveSenderId = (sender: SenderRef): string =>
    typeof sender === "object" && sender?._id ? String(sender._id) : String(sender);

  const pendingSendCount = usePendingChatQueueCountForConversation(
    conversationId,
    isGroup ? undefined : partner?._id
  );

  const retryFailedMessage = useCallback(
    async (item: Message) => {
      if (item.status !== "failed") return;
      await enqueueChatMessage({
        clientId: item._id,
        conversationId,
        receiverId: isGroup ? null : partner?._id ?? null,
        content: item.content,
        type: (item.type as QueuedChatMessage["type"]) ?? "text",
        mediaUrl: item.mediaUrl ?? null,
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
      try {
        const result = await performDeleteChatMessage({ messageId, conversationId });
        if (result.queued) {
          haptics.warning();
          setLocalMessages((prev) => prev.filter((m) => m._id !== messageId));
          Alert.alert(t("chats.room.alerts.queuedTitle"), t("chats.room.alerts.deleteQueuedBody"));
        } else {
          setLocalMessages((prev) => prev.filter((m) => m._id !== messageId));
        }
        queryClient.invalidateQueries({ queryKey: ["chatMessages", conversationId] });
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
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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
        const res = await apiClient.get(API_ROUTES.chat.policy(partner._id));
        const data = (res as any)?.data?.data ?? (res as any)?.data;
        if (data) setChatPolicy(data);
      } catch { /* non-critical */ }
    })();
  }, [partner?._id, isGroup]);

  useEffect(() => {
    didInitialScrollRef.current = false;
  }, [conversationId]);

  useFocusEffect(
    useCallback(() => {
      setActiveChatConversation(conversationId);
      return () => setActiveChatConversation(null);
    }, [conversationId])
  );

  useEffect(() => {
    if (!isGroup && partner?._id) setPartnerOnline(isUserOnline(partner._id));
  }, [partner?._id, isUserOnline, isGroup]);

  // Fetch partner's online status / lastSeen (1:1 only)
  useEffect(() => {
    if (isGroup || !socket || !partner?._id) return;

    const handleUserStatus = (data: any) => {
      if (String(data?.userId) === partner._id) {
        setPartnerOnline(data?.status === "online");
        if (data?.status === "offline") setPartnerLastSeen(new Date().toISOString());
      }
    };
    socket.on("userStatus", handleUserStatus);

    const handleOnlineUser = (data: any) => {
      if (data?.user && data.user[partner._id]) {
        setPartnerOnline(true);
      }
    };
    socket.on("onlineUser", handleOnlineUser);

    return () => {
      socket.off("userStatus", handleUserStatus);
      socket.off("onlineUser", handleOnlineUser);
    };
  }, [socket, partner?._id, isGroup]);

  // Typing indicators
  useEffect(() => {
    if (!socket || !conversationId) return;
    // The sender auto-stops after 3s of inactivity (see `emitTyping` below),
    // but that STOP_TYPING event can be lost (dropped frame, socket hiccup,
    // sender backgrounded mid-type). Without a receiver-side expiry, "typing"
    // sticks forever until *any* other typing event arrives — mirror the
    // sender's own timeout here so a missed stop can't wedge the indicator.
    let expiryTimer: ReturnType<typeof setTimeout> | null = null;
    const clearExpiry = () => {
      if (expiryTimer) clearTimeout(expiryTimer);
      expiryTimer = null;
    };
    const handleTyping = (data: any) => {
      if (data?.conversationId === conversationId && data?.userId !== currentUserId) {
        setPartnerTyping(true);
        clearExpiry();
        expiryTimer = setTimeout(() => setPartnerTyping(false), 5000);
      }
    };
    const handleStopTyping = (data: any) => {
      if (data?.conversationId === conversationId && data?.userId !== currentUserId) {
        clearExpiry();
        setPartnerTyping(false);
      }
    };
    socket.on("CHAT_TYPING", handleTyping);
    socket.on("CHAT_STOP_TYPING", handleStopTyping);
    return () => {
      clearExpiry();
      socket.off("CHAT_TYPING", handleTyping);
      socket.off("CHAT_STOP_TYPING", handleStopTyping);
    };
  }, [socket, conversationId, currentUserId]);

  const emitTyping = useCallback(() => {
    if (!socket || !conversationId) return;
    socket.emit("CHAT_TYPING", { conversationId, userId: currentUserId });
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      socket.emit("CHAT_STOP_TYPING", { conversationId, userId: currentUserId });
    }, 3000);
  }, [socket, conversationId, currentUserId]);

  const handleTextChange = useCallback((t: string) => {
    setText(t);
    emitTyping();
  }, [emitTyping]);

  const {
    serverMessages,
    messagesLoading,
    hasMoreOlder,
    loadingOlder,
    loadEarlierMessages,
    patchServerMessages,
    messagesKey,
  } = useChatMessageHistory(conversationId);

  const { data: pinnedPayload } = useQuery({
    queryKey: queryKeys.chats.pinned(conversationId),
    queryFn: () => fetchPinnedMessage(conversationId),
    enabled: !!conversationId,
    staleTime: 30_000,
  });

  useChatRoomSocketSync({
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
        mediaUrl: f.mediaUrl ?? null,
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

  const displayMessages = useMemo(
    () =>
      allMessages.map((m) => ({
        ...m,
        content: isGroup ? m.content : chatE2E.decryptForDisplay(m.content),
        _encrypted: !isGroup && isEncryptedChatContent(m.content),
      })),
    [allMessages, chatE2E.decryptForDisplay, isGroup]
  );

  const messageSections = useMemo(
    () => groupMessagesByDayAsc(displayMessages),
    [displayMessages]
  );

  const chatListRows = useMemo((): ChatListRow[] => {
    const rows: ChatListRow[] = [];
    for (const section of messageSections) {
      rows.push({ rowType: "day", key: `day-${section.title}`, title: section.title });
      for (const message of section.data) {
        rows.push({ rowType: "message", key: message._id, message });
      }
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

  useEffect(() => {
    if (allMessages.length === 0) return;
    const animated = didInitialScrollRef.current;
    if (!didInitialScrollRef.current) didInitialScrollRef.current = true;
    const t = setTimeout(() => scrollToLatestMessage(animated), 60);
    return () => clearTimeout(t);
  }, [allMessages.length, scrollToLatestMessage]);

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

  // ─── Send text ──────────────────────────────────────────────────────────────

  const sendMessage = useCallback(async () => {
    const plain = text.trim();
    if (!plain || isSendingMessage) return;
    if (!isGroup && !partner?._id) return;
    const content = chatE2E.canEncrypt ? chatE2E.encryptForSend(plain) : plain;
    setText("");
    setShowEmoji(false);
    const replyId = replyTo?._id ?? null;
    setReplyTo(null);
    setIsSendingMessage(true);
    if (socket) socket.emit("CHAT_STOP_TYPING", { conversationId, userId: currentUserId });
    const tempId = `temp_${Date.now()}`;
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
        setLocalMessages((prev) => prev.filter((m) => m._id !== tempId));
        if (result.status === 429) {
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
      setLocalMessages((prev) => prev.filter((m) => m._id !== tempId));
    } finally {
      setIsSendingMessage(false);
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
    isSendingMessage,
    chatE2E,
    replyTo,
    t,
  ]);

  // ─── Send media ─────────────────────────────────────────────────────────────

  const sendMediaMessage = useCallback(
    async (fileUri: string, fileName: string, mimeType: string, type: "image" | "video" | "voice") => {
      if (!isGroup && !partner?._id) return;
      setUploading(true);
      const tempId = `temp_${Date.now()}`;
      const label =
        type === "image"
          ? t("chats.room.mediaPhoto")
          : type === "video"
            ? t("chats.room.mediaVideo")
            : t("chats.room.mediaVoice");
      setLocalMessages((prev) => [...prev, {
        _id: tempId,
        senderId: currentUserId,
        receiverId: isGroup ? "" : partner._id,
        content: label,
        type,
        mediaUrl: fileUri,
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
        });
        if (!result.ok) {
          setLocalMessages((prev) => prev.filter((m) => m._id !== tempId));
          if (result.status === 429) {
            setRateLimited(true);
            Alert.alert(
              t("chats.room.alerts.limitReachedTitle"),
              result.error ?? t("chats.room.alerts.limitReachedBody")
            );
          } else {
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
        setLocalMessages((prev) => prev.filter((m) => m._id !== tempId));
        Alert.alert(
          t("chats.room.alerts.uploadFailedTitle"),
          e?.message ?? t("chats.room.alerts.uploadFailedBody")
        );
      } finally {
        setUploading(false);
      }
    },
    [partner, isGroup, currentUserId, conversationId, queryClient, chatPolicy, t]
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

  useEffect(() => {
    if (!recording) return;
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.3, duration: 600, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [recording, pulseAnim]);

  const startRecording = useCallback(async () => {
    setShowAttach(false);
    await delay(400);
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          t("chats.room.alerts.permissionTitle"),
          t("chats.room.alerts.permissionMicrophone")
        );
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      const rec = new AudioModule.AudioRecorder(RecordingPresets.HIGH_QUALITY);
      await rec.prepareToRecordAsync();
      rec.record();
      setRecording(rec);
      setRecordSecs(0);
      recordTimerRef.current = setInterval(() => setRecordSecs((s) => s + 1), 1000);
    } catch (e: any) {
      Alert.alert(t("common.error"), e?.message ?? t("chats.room.alerts.couldNotStartRecording"));
    }
  }, [t]);

  const cancelRecording = useCallback(async () => {
    if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    try { await recording?.stop(); } catch { /* already stopped */ }
    setRecording(null);
    setRecordSecs(0);
  }, [recording]);

  const finishRecording = useCallback(async () => {
    if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    if (!recording) return;
    try {
      await recording.stop();
      await setAudioModeAsync({ allowsRecording: false });
      const uri = recording.uri;
      setRecording(null);
      setRecordSecs(0);
      if (!uri) return;
      await sendMediaMessage(uri, `voice_${Date.now()}.m4a`, "audio/mp4", "voice");
    } catch (e: any) {
      setRecording(null);
      setRecordSecs(0);
      Alert.alert(t("common.error"), e?.message ?? t("chats.room.alerts.couldNotSendVoice"));
    }
  }, [recording, sendMediaMessage, t]);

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
                  await apiClient.post(API_ROUTES.user.reportUser, {
                    userId: partner?._id,
                    reason: t(`chats.room.reportReasons.${reasonKey}`),
                  });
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
                      await apiClient.post(API_ROUTES.user.blockUser, { userId: partner._id });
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
                  await apiClient.post(API_ROUTES.user.reportUser, {
                    userId: partner._id,
                    reason: t(`chats.room.reportReasons.${reasonKey}`),
                  });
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
                        await apiClient.post(API_ROUTES.user.blockUser, { userId: partner._id });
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
                      await apiClient.post(API_ROUTES.user.reportUser, {
                        userId: partner._id,
                        reason: t(`chats.room.reportReasons.${reasonKey}`),
                      });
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

  const renderMessage = useCallback(
    ({ item }: { item: Message }) => {
      const senderId = resolveSenderId(item.senderId);
      const isMine = senderId === currentUserId;
      const senderLabel = isGroup
        ? isMine
          ? t("chats.room.you")
          : senderNameById.get(senderId) ?? t("chats.room.member")
        : null;
      const mediaUri = resolveChatMediaUri(item.mediaUrl);
      const mediaKind = inferChatMediaKind(item.type, item.mediaUrl);
      const isHighlighted = item._id === highlightedMessageId;
      const showTextFallback =
        !mediaUri ||
        (mediaKind === null && item.type !== "voice");

      const replyPreview = item.replyToMessageId
        ? displayMessages.find((m) => m._id === item.replyToMessageId)
        : null;
      const reactionGroups = groupedReactions(item.reactions);

      const onLongPressMsg = () => {
        setActionMessage(item);
      };

      return (
        <View style={[styles.messageRow, isMine ? styles.messageRowMine : styles.messageRowTheirs]}>
          <View
            style={[
              styles.messageColumn,
              isMine ? styles.messageColumnMine : styles.messageColumnTheirs,
            ]}
          >
          {senderLabel ? (
            <Text style={[styles.senderName, isMine && styles.senderNameMine]}>{senderLabel}</Text>
          ) : null}
          <Pressable
            style={styles.bubblePressable}
            onLongPress={onLongPressMsg}
            onPress={
              isMine && item.status === "failed"
                ? () => void retryFailedMessage(item)
                : undefined
            }
          >
          <View
            style={[
              styles.bubble,
              isMine ? styles.bubbleMine : styles.bubbleTheirs,
              isHighlighted && styles.bubbleHighlight,
            ]}
          >
          {item.forwardedFromMessageId ? (
            <Text style={[styles.forwardedLabel, isMine && styles.bubbleTimeMine]}>
              {t("chats.room.forwarded")}
            </Text>
          ) : null}
          {replyPreview ? (
            <View style={styles.replyQuote}>
              <Text style={styles.replyQuoteText} numberOfLines={2}>
                {chatE2E.decryptForDisplay(replyPreview.content)}
              </Text>
            </View>
          ) : null}
          {mediaKind === "image" && mediaUri ? (
            <Pressable onPress={() => openMediaViewer(item._id)}>
              <Image source={{ uri: mediaUri }} style={styles.mediaThumbnail} resizeMode="cover" />
            </Pressable>
          ) : mediaKind === "video" && mediaUri ? (
            <ChatVideoThumbnail
              uri={mediaUri}
              style={styles.videoContainer}
              isMine={isMine}
              onPress={() => openMediaViewer(item._id)}
            />
          ) : item.type === "voice" && mediaUri ? (
            <>
              <VoicePlayer uri={mediaUri} isMine={isMine} />
              {item.transcript ? (
                <Text style={[styles.transcriptText, isMine && styles.bubbleTimeMine]}>
                  {item.transcript}
                </Text>
              ) : item.transcriptStatus === "pending" ? (
                <Text style={[styles.transcriptText, isMine && styles.bubbleTimeMine]}>
                  {t("chats.room.transcribing")}
                </Text>
              ) : null}
            </>
          ) : showTextFallback ? (
            <Text style={[styles.bubbleText, isMine && styles.bubbleTextMine]}>
              {mediaKind === "video" && !mediaUri ? t("chats.room.messageFallbackVideo") : item.content}
            </Text>
          ) : null}
          <View style={styles.bubbleFooter}>
            <Text style={[styles.bubbleTime, isMine && styles.bubbleTimeMine]}>
              {item.editedAt ? t("chats.room.editedPrefix") : ""}
              {formatTime(item.createdAt)}
            </Text>
            {isMine && !isGroup && (
              <ChatMessageStatus
                status={item.status}
                pending={item.pending || item.status === "sending"}
                failed={item.status === "failed"}
                isMine={isMine}
              />
            )}
          </View>
          {isMine && item.status === "failed" ? (
            <Text style={styles.failedHint}>{t("chats.room.tapToRetry")}</Text>
          ) : null}
          </View>
          </Pressable>
          {reactionGroups.length > 0 ? (
            <View style={[styles.reactionRow, isMine && styles.reactionRowMine]}>
              {reactionGroups.map(({ emoji, count }) => (
                <Pressable
                  key={emoji}
                  style={[styles.reactionChip, isMine && styles.reactionChipMine]}
                  onPress={() => {
                    applyReaction(item._id, emoji);
                    void reactToMessage(item._id, emoji).catch(() => {
                      queryClient.invalidateQueries({ queryKey: messagesKey });
                    });
                  }}
                >
                  <Text style={styles.reactionEmoji}>{emoji}</Text>
                  {count > 1 ? <Text style={styles.reactionCount}>{count}</Text> : null}
                </Pressable>
              ))}
            </View>
          ) : null}
          </View>
        </View>
      );
    },
    [
      applyReaction,
      conversationId,
      currentUserId,
      displayMessages,
      highlightedMessageId,
      isGroup,
      messagesKey,
      openMediaViewer,
      pinnedMessage?._id,
      queryClient,
      retryFailedMessage,
      chatE2E,
      senderNameById,
      resolveSenderId,
      t,
    ]
  );

  const renderChatRow = useCallback(
    ({ item }: { item: ChatListRow }) => {
      if (item.rowType === "day") {
        return <ChatDaySeparator label={item.title} />;
      }
      return renderMessage({ item: item.message });
    },
    [renderMessage]
  );

  const partnerName = partner?.fullname ?? t("chats.room.defaultChatName");
  const partnerAvatar = getS3ImageUrl(partner?.profile_picture);
  const showPolicyBanner = !isGroup && !!(chatPolicy && !chatPolicy.hasPaidSession);

  const sharedMedia = chatMediaItems;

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

  const headerSubtitle = pendingSendCount > 0
    ? t("chats.room.queued", { count: pendingSendCount })
    : isGroup
    ? t("chats.room.members", { count: liveMemberCount || memberCount || 0 })
    : partnerTyping
      ? t("chats.room.typing")
      : chatE2E.isE2EActive
        ? t("chats.room.e2eEncrypted")
        : !isGroup && chatE2E.ready && !chatE2E.canEncrypt
          ? t("chats.room.notEncrypted")
          : partnerOnline
            ? t("chats.room.online")
            : partnerLastSeen
              ? t("chats.room.lastSeen", { time: formatLastSeenRelative(partnerLastSeen, t) })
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
        <Pressable onPress={onGoBack} hitSlop={12} style={styles.backBtn}>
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
        <Pressable onPress={handleProfileAction} hitSlop={10} style={styles.headerMore}>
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
                <Pressable onPress={() => setReplyTo(null)} hitSlop={8}>
                  <Icon name="close-circle" size={22} color={themeColors.textMuted} />
                </Pressable>
              </View>
            ) : null}
            {showEmoji && !recording && (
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

            {recording ? (
              <View style={styles.recordBar}>
                <Animated.View style={[styles.recordDot, { transform: [{ scale: pulseAnim }] }]} />
                <Text style={styles.recordTime}>{formatDuration(recordSecs * 1000)}</Text>
                <Text style={styles.recordLabel}>{t("chats.room.recording")}</Text>
                <View style={{ flex: 1 }} />
                <Pressable onPress={cancelRecording} hitSlop={10} style={styles.recordCancel}>
                  <Icon name="trash-outline" size={22} color={themeColors.danger} />
                </Pressable>
                <Pressable
                  onPress={() => {
                    haptics.press();
                    void finishRecording();
                  }}
                  hitSlop={10}
                  style={styles.recordSend}
                >
                  <Icon name="send" size={20} color={themeColors.brandTextOn} />
                </Pressable>
              </View>
            ) : (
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
                        onPress={() => {
                          haptics.press();
                          void sendMessage();
                        }}
                        disabled={isSendingMessage}
                      >
                        {isSendingMessage ? (
                          <ActivityIndicator size={16} color={themeColors.brandTextOn} />
                        ) : (
                          <Icon name="send" size={18} color={themeColors.brandTextOn} />
                        )}
                      </Pressable>
                    ) : (
                      <Pressable
                        style={styles.iconBtn}
                        onPress={() => {
                          haptics.tap();
                          void startRecording();
                        }}
                      >
                        <Icon name="mic-outline" size={26} color={themeColors.brandNavy} />
                      </Pressable>
                    )}
                  </>
                )}
              </View>
            )}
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
        ) : (
          <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
            <FlashList
              ref={flashListRef}
              data={chatListRows}
              keyExtractor={(item) => item.key}
              renderItem={renderChatRow}
              getItemType={(item) => item.rowType}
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

      {/* Upload overlay */}
      {uploading && (
        <View style={styles.uploadingOverlay}>
          <View style={styles.uploadingCard}>
            <ActivityIndicator color={themeColors.brandNavy} size="large" />
          </View>
        </View>
      )}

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
            <Pressable style={styles.sheetOption} onPress={startRecording}>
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
                      {t(`chats.room.profileTabs.${tab}`)}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {profileTab === "info" && (
                <>
                  <Pressable style={styles.profileSettingRow} onPress={openDisappearingPicker}>
                    <Text style={styles.profileSettingLabel}>{t("chats.room.disappearingSetting")}</Text>
                    <Text style={styles.profileSettingValue}>{disappearingLabel}</Text>
                  </Pressable>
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
                                await apiClient.post(API_ROUTES.user.blockUser, { userId: partner._id });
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
                    <Icon name="ban-outline" size={22} color={themeColors.error} />
                    <Text style={[styles.profileActionText, { color: themeColors.error }]}>
                      {t("chats.room.profile.block")}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={styles.profileActionBtn}
                    onPress={() => { setShowProfile(false); handleProfileAction(); }}
                  >
                    <Icon name="flag-outline" size={22} color={themeColors.textMuted} />
                    <Text style={styles.profileActionText}>{t("chats.room.profile.report")}</Text>
                  </Pressable>
                </View>
                </>
              )}

              {profileTab === "media" && (
                <View style={styles.mediaSection}>
                  {sharedMedia.length === 0 ? (
                    <Text style={styles.profileEmptyText}>{t("chats.room.profile.noMedia")}</Text>
                  ) : (
                    <View style={styles.mediaGrid}>
                      {sharedMedia.map((item) => (
                        <Pressable
                          key={item.id}
                          onPress={() => {
                            const index = chatMediaItems.findIndex((m) => m.id === item.id);
                            setShowProfile(false);
                            if (index >= 0) setMediaViewer({ index });
                          }}
                        >
                          {item.type === "video" ? (
                            <ChatVideoThumbnail
                              uri={item.uri}
                              style={styles.mediaGridItem}
                              onPress={() => {
                                const index = chatMediaItems.findIndex((m) => m.id === item.id);
                                setShowProfile(false);
                                if (index >= 0) setMediaViewer({ index });
                              }}
                            />
                          ) : (
                            <Image source={{ uri: item.uri }} style={styles.mediaGridItem} resizeMode="cover" />
                          )}
                        </Pressable>
                      ))}
                    </View>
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


