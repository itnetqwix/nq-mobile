import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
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
import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";
import { useAuth } from "../auth/context/AuthContext";
import {
  appendAiMessage,
  clearAiHistory,
  loadAiHistory,
  setAiHistory,
  type StoredAiMessage,
} from "./aiHistoryStore";
import { useVoiceInput } from "./useVoiceInput";
import { haptics } from "../../lib/haptics";
import {
  describeAiAction,
  runAiAction,
  type AiAction,
} from "./aiActions";
import {
  buildChatHistoryForApi,
  isPoisonedAssistantContent,
  parseChatAssistantFromAxiosError,
  parseChatAssistantPayload,
} from "./parseChatAssistantResponse";
import { getApiErrorMessage } from "../../lib/http/getApiErrorMessage";
import { Icon } from "@/components/ui";

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
  /** Optional structured actions parsed from the assistant response. */
  actions?: AiAction[];
};

/**
 * First-open suggestion chips. The set is deliberately mixed across
 * intents (find an Expert, manage bookings, account/help) so a user can
 * land somewhere actionable regardless of what brought them here.
 */
const FIRST_OPEN_SUGGESTIONS = [
  "ai.suggest.findYoga",
  "ai.suggest.rescheduleWednesday",
  "ai.suggest.pricing",
  "ai.suggest.refund",
  "ai.suggest.improveGame",
  "ai.suggest.instant",
] as const;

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
  return { id: m.id, role: m.role, content: m.content, ts: m.timestamp.getTime() };
}

function fromStored(s: StoredAiMessage): Message {
  return { id: s.id, role: s.role, content: s.content, timestamp: new Date(s.ts) };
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
      headerCenter: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center" },
      headerIconWrap: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: palette.brandAccentSubtle,
        alignItems: "center",
        justifyContent: "center",
        marginRight: 10,
      },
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
      aiIcon: {
        width: 22,
        height: 22,
        borderRadius: 11,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.brandAccentSubtle,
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

export default function AIAssistantScreen({ onClose }: { onClose?: () => void }) {
  const { t  } = useAppTranslation();
  const colors = useThemeColors();
  const styles = useAiAssistantStyles();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const userId = useMemo(
    () => (user?._id as string) ?? (user?.id as string) ?? null,
    [user]
  );
  const [messages, setMessages] = useState<Message[]>(() => [welcomeMessage(t)]);
  const [inputText, setInputText] = useState("");
  const [loading, setLoading] = useState(false);
  const [hydrating, setHydrating] = useState(true);
  const flatListRef = useRef<FlatList<Message>>(null);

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

  const sendMessage = useCallback(
    async (text: string) => {
      if (!text.trim() || loading) return;

      const userMsg: Message = {
        id: `user-${Date.now()}`,
        role: "user",
        content: text.trim(),
        timestamp: new Date(),
      };

      const newMessages = [...messages, userMsg];
      setMessages(newMessages);
      setInputText("");
      setLoading(true);
      haptics.press();
      const userStored = toStored(userMsg);
      if (userStored) void appendAiMessage(userId, userStored);

      try {
        const history = buildChatHistoryForApi(newMessages);
        if (history.length === 0) {
          throw new Error("No valid messages to send.");
        }

        const res = await apiClient.post(API_ROUTES.ai.chatAssistant, {
          messages: history,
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
    [loading, messages, t, userId]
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

  const voice = useVoiceInput({
    onResult: (result) => {
      if (result.text) {
        setInputText((cur) => (cur ? `${cur} ${result.text}` : result.text!));
      } else if (result.error === "permission") {
        Alert.alert(
          t("ai.voice.permissionTitle"),
          t("ai.voice.permissionBody")
        );
      } else if (result.error === "transcribe") {
        Alert.alert(
          t("ai.voice.transcribeTitle"),
          result.message ?? t("ai.voice.transcribeBody")
        );
      }
    },
  });

  const onVoicePress = useCallback(() => {
    if (voice.state === "idle") void voice.start();
    else if (voice.state === "recording") void voice.stop();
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
                runAiAction(action);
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
    [colors.brandTextOn, styles.actionChip, styles.actionChipText, styles.actionRow]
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
              <Text style={[typography.bodyMd, styles.userMessageText]}>{item.content}</Text>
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
              <View style={styles.aiIcon}>
                <Icon name="sparkles" size={14} color={colors.brandAccent} />
              </View>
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
    [colors.brandAccent, renderActions, styles, t]
  );

  const renderSuggestions = () => {
    if (messages.length > 1) return null;
    return (
      <View style={styles.suggestionsContainer}>
        <Text style={[typography.label, { color: colors.textMuted, marginBottom: 8 }]}>
          {t("ai.tryAsking")}
        </Text>
        <View style={styles.suggestionsWrap}>
          {FIRST_OPEN_SUGGESTIONS.map((key) => {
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

  const voiceIcon = voice.state === "recording" ? "stop" : voice.state === "processing" ? "hourglass" : "mic";
  const voiceTint =
    voice.state === "recording" ? colors.danger : voice.state === "processing" ? colors.textMuted : colors.brandAccent;
  const voiceA11y =
    voice.state === "recording"
      ? t("ai.voice.stop")
      : voice.state === "processing"
      ? t("ai.voice.processing")
      : t("ai.voice.start");

  const canSend = inputText.trim() && !loading;

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          onPress={onClose}
          hitSlop={12}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
        >
          <Icon name="chevron-back" size={24} color={colors.brandTextOn} />
        </Pressable>
        <View style={styles.headerCenter}>
          <View style={styles.headerIconWrap}>
            <Icon name="sparkles" size={20} color={colors.brandAccent} />
          </View>
          <View>
            <Text style={styles.headerTitle}>{t("ai.title")}</Text>
            <Text style={styles.headerSubtitle}>{t("ai.subtitle")}</Text>
          </View>
        </View>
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
        composer={
          <View style={styles.inputBar}>
            <TextInput
              style={styles.textInput}
              placeholder={t("ai.placeholder")}
              placeholderTextColor={colors.textMuted}
              value={inputText}
              onChangeText={setInputText}
              multiline
              maxLength={500}
              editable={!loading}
              onSubmitEditing={() => sendMessage(inputText)}
              returnKeyType="send"
              blurOnSubmit
            />
            <Pressable
              onPress={onVoicePress}
              disabled={loading || voice.state === "processing"}
              style={[
                styles.voiceButton,
                {
                  backgroundColor:
                    voice.state === "recording" ? colors.dangerSubtle : colors.surfaceMuted,
                  borderColor: voiceTint,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={voiceA11y}
            >
              {voice.state === "processing" ? (
                <ActivityIndicator size="small" color={voiceTint} />
              ) : (
                <Icon name={voiceIcon} size={18} color={voiceTint} />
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
