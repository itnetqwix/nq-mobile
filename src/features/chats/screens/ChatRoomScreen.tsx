import { Ionicons } from "@expo/vector-icons";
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
import {
  readCachedChatMessages,
  writeCachedChatMessages,
} from "../lib/chatHistoryCache";
import { isNetworkOnline } from "../../../lib/networkStatusStore";
import { useDebouncedValue, SEARCH_LOCAL_DEBOUNCE_MS } from "../../../lib/timing";
import { useAuth } from "../../auth/context/AuthContext";
import { useSocket } from "../../socket/SocketContext";
import { useOnlinePresence } from "../../socket/useOnlinePresence";
import { ChatMediaViewerModal } from "../components/ChatMediaViewerModal";
import { ChatVideoThumbnail } from "../components/ChatVideoThumbnail";
import {
  buildChatMediaList,
  inferChatMediaKind,
  resolveChatMediaUri,
} from "../lib/chatMediaUtils";
import { ChatDaySeparator } from "../components/ChatDaySeparator";
import { deleteChatMessage, editChatMessage, fetchGroupMembers, reactToMessage } from "../api/chatActionsApi";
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
import { isEncryptedChatContent } from "../crypto/chatEncryption";
import { postChatMessage, uploadAndSendChatMedia } from "../lib/chatSendHelper";
import {
  flushOfflineChatQueue,
  subscribeOfflineChatQueueEvents,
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
};

type SenderRef = string | { _id?: string; fullname?: string; profile_picture?: string };

type Message = {
  _id: string;
  senderId: SenderRef;
  receiverId: string;
  content: string;
  type: string;
  mediaUrl?: string | null;
  status?: "sent" | "delivered" | "read" | "sending";
  pending?: boolean;
  createdAt: string;
  replyToMessageId?: string | null;
  editedAt?: string | null;
};

type ChatListRow =
  | { rowType: "day"; key: string; title: string }
  | { rowType: "message"; key: string; message: Message };

const EMOJI_LIST = [
  "😀","😂","🥰","😍","😎","🤩","😢","😡","👍","👎",
  "❤️","🔥","🎉","💪","🙏","👏","🤝","💯","✅","⭐",
  "😊","🤗","😇","🤔","😏","🥳","😱","💀","👀","🙌",
];

const REPORT_REASONS = [
  "Harassment or bullying",
  "Spam or scam",
  "Inappropriate content",
  "Fake account",
  "Other",
];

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

function formatLastSeen(dateStr?: string | null): string {
  if (!dateStr) return "";
  try {
    const d = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return "just now";
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHrs = Math.floor(diffMin / 60);
    if (diffHrs < 24) return `${diffHrs}h ago`;
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

function delay(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

// ─── Status checkmarks ──────────────────────────────────────────────────────

function MessageStatus({
  status,
  pending,
}: {
  status?: string;
  pending?: boolean;
}) {
  const c = useThemeColors();
  if (pending || status === "sending") {
    return (
      <View style={statusStyles.row}>
        <ActivityIndicator size={10} color={c.chatStatusMuted} />
      </View>
    );
  }
  if (!status || status === "sent") {
    return (
      <View style={statusStyles.row}>
        <Ionicons name="checkmark" size={15} color={c.chatStatusMuted} />
      </View>
    );
  }
  if (status === "delivered") {
    return (
      <View style={statusStyles.row}>
        <Ionicons name="checkmark-done" size={15} color={c.textMuted} />
      </View>
    );
  }
  if (status === "read") {
    return (
      <View style={statusStyles.row}>
        <Ionicons name="checkmark-done" size={15} color={c.chatStatusRead} />
      </View>
    );
  }
  return null;
}

const statusStyles = StyleSheet.create({
  row: { marginLeft: 4 },
});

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
      Alert.alert("Error", "Could not play audio.");
    }
  }, [uri, player, playing]);

  const progress = dur > 0 ? pos / dur : 0;
  const fg = isMine ? themeColors.chatBubbleOutgoingText : themeColors.primary;
  const barBg = isMine ? "rgba(30, 58, 90, 0.12)" : themeColors.borderSubtle;
  const barFill = isMine ? themeColors.primary : themeColors.primary;
  const timeFg = themeColors.textMuted;

  return (
    <Pressable onPress={toggle} style={voiceStyles.row}>
      <Ionicons name={playing ? "pause" : "play"} size={22} color={fg} />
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
}: Props) {
  const themeColors = useThemeColors();
  const styles = useChatRoomStyles();
  const insets = useSafeAreaInsets();
  const { user: authUser } = useAuth();
  const { socket } = useSocket();
  const { isOnline: isUserOnline } = useOnlinePresence();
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
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const didInitialScrollRef = useRef(false);
  const [profileSearch, setProfileSearch] = useState("");
  const debouncedProfileSearch = useDebouncedValue(profileSearch, SEARCH_LOCAL_DEBOUNCE_MS);
  const [profileTab, setProfileTab] = useState<"info" | "media" | "search">("info");
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [partnerOnline, setPartnerOnline] = useState(false);
  const [partnerLastSeen, setPartnerLastSeen] = useState<string | null>(null);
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
    const handleTyping = (data: any) => {
      if (data?.conversationId === conversationId && data?.userId !== currentUserId) {
        setPartnerTyping(true);
      }
    };
    const handleStopTyping = (data: any) => {
      if (data?.conversationId === conversationId && data?.userId !== currentUserId) {
        setPartnerTyping(false);
      }
    };
    socket.on("CHAT_TYPING", handleTyping);
    socket.on("CHAT_STOP_TYPING", handleStopTyping);
    return () => {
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

  const { data: serverMessages = [], isLoading: messagesLoading } = useQuery<Message[]>({
    queryKey: queryKeys.chats.messages(conversationId),
    queryFn: async () => {
      try {
        const res = await apiClient.get(API_ROUTES.chat.messages(conversationId), {
          params: { page: 1, limit: 200 },
        });
        const body = (res as any)?.data ?? res;
        const rows = body?.data ?? body?.result ?? [];
        await writeCachedChatMessages(conversationId, rows);
        return rows;
      } catch (err) {
        if (!isNetworkOnline()) {
          const cached = await readCachedChatMessages(conversationId);
          if (cached) return cached as Message[];
        }
        throw err;
      }
    },
    enabled: !!conversationId,
    staleTime: 10_000,
    refetchInterval: isNetworkOnline() ? 15_000 : false,
  });

  const allMessages = useMemo(() => {
    const seen = new Set<string>();
    const merged: Message[] = [];
    for (const m of serverMessages) {
      if (!seen.has(m._id)) { seen.add(m._id); merged.push(m); }
    }
    for (const m of localMessages) {
      if (!seen.has(m._id)) { seen.add(m._id); merged.push(m); }
    }
    return sortMessagesAsc(merged);
  }, [serverMessages, localMessages]);

  const senderNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of groupMembersData?.members ?? []) {
      map.set(String(m._id), m.fullname ?? "Member");
    }
    for (const m of allMessages) {
      const s = m.senderId;
      if (s && typeof s === "object" && s.fullname) {
        map.set(String(s._id), s.fullname);
      }
    }
    return map;
  }, [groupMembersData, allMessages]);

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

  // Mark messages as read when opening and receiving
  useEffect(() => {
    if (!socket || !conversationId || !currentUserId) return;
    socket.emit("CHAT_READ", { conversationId, readerId: currentUserId });
  }, [socket, conversationId, currentUserId, allMessages.length]);

  // Listen for delivered/read receipts to update message status
  useEffect(() => {
    if (!socket || !conversationId) return;

    const patchMessageStatus = (
      updater: (m: Message) => Message
    ) => {
      setLocalMessages((prev) => prev.map(updater));
      queryClient.setQueryData<Message[]>(["chatMessages", conversationId], (old) =>
        old?.map(updater) ?? old
      );
    };

    const handleDelivered = (data: any) => {
      if (data?.conversationId !== conversationId) return;
      const ids = data.messageIds ? data.messageIds : data.messageId ? [data.messageId] : [];
      if (!ids.length) return;
      patchMessageStatus((m) =>
        ids.includes(m._id) && m.status === "sent" ? { ...m, status: "delivered" } : m
      );
    };
    const handleRead = (data: any) => {
      if (data?.conversationId !== conversationId) return;
      patchMessageStatus((m) =>
        m.senderId === currentUserId && m.status !== "read" ? { ...m, status: "read" } : m
      );
    };

    socket.on("CHAT_DELIVERED", handleDelivered);
    socket.on("CHAT_READ", handleRead);
    return () => {
      socket.off("CHAT_DELIVERED", handleDelivered);
      socket.off("CHAT_READ", handleRead);
    };
  }, [socket, conversationId, currentUserId, queryClient]);

  useEffect(() => {
    if (!socket || !conversationId) return;
    const handleReceive = (msg: any) => {
      if (msg?.conversationId === conversationId) {
        setLocalMessages((prev) => {
          if (prev.some((m) => m._id === msg._id)) return prev;
          if (
            msg?.clientMessageId &&
            prev.some((m) => m._id === msg.clientMessageId)
          ) {
            return prev.map((m) =>
              m._id === msg.clientMessageId
                ? { ...msg, status: msg.status ?? "sent", pending: false }
                : m
            );
          }
          return [...prev, msg];
        });
        queryClient.invalidateQueries({ queryKey: ["chatMessages", conversationId] });
        if (msg?.senderId && String(msg.senderId) !== currentUserId && msg?._id) {
          socket.emit("CHAT_DELIVERED", {
            messageIds: [String(msg._id)],
            conversationId,
          });
        }
        socket.emit("CHAT_READ", { conversationId, readerId: currentUserId });
      }
    };
    socket.on("CHAT_MESSAGE", handleReceive);
    socket.emit("JOIN_CHAT", { conversationId });
    return () => {
      socket.off("CHAT_MESSAGE", handleReceive);
      socket.emit("LEAVE_CHAT", { conversationId });
    };
  }, [socket, conversationId, queryClient, currentUserId]);

  useEffect(() => {
    void flushOfflineChatQueue();
    const unsub = subscribeOfflineChatQueueEvents((event) => {
      if (event.type !== "sent") return;
      const msg = event.message as Message;
      if (msg.conversationId && msg.conversationId !== conversationId) return;
      setLocalMessages((prev) => {
        const hasServer = prev.some((m) => m._id === msg._id);
        if (hasServer) return prev;
        const replaced = prev.map((m) =>
          m._id === event.clientId
            ? { ...msg, status: "sent" as const, pending: false }
            : m
        );
        if (replaced.some((m) => m._id === msg._id)) return replaced;
        return [...replaced.filter((m) => m._id !== event.clientId), { ...msg, status: "sent", pending: false }];
      });
      queryClient.invalidateQueries({ queryKey: ["chatMessages", conversationId] });
      queryClient.invalidateQueries({ queryKey: queryKeys.chats.conversations });
    });
    return unsub;
  }, [conversationId, queryClient]);

  useEffect(() => {
    setLocalMessages((prev) => {
      const serverIds = new Set(serverMessages.map((m: Message) => m._id));
      const remaining = prev.filter((m) => !serverIds.has(m._id));
      return remaining.length === prev.length ? prev : remaining;
    });
  }, [serverMessages]);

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
          Alert.alert("Limit Reached", result.error ?? "Message limit reached.");
        } else {
          haptics.error();
          Alert.alert("Send failed", result.error ?? "Could not send message.");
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
          "Queued",
          "You're offline. This message will send when you're back online."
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
  ]);

  // ─── Send media ─────────────────────────────────────────────────────────────

  const sendMediaMessage = useCallback(
    async (fileUri: string, fileName: string, mimeType: string, type: "image" | "video" | "voice") => {
      if (!isGroup && !partner?._id) return;
      setUploading(true);
      const tempId = `temp_${Date.now()}`;
      const label = type === "image" ? "📷 Photo" : type === "video" ? "🎬 Video" : "🎤 Voice note";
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
            Alert.alert("Limit Reached", result.error ?? "Message limit reached.");
          } else {
            Alert.alert("Upload failed", result.error ?? "Could not send media.");
          }
          return;
        }
        if (result.queued) {
          Alert.alert(
            "Queued",
            "You're offline. This message will send when you're back online."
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
        Alert.alert("Upload failed", e?.message ?? "Could not send media.");
      } finally {
        setUploading(false);
      }
    },
    [partner, isGroup, currentUserId, conversationId, queryClient, chatPolicy]
  );

  // ─── Pick/capture media ─────────────────────────────────────────────────────

  const pickImage = useCallback(async () => {
    setShowAttach(false);
    await delay(600);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) { Alert.alert("Permission", "Photo library access is required."); return; }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const ext = (asset.uri.split(".").pop() ?? "jpg").toLowerCase();
      await sendMediaMessage(asset.uri, `photo_${Date.now()}.${ext}`, asset.mimeType ?? `image/${ext}`, "image");
    } catch (e: any) {
      Alert.alert("Error", e?.message ?? "Could not pick image.");
    }
  }, [sendMediaMessage]);

  const takePhoto = useCallback(async () => {
    setShowAttach(false);
    await delay(600);
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) { Alert.alert("Permission", "Camera access is required."); return; }
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.8 });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const ext = (asset.uri.split(".").pop() ?? "jpg").toLowerCase();
      await sendMediaMessage(asset.uri, `camera_${Date.now()}.${ext}`, asset.mimeType ?? `image/${ext}`, "image");
    } catch (e: any) {
      Alert.alert("Error", e?.message ?? "Could not take photo.");
    }
  }, [sendMediaMessage]);

  const pickVideo = useCallback(async () => {
    setShowAttach(false);
    await delay(600);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) { Alert.alert("Permission", "Photo library access is required."); return; }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["videos"], quality: 0.7, videoMaxDuration: 120 });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const ext = (asset.uri.split(".").pop() ?? "mp4").toLowerCase();
      await sendMediaMessage(asset.uri, `video_${Date.now()}.${ext}`, asset.mimeType ?? `video/${ext}`, "video");
    } catch (e: any) {
      Alert.alert("Error", e?.message ?? "Could not pick video.");
    }
  }, [sendMediaMessage]);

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
      if (!perm.granted) { Alert.alert("Permission", "Microphone access is required."); return; }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      const rec = new AudioModule.AudioRecorder(RecordingPresets.HIGH_QUALITY);
      await rec.prepareToRecordAsync();
      rec.record();
      setRecording(rec);
      setRecordSecs(0);
      recordTimerRef.current = setInterval(() => setRecordSecs((s) => s + 1), 1000);
    } catch (e: any) {
      Alert.alert("Error", e?.message ?? "Could not start recording.");
    }
  }, []);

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
      Alert.alert("Error", e?.message ?? "Could not send voice note.");
    }
  }, [recording, sendMediaMessage]);

  const insertEmoji = useCallback((emoji: string) => setText((prev) => prev + emoji), []);

  const messageActions = useMemo((): MessageAction[] => {
    if (!actionMessage) return [];
    const item = actionMessage;
    const senderId = resolveSenderId(item.senderId);
    const isMine = senderId === currentUserId;
    const actions: MessageAction[] = [
      {
        id: "reply",
        label: "Reply",
        icon: "arrow-undo-outline",
        onPress: () => setReplyTo(item),
      },
    ];

    const plainText = chatE2E.decryptForDisplay(item.content);
    if (item.type === "text" || plainText.trim()) {
      actions.push({
        id: "copy",
        label: "Copy",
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
      label: "Forward",
      icon: "arrow-redo-outline",
      onPress: () => setForwardMessageId(item._id),
    });

    if (isMine && item.type === "text") {
      const canEdit = Date.now() - new Date(item.createdAt).getTime() < 30 * 60 * 1000;
      if (canEdit) {
        actions.push({
          id: "edit",
          label: "Edit",
          icon: "create-outline",
          onPress: () => {
            if (Platform.OS === "ios") {
              Alert.prompt("Edit message", undefined, (t) => {
                if (!t?.trim()) return;
                void editChatMessage(item._id, t.trim()).then(() =>
                  queryClient.invalidateQueries({
                    queryKey: queryKeys.chats.messages(conversationId),
                  })
                );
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
        label: "Delete",
        icon: "trash-outline",
        destructive: true,
        onPress: () => {
          void deleteChatMessage(item._id).then(() =>
            queryClient.invalidateQueries({ queryKey: ["chatMessages", conversationId] })
          );
        },
      });
    } else if (!isMine) {
      actions.push({
        id: "report",
        label: "Report",
        icon: "flag-outline",
        destructive: true,
        onPress: () => {
          Alert.alert("Report reason", "", [
            ...REPORT_REASONS.map((reason) => ({
              text: reason,
              onPress: async () => {
                try {
                  await apiClient.post(API_ROUTES.user.reportUser, {
                    userId: partner?._id,
                    reason,
                  });
                  Alert.alert("Report Submitted", "Thank you. We will review your report.");
                } catch (err: any) {
                  Alert.alert("Error", err?.response?.data?.error ?? "Could not submit report.");
                }
              },
            })),
            { text: "Cancel", style: "cancel" },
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
    queryClient,
    resolveSenderId,
  ]);

  // ─── Profile actions ──────────────────────────────────────────────────────

  const handleProfileAction = useCallback(() => {
    if (isGroup) {
      setShowGroupSheet(true);
      return;
    }
    const options = ["Block User", "Report User", "Cancel"];
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        { options, destructiveButtonIndex: 0, cancelButtonIndex: 2, title: partner?.fullname ?? "User" },
        async (idx) => {
          if (idx === 0) {
            Alert.alert("Block User", `Block ${partner?.fullname}?`, [
              { text: "Cancel", style: "cancel" },
              {
                text: "Block", style: "destructive",
                onPress: async () => {
                  try {
                    await apiClient.post(API_ROUTES.user.blockUser, { userId: partner._id });
                    Alert.alert("Done", "User blocked.");
                    onGoBack();
                  } catch (e: any) {
                    Alert.alert("Error", e?.response?.data?.error ?? "Could not block user.");
                  }
                },
              },
            ]);
          } else if (idx === 1) {
            ActionSheetIOS.showActionSheetWithOptions(
              { options: [...REPORT_REASONS, "Cancel"], cancelButtonIndex: REPORT_REASONS.length, title: "Report reason" },
              async (rIdx) => {
                if (rIdx >= REPORT_REASONS.length) return;
                try {
                  await apiClient.post(API_ROUTES.user.reportUser, { userId: partner._id, reason: REPORT_REASONS[rIdx] });
                  Alert.alert("Report Submitted", "Thank you. We will review your report.");
                } catch (e: any) {
                  Alert.alert("Error", e?.response?.data?.error ?? "Could not submit report.");
                }
              }
            );
          }
        }
      );
    } else {
      Alert.alert(partner?.fullname ?? "User", "Choose an action", [
        {
          text: "Block User", style: "destructive",
          onPress: () => {
            Alert.alert("Block?", `Block ${partner?.fullname}?`, [
              { text: "Cancel", style: "cancel" },
              {
                text: "Block", style: "destructive",
                onPress: async () => {
                  try {
                    await apiClient.post(API_ROUTES.user.blockUser, { userId: partner._id });
                    Alert.alert("Done", "User blocked.");
                    onGoBack();
                  } catch (e: any) {
                    Alert.alert("Error", e?.response?.data?.error ?? "Could not block user.");
                  }
                },
              },
            ]);
          },
        },
        {
          text: "Report User",
          onPress: () => {
            Alert.alert("Report reason", "", [
              ...REPORT_REASONS.map((r) => ({
                text: r,
                onPress: async () => {
                  try {
                    await apiClient.post(API_ROUTES.user.reportUser, { userId: partner._id, reason: r });
                    Alert.alert("Report Submitted", "Thank you.");
                  } catch (e: any) {
                    Alert.alert("Error", e?.response?.data?.error ?? "Could not submit report.");
                  }
                },
              })),
              { text: "Cancel", style: "cancel" as const },
            ]);
          },
        },
        { text: "Cancel", style: "cancel" },
      ]);
    }
  }, [partner, onGoBack]);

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

  // ─── Render message ─────────────────────────────────────────────────────────

  const renderMessage = useCallback(
    ({ item }: { item: Message }) => {
      const senderId = resolveSenderId(item.senderId);
      const isMine = senderId === currentUserId;
      const senderLabel = isGroup
        ? isMine
          ? "You"
          : senderNameById.get(senderId) ?? "Member"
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
          >
          <View
            style={[
              styles.bubble,
              isMine ? styles.bubbleMine : styles.bubbleTheirs,
              isHighlighted && styles.bubbleHighlight,
            ]}
          >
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
            <VoicePlayer uri={mediaUri} isMine={isMine} />
          ) : showTextFallback ? (
            <Text style={[styles.bubbleText, isMine && styles.bubbleTextMine]}>
              {mediaKind === "video" && !mediaUri ? "Video" : item.content}
            </Text>
          ) : null}
          <View style={styles.bubbleFooter}>
            <Text style={[styles.bubbleTime, isMine && styles.bubbleTimeMine]}>
              {item.editedAt ? "Edited · " : ""}
              {formatTime(item.createdAt)}
            </Text>
            {isMine && (
              <MessageStatus
                status={item.status}
                pending={item.pending || item.status === "sending"}
              />
            )}
          </View>
          </View>
          </Pressable>
          </View>
        </View>
      );
    },
    [
      conversationId,
      currentUserId,
      displayMessages,
      highlightedMessageId,
      isGroup,
      openMediaViewer,
      queryClient,
      chatE2E,
      senderNameById,
      resolveSenderId,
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

  const partnerName = partner?.fullname ?? "Chat";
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

  const headerSubtitle = isGroup
    ? `${liveMemberCount || memberCount || 0} member${(liveMemberCount || memberCount || 0) === 1 ? "" : "s"}`
    : partnerTyping
      ? "typing..."
      : chatE2E.isE2EActive
        ? "🔒 End-to-end encrypted"
        : partnerOnline
          ? "online"
          : partnerLastSeen
            ? `last seen ${formatLastSeen(partnerLastSeen)}`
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
          <Ionicons name="chevron-back" size={26} color={themeColors.text} />
        </Pressable>
        <Pressable
          onPress={openPartnerProfile}
          style={styles.headerProfileTap}
          accessibilityRole="button"
          accessibilityLabel={`${partnerName} profile`}
        >
          <View>
            {isGroup ? (
              groupAvatarUrl ? (
                <Image source={{ uri: groupAvatarUrl }} style={styles.headerAvatar} />
              ) : (
                <View style={[styles.headerAvatar, styles.headerAvatarFb]}>
                  <Ionicons name="people" size={20} color={themeColors.brandTextOn} />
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
          accessibilityLabel="Schedule message"
        >
          <Ionicons name="calendar-outline" size={20} color={themeColors.textMuted} />
        </Pressable>
        <Pressable onPress={handleProfileAction} hitSlop={10} style={styles.headerMore}>
          <Ionicons name="ellipsis-vertical" size={20} color={themeColors.textMuted} />
        </Pressable>
      </View>

      <KeyboardStickyComposerLayout
        style={styles.keyboardWrap}
        composer={
          <View style={styles.composer}>
            {replyTo ? (
              <View style={styles.replyBar}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.replyBarLabel}>Replying to</Text>
                  <Text style={styles.replyBarText} numberOfLines={1}>
                    {chatE2E.decryptForDisplay(replyTo.content)}
                  </Text>
                </View>
                <Pressable onPress={() => setReplyTo(null)} hitSlop={8}>
                  <Ionicons name="close-circle" size={22} color={themeColors.textMuted} />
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
                <Text style={styles.recordLabel}>Recording...</Text>
                <View style={{ flex: 1 }} />
                <Pressable onPress={cancelRecording} hitSlop={10} style={styles.recordCancel}>
                  <Ionicons name="trash-outline" size={22} color={themeColors.danger} />
                </Pressable>
                <Pressable
                  onPress={() => {
                    haptics.press();
                    void finishRecording();
                  }}
                  hitSlop={10}
                  style={styles.recordSend}
                >
                  <Ionicons name="send" size={20} color={themeColors.brandTextOn} />
                </Pressable>
              </View>
            ) : (
              <View style={styles.inputBar}>
                {rateLimited ? (
                  <View style={styles.limitedBar}>
                    <Ionicons name="lock-closed-outline" size={18} color={themeColors.textMuted} />
                    <Text style={styles.limitedText}>Book a lesson to continue chatting</Text>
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
                      <Ionicons name="add-circle-outline" size={26} color={themeColors.brandNavy} />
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
                      <Ionicons
                        name={showEmoji ? "happy" : "happy-outline"}
                        size={24}
                        color={showEmoji ? themeColors.brandNavy : themeColors.textMuted}
                      />
                    </Pressable>
                    <TextInput
                      style={styles.textInput}
                      value={text}
                      onChangeText={handleTextChange}
                      placeholder="Message..."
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
                          <Ionicons name="send" size={18} color={themeColors.brandTextOn} />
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
                        <Ionicons name="mic-outline" size={26} color={themeColors.brandNavy} />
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
            <Ionicons name="information-circle-outline" size={16} color={themeColors.warning} />
            <Text style={styles.policyText}>
              {rateLimited || chatPolicy!.remainingToday <= 0
                ? "Daily message limit reached. Book a lesson to unlock unlimited messaging!"
                : `${chatPolicy!.remainingToday} message${chatPolicy!.remainingToday === 1 ? "" : "s"} remaining today. Book a lesson to chat freely.`}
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
                    Say hello — your messages are private and secure.
                  </Text>
                </View>
              }
              onScrollToIndexFailed={() => {
                /* FlashList scroll recovery */
              }}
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
            <Text style={styles.editModalTitle}>Edit message</Text>
            <TextInput
              style={styles.editModalInput}
              value={editDraft}
              onChangeText={setEditDraft}
              multiline
              autoFocus
            />
            <View style={styles.editModalActions}>
              <Pressable onPress={() => setEditTarget(null)}>
                <Text style={styles.editModalCancel}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  if (!editTarget || !editDraft.trim()) return;
                  void editChatMessage(editTarget._id, editDraft.trim()).then(() => {
                    queryClient.invalidateQueries({ queryKey: ["chatMessages", conversationId] });
                    setEditTarget(null);
                  });
                }}
              >
                <Text style={styles.editModalSave}>Save</Text>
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
          <Text style={styles.sheetTitle}>Share</Text>
          <View style={styles.sheetGrid}>
            <Pressable style={styles.sheetOption} onPress={pickImage}>
              <View style={[styles.sheetIcon, { backgroundColor: themeColors.success }]}>
                <Ionicons name="image-outline" size={28} color={themeColors.brandTextOn} />
              </View>
              <Text style={styles.sheetLabel}>Gallery</Text>
            </Pressable>
            <Pressable style={styles.sheetOption} onPress={takePhoto}>
              <View style={[styles.sheetIcon, { backgroundColor: themeColors.warning }]}>
                <Ionicons name="camera-outline" size={28} color={themeColors.brandTextOn} />
              </View>
              <Text style={styles.sheetLabel}>Camera</Text>
            </Pressable>
            <Pressable style={styles.sheetOption} onPress={pickVideo}>
              <View style={[styles.sheetIcon, { backgroundColor: themeColors.info }]}>
                <Ionicons name="videocam-outline" size={28} color={themeColors.brandTextOn} />
              </View>
              <Text style={styles.sheetLabel}>Video</Text>
            </Pressable>
            <Pressable style={styles.sheetOption} onPress={startRecording}>
              <View style={[styles.sheetIcon, { backgroundColor: themeColors.danger }]}>
                <Ionicons name="mic-outline" size={28} color={themeColors.brandTextOn} />
              </View>
              <Text style={styles.sheetLabel}>Voice</Text>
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
              <Ionicons name="close" size={28} color={themeColors.text} />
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
                    {partnerOnline ? "Online" : partnerLastSeen ? `Last seen ${formatLastSeen(partnerLastSeen)}` : "Offline"}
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
                      {tab === "info" ? "Info" : tab === "media" ? "Media" : "Search"}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {profileTab === "info" && (
                <View style={styles.profileActions}>
                  <Pressable
                    style={styles.profileActionBtn}
                    onPress={() => {
                      setShowProfile(false);
                      Alert.alert("Block User", `Block ${partnerName}?`, [
                        { text: "Cancel", style: "cancel" },
                        {
                          text: "Block", style: "destructive",
                          onPress: async () => {
                            try {
                              await apiClient.post(API_ROUTES.user.blockUser, { userId: partner._id });
                              Alert.alert("Done", "User blocked.");
                              onGoBack();
                            } catch (e: any) {
                              Alert.alert("Error", e?.response?.data?.error ?? "Failed.");
                            }
                          },
                        },
                      ]);
                    }}
                  >
                    <Ionicons name="ban-outline" size={22} color={themeColors.error} />
                    <Text style={[styles.profileActionText, { color: themeColors.error }]}>Block</Text>
                  </Pressable>
                  <Pressable
                    style={styles.profileActionBtn}
                    onPress={() => { setShowProfile(false); handleProfileAction(); }}
                  >
                    <Ionicons name="flag-outline" size={22} color={themeColors.textMuted} />
                    <Text style={styles.profileActionText}>Report</Text>
                  </Pressable>
                </View>
              )}

              {profileTab === "media" && (
                <View style={styles.mediaSection}>
                  {sharedMedia.length === 0 ? (
                    <Text style={styles.profileEmptyText}>No photos or videos shared yet</Text>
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
                    <Ionicons name="search-outline" size={18} color={themeColors.textMuted} />
                    <TextInput
                      style={styles.profileSearchInput}
                      placeholder="Search messages..."
                      placeholderTextColor={themeColors.textMuted}
                      value={profileSearch}
                      onChangeText={setProfileSearch}
                    />
                  </View>
                  {profileSearch.trim() ? (
                    searchHits.length === 0 ? (
                      <Text style={styles.profileEmptyText}>No messages found</Text>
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
                    <Text style={styles.profileEmptyText}>Type to search this conversation</Text>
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
        currentReaction={null}
        onReact={(emoji) => {
          if (!actionMessage) return;
          void reactToMessage(actionMessage._id, emoji).then(() =>
            queryClient.invalidateQueries({
              queryKey: queryKeys.chats.messages(conversationId),
            })
          );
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


