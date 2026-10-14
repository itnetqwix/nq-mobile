import React, { useMemo } from "react";
import { Image } from "expo-image";
import { Linking, Pressable, Text, useWindowDimensions, View } from "react-native";
import { Icon } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useThemeColors } from "../../../theme";
import { groupedReactions } from "../lib/chatReactionDisplay";
import { formatTime } from "../lib/chatFormat";
import { inferChatMediaKind, resolveChatMediaUri } from "../lib/chatMediaUtils";
import { isEmojiOnly } from "../lib/emojiOnly";
import { linkify } from "../lib/linkify";
import type { ChatMessage } from "../lib/chatMessageModel";
import type { useChatRoomStyles } from "../screens/chatRoomStyles";
import { ChatMessageStatus } from "./ChatMessageStatus";
import { ChatVideoThumbnail } from "./ChatVideoThumbnail";
import { VoicePlayer } from "./VoicePlayer";

type ChatRoomStyles = ReturnType<typeof useChatRoomStyles>;

export type BubbleMessage = ChatMessage;

type Props = {
  item: BubbleMessage;
  styles: ChatRoomStyles;
  isMine: boolean;
  isGroup: boolean;
  /** Group chats: shown on the first bubble of a run only. */
  senderLabel: string | null;
  isHighlighted: boolean;
  /** First / last bubble of a same-sender run (tight spacing; tail only on the last). */
  isFirst: boolean;
  isLast: boolean;
  replyText: string | null;
  replySender: string | null;
  /** All handlers take the message/ids so a single stable function serves every row. */
  onLongPress: (item: BubbleMessage) => void;
  onRetry: (item: BubbleMessage) => void;
  onOpenMedia: (messageId: string) => void;
  onOpenPdf: (uri: string, title: string) => void;
  onReact: (messageId: string, emoji: string) => void;
};

const MAX_BUBBLE_WIDTH = 420;

/**
 * One chat bubble. Memoized: the thread re-renders only the rows whose message, cluster
 * position or reply preview actually changed (a new message used to re-render every row).
 */
function MessageBubbleImpl({
  item,
  styles,
  isMine,
  isGroup,
  senderLabel,
  isHighlighted,
  isFirst,
  isLast,
  replyText,
  replySender,
  onLongPress,
  onRetry,
  onOpenMedia,
  onOpenPdf,
  onReact,
}: Props) {
  const themeColors = useThemeColors();
  const { t } = useAppTranslation();
  const { width: windowWidth } = useWindowDimensions();
  // Cap the bubble on tablets / landscape instead of stretching to 82% of a wide screen.
  const columnMaxWidth = Math.min(windowWidth * 0.82, MAX_BUBBLE_WIDTH);
  const mediaSize = Math.max(140, Math.min(260, columnMaxWidth - 28));

  const mediaUri = resolveChatMediaUri(item.mediaUrl);
  const mediaKind = inferChatMediaKind(item.type, item.mediaUrl);
  const showTextFallback = !mediaUri || (mediaKind === null && item.type !== "voice" && item.type !== "file");
  const isTextOnly = showTextFallback && mediaKind !== "video";
  const bigEmoji = isTextOnly && item.type === "text" && isEmojiOnly(item.content);
  const reactionGroups = useMemo(() => groupedReactions(item.reactions), [item.reactions]);
  const segments = useMemo(
    () => (showTextFallback && item.type === "text" ? linkify(item.content) : null),
    [item.content, item.type, showTextFallback]
  );
  const failed = isMine && item.status === "failed";
  const metaW = typeof item.meta?.width === "number" ? item.meta.width : 0;
  const metaH = typeof item.meta?.height === "number" ? item.meta.height : 0;
  const imageAspect = metaW > 0 && metaH > 0 ? Math.max(0.6, Math.min(1.8, metaW / metaH)) : 1;

  const a11yLabel = [
    senderLabel ?? (isMine ? t("chats.room.you") : null),
    item.type === "voice"
      ? t("chats.room.mediaVoice")
      : item.type === "image"
        ? t("chats.room.mediaPhoto")
        : item.type === "video"
          ? t("chats.room.mediaVideo")
          : item.content,
    formatTime(item.createdAt),
    isMine && !isGroup && item.status ? item.status : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <View
      style={[
        styles.messageRow,
        isMine ? styles.messageRowMine : styles.messageRowTheirs,
        { paddingTop: isFirst ? 6 : 1, paddingBottom: isLast ? 6 : 1 },
      ]}
    >
      <View
        style={[
          styles.messageColumn,
          isMine ? styles.messageColumnMine : styles.messageColumnTheirs,
          { maxWidth: columnMaxWidth },
        ]}
      >
        {senderLabel && isFirst ? (
          <Text style={[styles.senderName, isMine && styles.senderNameMine]}>{senderLabel}</Text>
        ) : null}
        <Pressable
          style={styles.bubblePressable}
          onLongPress={() => onLongPress(item)}
          onPress={failed ? () => onRetry(item) : undefined}
          accessible
          accessibilityLabel={a11yLabel}
          accessibilityHint={failed ? t("chats.room.tapToRetry") : undefined}
        >
          <View
            style={[
              styles.bubble,
              isMine ? styles.bubbleMine : styles.bubbleTheirs,
              // Only the last bubble of a run keeps the speech-bubble corner.
              !isLast && (isMine ? { borderBottomRightRadius: 18 } : { borderBottomLeftRadius: 18 }),
              bigEmoji && { backgroundColor: "transparent", borderWidth: 0, paddingHorizontal: 4 },
              isHighlighted && styles.bubbleHighlight,
            ]}
          >
            {item.forwardedFromMessageId ? (
              <Text style={[styles.forwardedLabel, isMine && styles.bubbleTimeMine]}>
                {t("chats.room.forwarded")}
              </Text>
            ) : null}
            {replyText != null ? (
              <View style={styles.replyQuote}>
                {replySender ? (
                  <Text style={[styles.replyQuoteText, { fontWeight: "700" }]} numberOfLines={1}>
                    {replySender}
                  </Text>
                ) : null}
                <Text style={styles.replyQuoteText} numberOfLines={2}>
                  {replyText}
                </Text>
              </View>
            ) : null}

            {mediaKind === "image" && mediaUri ? (
              <Pressable onPress={() => onOpenMedia(item._id)} accessibilityRole="imagebutton" accessibilityLabel={t("chats.room.mediaPhoto")}>
                <Image
                  source={{ uri: mediaUri }}
                  style={[
                    styles.mediaThumbnail,
                    { width: mediaSize, height: mediaSize / imageAspect, backgroundColor: themeColors.surfaceMuted },
                  ]}
                  contentFit="cover"
                  transition={150}
                  cachePolicy="memory-disk"
                  recyclingKey={item._id}
                />
              </Pressable>
            ) : mediaKind === "video" && mediaUri ? (
              <ChatVideoThumbnail
                uri={mediaUri}
                style={styles.videoContainer}
                isMine={isMine}
                onPress={() => onOpenMedia(item._id)}
              />
            ) : item.type === "voice" && mediaUri ? (
              <>
                <VoicePlayer uri={mediaUri} isMine={isMine} meta={item.meta} />
                {item.transcript ? (
                  <Text style={[styles.transcriptText, isMine && styles.bubbleTimeMine]}>{item.transcript}</Text>
                ) : item.transcriptStatus === "pending" ? (
                  <Text style={[styles.transcriptText, isMine && styles.bubbleTimeMine]}>
                    {t("chats.room.transcribing")}
                  </Text>
                ) : null}
              </>
            ) : item.type === "file" && mediaUri ? (
              <Pressable
                style={styles.fileCard}
                onPress={() =>
                  onOpenPdf(mediaUri, item.content || t("chats.room.mediaFile", { defaultValue: "PDF document" }))
                }
                accessibilityRole="button"
              >
                <Icon name="document-text-outline" size={28} color={isMine ? themeColors.brandTextOn : themeColors.brandNavy} />
                <Text style={[styles.fileName, isMine && styles.bubbleTextMine]} numberOfLines={2}>
                  {item.content || t("chats.room.mediaFile", { defaultValue: "PDF document" })}
                </Text>
              </Pressable>
            ) : showTextFallback ? (
              <Text
                style={[
                  styles.bubbleText,
                  isMine && styles.bubbleTextMine,
                  bigEmoji && { fontSize: 40, lineHeight: 48 },
                ]}
              >
                {segments
                  ? segments.map((seg, i) =>
                      seg.url ? (
                        <Text
                          key={i}
                          style={{ color: themeColors.brandAccent, textDecorationLine: "underline" }}
                          onPress={() => void Linking.openURL(seg.url!).catch(() => undefined)}
                          accessibilityRole="link"
                        >
                          {seg.text}
                        </Text>
                      ) : (
                        seg.text
                      )
                    )
                  : mediaKind === "video" && !mediaUri
                    ? t("chats.room.messageFallbackVideo")
                    : item.content}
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
            {failed ? <Text style={styles.failedHint}>{t("chats.room.tapToRetry")}</Text> : null}
          </View>
        </Pressable>
        {reactionGroups.length > 0 ? (
          <View style={[styles.reactionRow, isMine && styles.reactionRowMine]}>
            {reactionGroups.map(({ emoji, count }) => (
              <Pressable
                key={emoji}
                style={[styles.reactionChip, isMine && styles.reactionChipMine]}
                onPress={() => onReact(item._id, emoji)}
                accessibilityRole="button"
                accessibilityLabel={`${emoji} ${count}`}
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
}

export const MessageBubble = React.memo(MessageBubbleImpl);
