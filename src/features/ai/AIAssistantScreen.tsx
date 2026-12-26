import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";
import { KeyboardStickyComposerLayout } from "../../components/ui";
import { ZizzyMark } from "../../components/brand/ZizzyMark";
import { AccountType } from "../../constants/accountType";
import { useAuth } from "../auth/context/AuthContext";
import {
  appendAiMessage,
  clearAiHistory,
  loadAiHistory,
  setAiHistory,
  type StoredAiAudio,
  type StoredAiMessage,
} from "./aiHistoryStore";
import { useVoiceRecorder, type VoiceRecording } from "./useVoiceRecorder";
import { VoiceRecorderBar } from "./VoiceRecorderBar";
import { VoiceMessageBubble } from "./VoiceMessageBubble";
import { persistVoiceClip } from "./aiVoiceFiles";
import { encodeWaveform } from "./voiceWaveform";
import { haptics } from "../../lib/haptics";
import { describeAiAction, type AiAction } from "./aiActions";
import { suggestionKeysFor, type ZizzyScreenId } from "./zizzyScreens";
import {
  buildChatHistoryForApi,
  isPoisonedAssistantContent,
  parseChatAssistantFromAxiosError,
  parseChatAssistantPayload,
} from "./parseChatAssistantResponse";
import { getApiErrorMessage } from "../../lib/http/getApiErrorMessage";
import { StatusBar } from "expo-status-bar";
import { Icon } from "@/components/ui";
import { sendAssistantMessages, transcribeAudio } from "./aiApi";
import { ensureAiConsent, grantAiConsent, hasAiConsent } from "./aiConsent";

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
  /** Optional structured actions parsed from the assistant response. */
  actions?: AiAction[];
  /** Voice message: `content` holds the transcript once it arrives. */
  kind?: "voice";
  audio?: StoredAiAudio;
  transcriptStatus?: "pending" | "done" | "failed";
};

function welcomeMessage(t: (key: string) => string): Message {
  return {
    id: "welcome",
    role: "assistant",
    content: t("ai.welcomeMessage"),
    timestamp: new Date(),
  };
}

function toStored(m: Message): StoredAiMessage | null {
  if (m.id === "welcome" || m.id.startsWith("error-")) return null;
  const base: StoredAiMessage = { id: m.id, role: m.role, content: m.content, ts: m.timestamp.getTime() };
  if (m.kind === "voice") {
    return { ...base, kind: "voice", audio: m.audio, transcriptStatus: m.transcriptStatus };
  }
  return base;
}

function fromStored(s: StoredAiMessage): Message {
  const base: Message = { id: s.id, role: s.role, content: s.content, timestamp: new Date(s.ts) };
  // Without its audio file a voice message is just its transcript.
  if (s.kind !== "voice" || !s.audio) return base;
  return {
    ...base,
    kind: "voice",
    audio: s.audio,
    // A transcription that was in flight when the app closed never finished; let the user retry it.
    transcriptStatus: s.transcriptStatus === "pending" ? "failed" : s.transcriptStatus,
  };
}

function useAiAssistantStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      container: { flex: 1, backgroundColor: palette.background },
      flex: { flex: 1 },
      header: {
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: space.sm,
        paddingBottom: 12,
        backgroundColor: palette.brand,
      },
      backButton: { width: 40, alignItems: "flex-start" },
      headerRightBtn: { width: 40, alignItems: "flex-end" },
      /** Zizzy's logo and name sit at the left, right after the back button. */
      headerBrand: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "flex-start",
        marginStart: space.xs,
        gap: 10,
      },
      headerTextBlock: { flex: 1, alignItems: "flex-start" },
      headerTitle: { ...typography.titleSm, color: palette.brandTextOn },
      headerSubtitle: { ...typography.caption, color: palette.brandTextOn, opacity: 0.7 },
      messageList: { paddingHorizontal: space.sm, paddingTop: space.sm, paddingBottom: space.sm },
      messageRow: {
        maxWidth: "92%",
        marginBottom: space.sm,
      },
      messageRowUser: {
        alignSelf: "flex-end",
      },
      messageRowAssistant: {
        alignSelf: "flex-start",
      },
      messageBubble: {
        padding: 12,
        borderRadius: radii.lg,
      },
      userBubble: {
        borderBottomRightRadius: 4,
        backgroundColor: palette.brand,
      },
      assistantBubble: {
        borderBottomLeftRadius: 4,
        borderWidth: 1,
        backgroundColor: palette.surface,
        borderColor: palette.border,
      },
      userMessageText: { color: palette.brandTextOn },
      assistantMessageText: { color: palette.text },
      userTimestamp: { color: palette.textMuted },
      assistantTimestamp: { color: palette.textMuted },
      aiIconRow: {
        flexDirection: "row",
        alignItems: "center",
      },
      actionRow: {
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 8,
        marginTop: 6,
        marginBottom: space.sm,
        alignSelf: "flex-start",
        maxWidth: "92%",
      },
      actionChip: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: radii.pill,
        borderWidth: 1,
        backgroundColor: palette.brand,
        borderColor: palette.brand,
      },
      actionChipText: { color: palette.brandTextOn, fontWeight: "600" },
      typingIndicator: {
        flexDirection: "row",
        alignItems: "center",
        alignSelf: "flex-start",
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: radii.md,
        marginBottom: space.sm,
        backgroundColor: palette.surface,
      },
      suggestionsContainer: {
        marginTop: space.sm,
        paddingHorizontal: 4,
      },
      suggestionsWrap: {
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 8,
      },
      suggestionChip: {
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: radii.pill,
        borderWidth: 1,
        backgroundColor: palette.brandAccentSubtle,
        borderColor: palette.brandAccent,
      },
      inputBar: {
        flexDirection: "row",
        alignItems: "flex-end",
        gap: 8,
        paddingHorizontal: space.sm,
        paddingTop: 8,
        paddingBottom: 8,
        borderTopWidth: 1,
        backgroundColor: palette.surface,
        borderTopColor: palette.border,
      },
      textInput: {
        flex: 1,
        borderWidth: 1,
        borderRadius: radii.xl,
        paddingHorizontal: 16,
        paddingVertical: Platform.OS === "ios" ? 10 : 8,
        maxHeight: 100,
        fontSize: 15,
        backgroundColor: palette.input,
        borderColor: palette.inputBorder,
        color: palette.text,
      },
      voiceButton: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1,
      },
      sendButton: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: "center",
        justifyContent: "center",
      },
      sendIconActive: { color: palette.brandTextOn },
      sendIconMuted: { color: palette.textMuted },
    })
  );
}

export default function AIAssistantScreen({
  onClose,
  onHide,
  onAction,
  screenId,
  sessionId,
  variant = "stack",
}: {
  onClose?: () => void;
  onHide?: () => void;
  onAction?: (action: AiAction) => void;
  screenId?: ZizzyScreenId;
  sessionId?: string;
  variant?: "stack" | "call";
}) {
  const { t, i18n } = useAppTranslation();
  const colors = useThemeColors();
  const styles = useAiAssistantStyles();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const isExpert = user?.account_type === AccountType.TRAINER;
  const userId = useMemo(
    () => (user?._id as string) ?? (user?.id as string) ?? null,
    [user]
  );
  const [messages, setMessages] = useState<Message[]>(() => [welcomeMessage(t)]);
  const [inputText, setInputText] = useState("");
  const [loading, setLoading] = useState(false);
  const [hydrating, setHydrating] = useState(true);
  /** True while a voice message is being transcribed (typing and recording are paused). */
  const [voiceBusy, setVoiceBusy] = useState(false);
  const flatListRef = useRef<FlatList<Message>>(null);
  const mountedRef = useRef(true);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Opening Zizzy should not interrupt with the OpenAI share-data modal.
  // Silent-grant so the first send also skips that prompt; Settings → Privacy
  // still lets the user revoke AI features.
  useEffect(() => {
    if (!hasAiConsent()) grantAiConsent();
  }, []);

  useEffect(() => {
    let mounted = true;
    void loadAiHistory(userId).then((rows) => {
      if (!mounted) return;
      if (rows.length === 0) {
        setMessages([welcomeMessage(t)]);
      } else {
        const restored = rows
          .map(fromStored)
          .filter((m) => !isPoisonedAssistantContent(m.content));
        setMessages([welcomeMessage(t), ...restored]);
      }
      setHydrating(false);
    });
    return () => {
      mounted = false;
    };
  }, [userId, t]);

  /** Ask Zizzy for a reply to `history` (which already ends with the user's message). */
  const requestReply = useCallback(
    async (history: Message[]) => {
      // Messages go to a third-party AI (OpenAI): never send without consent.
      if (!(await ensureAiConsent())) return;
      setLoading(true);
      try {
        const apiHistory = buildChatHistoryForApi(history);
        if (apiHistory.length === 0) {
          throw new Error("No valid messages to send.");
        }

        const res = await sendAssistantMessages(apiHistory, i18n.language, {
          screen: screenId,
          sessionId: sessionId,
        });

        const { reply, actions } = parseChatAssistantPayload(res.data);
        const text =
          reply?.trim() ||
          (res.data?.status === "FAIL"
            ? String(res.data?.error ?? "")
            : "") ||
          t("ai.emptyReply");

        const assistantMsg: Message = {
          id: `assistant-${Date.now()}`,
          role: "assistant",
          content: text,
          timestamp: new Date(),
          actions: actions.length > 0 ? actions : undefined,
        };
        setMessages((prev) => [...prev, assistantMsg]);
        const stored = toStored(assistantMsg);
        if (stored) void appendAiMessage(userId, stored);
      } catch (err) {
        const recovered = parseChatAssistantFromAxiosError(err);
        if (recovered.reply?.trim()) {
          const assistantMsg: Message = {
            id: `assistant-${Date.now()}`,
            role: "assistant",
            content: recovered.reply.trim(),
            timestamp: new Date(),
            actions: recovered.actions.length > 0 ? recovered.actions : undefined,
          };
          setMessages((prev) => [...prev, assistantMsg]);
          const stored = toStored(assistantMsg);
          if (stored) void appendAiMessage(userId, stored);
        } else {
          const errMsg: Message = {
            id: `error-${Date.now()}`,
            role: "assistant",
            content: t("ai.connectError"),
            timestamp: new Date(),
          };
          if (__DEV__) {
            const detail = getApiErrorMessage(err);
            if (detail && detail !== errMsg.content) {
              errMsg.content = `${errMsg.content}\n\n(${detail})`;
            }
          }
          setMessages((prev) => [...prev, errMsg]);
          haptics.error();
        }
      } finally {
        setLoading(false);
      }
    },
    [i18n.language, t, userId, screenId, sessionId]
  );

  const sendMessage = useCallback(
    async (text: string) => {
      if (!text.trim() || loading || voiceBusy) return;

      const userMsg: Message = {
        id: `user-${Date.now()}`,
        role: "user",
        content: text.trim(),
        timestamp: new Date(),
      };

      const newMessages = [...messages, userMsg];
      setMessages(newMessages);
      setInputText("");
      haptics.press();
      const userStored = toStored(userMsg);
      if (userStored) void appendAiMessage(userId, userStored);

      await requestReply(newMessages);
    },
    [loading, messages, requestReply, userId, voiceBusy]
  );

  /** Transcribe a voice message, then (like WhatsApp) send what was said to Zizzy automatically. */
  const transcribeAndSend = useCallback(
    async (id: string) => {
      const msg = messagesRef.current.find((m) => m.id === id);
      if (!msg?.audio) return;
      const patch = (changes: Partial<Message>) => {
        const next = messagesRef.current.map((m) => (m.id === id ? { ...m, ...changes } : m));
        messagesRef.current = next;
        if (mountedRef.current) setMessages(next);
        return next;
      };

      if (!(await ensureAiConsent())) {
        patch({ transcriptStatus: "failed" });
        return;
      }
      setVoiceBusy(true);
      patch({ transcriptStatus: "pending" });
      let text = "";
      try {
        text = await transcribeAudio({
          uri: msg.audio.uri,
          durationMs: msg.audio.durationMs,
          language: i18n.language,
        });
      } catch {
        text = "";
      }
      if (!mountedRef.current) return;
      setVoiceBusy(false);

      if (!text) {
        haptics.warning();
        patch({ transcriptStatus: "failed" });
        return;
      }
      haptics.success();
      await requestReply(patch({ content: text, transcriptStatus: "done" }));
    },
    [i18n.language, requestReply]
  );

  const sendVoiceMessage = useCallback(
    async (rec: VoiceRecording) => {
      const uri = await persistVoiceClip(userId, rec.uri);
      if (!mountedRef.current) return;
      const id = `user-voice-${Date.now()}`;
      const voiceMsg: Message = {
        id,
        role: "user",
        content: "",
        timestamp: new Date(),
        kind: "voice",
        audio: { uri, durationMs: rec.durationMs, wf: encodeWaveform(rec.waveform) },
        transcriptStatus: "pending",
      };
      const next = [...messagesRef.current, voiceMsg];
      messagesRef.current = next;
      setMessages(next);
      haptics.press();
      await transcribeAndSend(id);
    },
    [transcribeAndSend, userId]
  );

  const onClearHistory = useCallback(() => {
    Alert.alert(
      t("ai.clearTitle"),
      t("ai.clearBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("ai.clearAction"),
          style: "destructive",
          onPress: async () => {
            haptics.warning();
            await clearAiHistory(userId);
            setMessages([welcomeMessage(t)]);
          },
        },
      ]
    );
  }, [t, userId]);

  const voice = useVoiceRecorder({
    onResult: (result) => {
      if (result.recording) {
        void sendVoiceMessage(result.recording);
      } else if (result.error === "permission") {
        Alert.alert(t("ai.voice.permissionTitle"), t("ai.voice.permissionBody"), [
          { text: t("common.cancel"), style: "cancel" },
          { text: t("ai.voice.openSettings"), onPress: () => void Linking.openSettings() },
        ]);
      } else if (result.error === "tooShort") {
        Alert.alert(t("ai.voice.tooShortTitle"), t("ai.voice.tooShortBody"));
      } else if (result.error === "record") {
        Alert.alert(t("ai.voice.recordErrorTitle"), t("ai.voice.recordErrorBody"));
      }
    },
  });

  const onVoicePress = useCallback(() => {
    if (voice.state === "idle") void voice.start();
  }, [voice]);

  useEffect(() => {
    if (hydrating) return;
    const rows = messages.map(toStored).filter((m): m is StoredAiMessage => !!m);
    void setAiHistory(userId, rows);
  }, [hydrating, messages, userId]);

  const renderActions = useCallback(
    (actions?: AiAction[]) => {
      if (!actions || actions.length === 0) return null;
      return (
        <View style={styles.actionRow}>
          {actions.map((action, idx) => (
            <Pressable
              key={`${action.type}-${idx}`}
              onPress={() => {
                haptics.tap();
                onAction?.(action);
              }}
              style={styles.actionChip}
              accessibilityRole="button"
              accessibilityLabel={describeAiAction(action)}
            >
              <Icon name="arrow-forward" size={14} color={colors.brandTextOn} />
              <Text style={[typography.bodySm, styles.actionChipText]}>
                {describeAiAction(action)}
              </Text>
            </Pressable>
          ))}
        </View>
      );
    },
    [colors.brandTextOn, onAction, styles.actionChip, styles.actionChipText, styles.actionRow]
  );

  const renderMessage = useCallback(
    ({ item }: { item: Message }) => {
      const isUser = item.role === "user";
      const timeLabel = item.timestamp.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });

      if (isUser) {
        return (
          <View style={[styles.messageRow, styles.messageRowUser]}>
            <View style={[styles.messageBubble, styles.userBubble]}>
              {item.kind === "voice" && item.audio ? (
                <VoiceMessageBubble
                  message={item}
                  onRetry={() => {
                    if (!loading && !voiceBusy) void transcribeAndSend(item.id);
                  }}
                />
              ) : (
                <Text style={[typography.bodyMd, styles.userMessageText]}>{item.content}</Text>
              )}
            </View>
            <Text
              style={[
                typography.caption,
                styles.userTimestamp,
                { alignSelf: "flex-end", marginTop: 4 },
              ]}
            >
              {timeLabel}
            </Text>
          </View>
        );
      }

      return (
        <View style={[styles.messageRow, styles.messageRowAssistant]}>
          <View style={[styles.messageBubble, styles.assistantBubble]}>
            <View style={styles.aiIconRow}>
              <ZizzyMark size={22} />
              <Text style={[typography.label, { color: colors.brandAccent, marginLeft: 6 }]}>
                {t("ai.label")}
              </Text>
            </View>
            <Text
              style={[
                typography.bodyMd,
                styles.assistantMessageText,
                { marginTop: 6 },
              ]}
            >
              {item.content}
            </Text>
            <Text
              style={[
                typography.caption,
                styles.assistantTimestamp,
                { alignSelf: "flex-start", marginTop: 4 },
              ]}
            >
              {timeLabel}
            </Text>
          </View>
          {renderActions(item.actions)}
        </View>
      );
    },
    [colors.brandAccent, loading, renderActions, styles, t, transcribeAndSend, voiceBusy]
  );

  const renderSuggestions = () => {
    if (messages.length > 1) return null;
    return (
      <View style={styles.suggestionsContainer}>
        <Text style={[typography.label, { color: colors.textMuted, marginBottom: 8 }]}>
          {t("ai.tryAsking")}
        </Text>
        <View style={styles.suggestionsWrap}>
          {suggestionKeysFor(screenId, isExpert).map((key) => {
            const text = t(key);
            return (
              <Pressable
                key={key}
                onPress={() => {
                  haptics.tap();
                  void sendMessage(text);
                }}
                accessibilityRole="button"
                accessibilityLabel={text}
                style={styles.suggestionChip}
              >
                <Text style={[typography.bodySm, { color: colors.brandAccent }]}>{text}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  };

  const voiceBlocked = loading || voiceBusy || voice.state !== "idle";
  const voiceTint = voiceBlocked ? colors.textMuted : colors.brandAccent;
  const voiceA11y = t("ai.voice.start");
  const recordingUi = voice.state === "recording" || voice.state === "finalizing";

  const canSend = inputText.trim() && !loading && !voiceBusy;

  return (
    <View style={styles.container}>
      {variant === "stack" ? <StatusBar style="light" /> : null}
      <View
        style={[
          styles.header,
          { paddingTop: variant === "call" ? space.sm : insets.top + 8 },
        ]}
      >
        <Pressable
          onPress={onClose}
          hitSlop={12}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel={variant === "stack" ? t("common.back", { defaultValue: "Back" }) : t("common.close")}
        >
          <Icon
            name={variant === "stack" ? "chevron-back" : "close"}
            size={22}
            color={colors.brandTextOn}
          />
        </Pressable>
        <View style={styles.headerBrand}>
          <ZizzyMark size={variant === "call" ? 28 : 38} ring={variant !== "call"} />
          <View style={styles.headerTextBlock}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {t("ai.title")}
            </Text>
            {variant === "call" ? null : (
              <Text style={styles.headerSubtitle} numberOfLines={1}>
                {t("ai.subtitle")}
              </Text>
            )}
          </View>
        </View>
        {onHide ? (
          <Pressable
            onPress={onHide}
            hitSlop={12}
            style={styles.headerRightBtn}
            accessibilityRole="button"
            accessibilityLabel={t("ai.hideA11y")}
          >
            <Icon name="eye-off-outline" size={18} color={colors.brandTextOn} />
          </Pressable>
        ) : null}
        <Pressable
          onPress={onClearHistory}
          hitSlop={12}
          style={styles.headerRightBtn}
          accessibilityRole="button"
          accessibilityLabel={t("ai.clearA11y")}
        >
          <Icon name="trash-outline" size={18} color={colors.brandTextOn} />
        </Pressable>
      </View>

      <KeyboardStickyComposerLayout
        style={styles.flex}
        avoidKeyboard={variant !== "call"}
        composer={
          <View style={styles.inputBar}>
            {recordingUi ? (
              <VoiceRecorderBar
                subscribeTick={voice.subscribeTick}
                maxDurationMs={voice.maxDurationMs}
                finalizing={voice.state === "finalizing"}
                onCancel={() => void voice.cancel()}
                onSend={() => void voice.stop()}
              />
            ) : (
              <>
                <TextInput
                  style={styles.textInput}
                  placeholder={t("ai.placeholder")}
                  placeholderTextColor={colors.textMuted}
                  value={inputText}
                  onChangeText={setInputText}
                  multiline
                  maxLength={500}
                  editable={!loading && !voiceBusy}
                  onSubmitEditing={() => sendMessage(inputText)}
                  returnKeyType="send"
                  blurOnSubmit
                />
                <Pressable
                  onPress={onVoicePress}
                  disabled={voiceBlocked}
                  style={[
                    styles.voiceButton,
                    { backgroundColor: colors.surfaceMuted, borderColor: voiceTint },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={voiceA11y}
                  accessibilityState={{ disabled: voiceBlocked }}
                >
                  {voice.state === "starting" ? (
                    <ActivityIndicator size="small" color={voiceTint} />
                  ) : (
                    <Icon name="mic" size={18} color={voiceTint} />
                  )}
                </Pressable>
                <Pressable
                  onPress={() => sendMessage(inputText)}
                  disabled={!canSend}
                  style={[
                    styles.sendButton,
                    {
                      backgroundColor: canSend ? colors.brand : colors.neutral300,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={t("ai.send")}
                >
                  <Icon
                    name="send"
                    size={18}
                    color={canSend ? colors.brandTextOn : colors.textMuted}
                  />
                </Pressable>
              </>
            )}
          </View>
        }
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <FlatList
            ref={flatListRef}
            data={messages}
            keyExtractor={(item) => item.id}
            renderItem={renderMessage}
            contentContainerStyle={styles.messageList}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
            onLayout={() => flatListRef.current?.scrollToEnd({ animated: false })}
            ListFooterComponent={
              <>
                {loading && (
                  <View style={styles.typingIndicator}>
                    <ActivityIndicator size="small" color={colors.brandAccent} />
                    <Text style={[typography.bodySm, { color: colors.textMuted, marginLeft: 8 }]}>
                      {t("ai.thinking")}
                    </Text>
                  </View>
                )}
                {renderSuggestions()}
              </>
            }
          />
        </TouchableWithoutFeedback>
      </KeyboardStickyComposerLayout>
    </View>
  );
}
