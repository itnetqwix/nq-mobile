import React from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useMutation } from "@tanstack/react-query";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { getApiErrorMessage } from "@/lib/http/getApiErrorMessage";
import { postReviewReply, type ReviewReplyMessage } from "../../home/api/homeApi";

export type { ReviewReplyMessage };
import { radii, space, typography, useThemedStyles } from "../../../theme";

const MAX_CHARS = 500;

type Props = {
  sessionId: string;
  replies: ReviewReplyMessage[];
  viewerRole: "trainer" | "trainee";
  onPosted: (replies: ReviewReplyMessage[]) => void;
  /** Hide the input until the host asks for it (default: always shown). */
  showComposer?: boolean;
  autoFocusComposer?: boolean;
};

/** Public back-and-forth thread under a review — either participant can add a message. */
export function ReviewReplyThread({
  sessionId,
  replies,
  viewerRole,
  onPosted,
  showComposer = true,
  autoFocusComposer,
}: Props) {
  const { t } = useAppTranslation();
  const styles = useStyles();
  const [draft, setDraft] = React.useState("");

  const post = useMutation({
    mutationFn: () => postReviewReply(sessionId, draft.trim()),
    onSuccess: (nextReplies) => {
      onPosted(nextReplies);
      setDraft("");
    },
    onError: (e) => Alert.alert(getApiErrorMessage(e, "Could not post your reply.")),
  });

  return (
    <View style={styles.thread}>
      {replies.map((m) => (
        <View key={m._id} style={styles.replyBox}>
          <Text style={styles.muted}>
            {m.authorRole === viewerRole
              ? t("common.you", { defaultValue: "You" })
              : m.authorRole === "trainer"
                ? t("trainerDashboard.coachLabel", { defaultValue: "Coach" })
                : t("trainerDashboard.enthusiastLabel", { defaultValue: "Enthusiast" })}
          </Text>
          <Text style={styles.body}>{m.text}</Text>
        </View>
      ))}
      {showComposer ? (
        <>
          <TextInput
            value={draft}
            onChangeText={(v) => setDraft(v.slice(0, MAX_CHARS))}
            multiline
            autoFocus={autoFocusComposer}
            maxLength={MAX_CHARS}
            placeholder={
              replies.length
                ? t("trainerDashboard.replyPlaceholderMore", { defaultValue: "Reply…" })
                : t("trainerDashboard.replyPlaceholder", {
                    defaultValue: "Thank them or add context. Replies are public.",
                  })
            }
            accessibilityLabel={t("trainerDashboard.replyLabel", { defaultValue: "Write a reply" })}
            style={styles.replyInput}
          />
          <View style={styles.replyActions}>
            <Text style={styles.muted}>
              {draft.length}/{MAX_CHARS}
            </Text>
            <Pressable
              onPress={() => draft.trim() && post.mutate()}
              disabled={post.isPending || !draft.trim()}
              hitSlop={8}
              accessibilityRole="button"
              style={[styles.replyBtn, (post.isPending || !draft.trim()) && { opacity: 0.45 }]}
            >
              <Text style={styles.replyLink}>
                {post.isPending
                  ? t("common.saving", { defaultValue: "Saving…" })
                  : t("trainerDashboard.postReply", { defaultValue: "Post reply" })}
              </Text>
            </Pressable>
          </View>
        </>
      ) : null}
    </View>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      thread: { marginTop: space.sm, gap: space.xs, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.borderSubtle, paddingTop: space.sm },
      replyBox: {
        padding: space.sm,
        borderRadius: radii.md,
        borderLeftWidth: 3,
        borderLeftColor: palette.brandAccent,
        backgroundColor: palette.surface,
        gap: 2,
      },
      body: { ...typography.bodySm, color: palette.textSecondary, lineHeight: 20 },
      muted: { ...typography.caption, color: palette.textMuted },
      replyInput: {
        ...typography.bodySm,
        color: palette.text,
        minHeight: 56,
        textAlignVertical: "top",
        borderWidth: 1,
        borderColor: palette.borderSubtle,
        borderRadius: radii.md,
        padding: space.sm,
        backgroundColor: palette.surface,
      },
      replyActions: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
      replyBtn: { minHeight: 44, justifyContent: "center", paddingHorizontal: space.md, borderRadius: radii.pill, backgroundColor: palette.brandSubtle },
      replyLink: { ...typography.labelStrong, color: palette.brandNavy },
    })
  );
}
