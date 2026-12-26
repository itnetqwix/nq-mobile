/**
 * SupportChatScreen — minimal live-chat shim with the NetQwix support team.
 */

import * as SecureStore from "expo-secure-store";
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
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
import { KeyboardStickyComposerLayout } from "../../components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useAuth } from "../auth/context/AuthContext";
import { postWriteUs } from "../home/api/homeApi";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";
import { haptics } from "../../lib/haptics";
import { getApiErrorMessage } from "../../lib/http/getApiErrorMessage";
import { HeaderHeightContext } from "@react-navigation/elements";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useZizzyStore } from "../ai/zizzyStore";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { HomeStackParamList } from "../../navigation/types";
import { Icon } from "@/components/ui";

const STORAGE_KEY = "nq.support-chat.transcript.v1";
const AUTO_REPLY_DELAY_MS = 850;

type Sender = "user" | "support" | "system";

type Message = {
  id: string;
  sender: Sender;
  text: string;
  createdAt: number;
};

function welcomeMessages(
  t: (key: string, opts?: Record<string, unknown>) => string,
  userName?: string | null
): Message[] {
  const now = Date.now();
  return [
    {
      id: `welcome-${now}`,
      sender: "system",
      text: t("support.welcomeSystem"),
      createdAt: now,
    },
    {
      id: `hello-${now + 1}`,
      sender: "support",
      text:
        userName && userName.length
          ? t("support.welcomeSupportNamed", { name: userName })
          : t("support.welcomeSupport"),
      createdAt: now + 1,
    },
  ];
}

async function loadTranscript(): Promise<Message[]> {
  try {
    const raw = await SecureStore.getItemAsync(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Message[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (m): m is Message =>
        !!m &&
        typeof m.id === "string" &&
        typeof m.text === "string" &&
        (m.sender === "user" || m.sender === "support" || m.sender === "system") &&
        typeof m.createdAt === "number"
    );
  } catch {
    return [];
  }
}

async function persistTranscript(messages: Message[]): Promise<void> {
  try {
    const trimmed = messages.slice(-200);
    await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    /* non-critical persistence */
  }
}

function useSupportChatStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: c.background },
      list: { padding: space.md, gap: space.sm },
      bubble: {
        maxWidth: "82%",
        padding: space.sm,
        paddingHorizontal: space.md,
        borderRadius: radii.lg,
        borderWidth: 1,
        marginBottom: space.xs,
      },
      userBubble: {
        alignSelf: "flex-end",
        backgroundColor: c.brandAccent,
        borderColor: c.brandAccent,
        borderBottomRightRadius: 4,
      },
      supportBubble: {
        alignSelf: "flex-start",
        backgroundColor: c.surfaceElevated,
        borderColor: c.border,
        borderBottomLeftRadius: 4,
      },
      userText: { color: c.brandTextOn },
      supportText: { color: c.text },
      userTimestamp: { color: c.brandTextOn, opacity: 0.7 },
      supportTimestamp: { color: c.textMuted },
      systemRow: {
        paddingVertical: 4,
        paddingHorizontal: space.md,
        alignSelf: "center",
      },
      composer: {
        flexDirection: "row",
        alignItems: "flex-end",
        gap: space.sm,
        paddingHorizontal: space.md,
        paddingTop: space.sm,
        borderTopWidth: StyleSheet.hairlineWidth,
        backgroundColor: c.surfaceElevated,
        borderTopColor: c.border,
      },
      input: {
        flex: 1,
        minHeight: 40,
        maxHeight: 100,
        borderRadius: radii.lg,
        borderWidth: 1,
        paddingHorizontal: 12,
        paddingVertical: Platform.OS === "ios" ? 10 : 8,
        fontSize: 15,
        color: c.text,
        backgroundColor: c.surface,
        borderColor: c.inputBorder,
      },
      sendBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: "center",
        justifyContent: "center",
      },
      reportBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1,
        backgroundColor: c.surface,
        borderColor: c.border,
      },
    })
  );
}

export function SupportChatScreen() {
  const { t  } = useAppTranslation();
  const c = useThemeColors();
  const styles = useSupportChatStyles();
  // iOS needs to know how far below the window top the screen starts.
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const { user } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<HomeStackParamList>>();
  // The floating assistant would sit on top of the Send button.
  useFocusEffect(
    useCallback(() => {
      useZizzyStore.getState().setCovered("support-chat", true);
      return () => useZizzyStore.getState().setCovered("support-chat", false);
    }, [])
  );
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const flatListRef = useRef<FlatList<Message>>(null);

  const userName = useMemo(
    () => (user?.fullname as string) ?? (user?.fullName as string) ?? null,
    [user]
  );

  useEffect(() => {
    let mounted = true;
    void loadTranscript().then((rows) => {
      if (!mounted) return;
      if (rows.length === 0) {
        setMessages(welcomeMessages(t, userName));
      } else {
        setMessages(rows);
      }
    });
    return () => {
      mounted = false;
    };
  }, [t, userName]);

  useEffect(() => {
    if (messages.length === 0) return;
    void persistTranscript(messages);
  }, [messages]);

  const send = useCallback(async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    haptics.press();
    const now = Date.now();
    const userMsg: Message = { id: `u-${now}`, sender: "user", text: body, createdAt: now };
    setMessages((prev) => [...prev, userMsg]);
    setText("");

    try {
      await postWriteUs({
        name: userName ?? "NetQwix user",
        email: (user?.email as string) ?? "",
        subject: `[live-chat] ${body.slice(0, 60)}`,
        description: body,
      });
      const replyAt = now + AUTO_REPLY_DELAY_MS;
      const auto: Message = {
        id: `s-${replyAt}`,
        sender: "support",
        text: t("support.autoReply"),
        createdAt: replyAt,
      };
      setTimeout(() => setMessages((prev) => [...prev, auto]), AUTO_REPLY_DELAY_MS);
    } catch (e) {
      const fail: Message = {
        id: `err-${Date.now()}`,
        sender: "system",
        text: t("support.sendFailedDetail", {
          detail: getApiErrorMessage(e),
        }),
        createdAt: Date.now(),
      };
      setMessages((prev) => [...prev, fail]);
      haptics.error();
    } finally {
      setSending(false);
    }
  }, [sending, t, text, user?.email, userName]);

  const renderRow = useCallback(
    ({ item }: { item: Message }) => {
      const isUser = item.sender === "user";
      const isSystem = item.sender === "system";
      if (isSystem) {
        return (
          <View style={styles.systemRow}>
            <Text style={[typography.caption, { color: c.textMuted, textAlign: "center" }]}>
              {item.text}
            </Text>
          </View>
        );
      }
      return (
        <View style={[styles.bubble, isUser ? styles.userBubble : styles.supportBubble]}>
          {!isUser ? (
            <Text style={[typography.caption, { color: c.brandAccent, fontWeight: "700" }]}>
              {t("support.teamLabel")}
            </Text>
          ) : null}
          <Text
            style={[
              typography.bodyMd,
              isUser ? styles.userText : styles.supportText,
              { marginTop: isUser ? 0 : 4 },
            ]}
          >
            {item.text}
          </Text>
          <Text
            style={[
              typography.caption,
              isUser ? styles.userTimestamp : styles.supportTimestamp,
              {
                alignSelf: isUser ? "flex-end" : "flex-start",
                marginTop: 4,
              },
            ]}
          >
            {new Date(item.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </Text>
        </View>
      );
    },
    [c.brandAccent, c.textMuted, styles, t]
  );

  return (
    <View style={styles.root}>
      <KeyboardStickyComposerLayout
        keyboardVerticalOffset={headerHeight}
        composer={
          <View style={styles.composer}>
            <Pressable
              onPress={() =>
                navigation.navigate("ReportIssue", { prefillSubject: t("support.liveChatFollowUp") })
              }
              hitSlop={10}
              style={styles.reportBtn}
              accessibilityRole="button"
              accessibilityLabel={t("support.openReportA11y")}
            >
              <Icon name="alert-circle-outline" size={18} color={c.brandAccent} />
            </Pressable>

            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={t("support.placeholder")}
              placeholderTextColor={c.textMuted}
              multiline
              style={styles.input}
              editable={!sending}
              maxLength={2000}
            />

            <Pressable
              onPress={() => void send()}
              disabled={!text.trim() || sending}
              style={[
                styles.sendBtn,
                {
                  backgroundColor: !text.trim() || sending ? c.neutral300 : c.brandAccent,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={t("support.send")}
            >
              <Icon name="send" size={16} color={c.brandTextOn} />
            </Pressable>
          </View>
        }
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <FlatList
            ref={flatListRef}
            data={messages}
            keyExtractor={(m) => m.id}
            renderItem={renderRow}
            contentContainerStyle={[styles.list, { paddingTop: space.md, paddingBottom: space.lg }]}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
          />
        </TouchableWithoutFeedback>
      </KeyboardStickyComposerLayout>
    </View>
  );
}
