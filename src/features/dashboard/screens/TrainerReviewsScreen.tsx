import React from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import { Header, ScreenContainer } from "../../../components/ui";
import { NetQwixLoader } from "../../../components/brand/NetQwixLoader";
import { queryKeys } from "../../../lib/queryKeys";
import { space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { fetchMyTrainerStats, replyToReview } from "../../home/api/homeApi";
import { mapTrainerStatsReviews } from "../lib/mapTrainerStatsReviews";
import type { TrainerReview } from "../../bookexpert/lib/trainerUtils";
import { getApiErrorMessage } from "@/lib/http/getApiErrorMessage";
import { Icon } from "@/components/ui";

/**
 * Full-screen trainer reviews list (replaces the bottom sheet).
 * Opened from the rating chip on the dashboard greeting card.
 */
export function TrainerReviewsScreen() {
  const navigation = useNavigation();
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();

  const q = useQuery({
    queryKey: queryKeys.trainer.myStats,
    queryFn: fetchMyTrainerStats,
    staleTime: 30_000,
  });

  const reviews = mapTrainerStatsReviews(q.data?.reviews);
  const avg = q.data?.avgRating;
  const count = q.data?.reviewCount ?? 0;

  return (
    <ScreenContainer>
      <Header
        title={t("trainerDashboard.reviewsSheetTitle", { defaultValue: "Your reviews" })}
        subtitle={
          count > 0 && avg != null
            ? t("trainerDashboard.reviewsSheetSubtitle", {
                defaultValue: "{{rating}} average · {{count}} reviews from enthusiasts",
                rating: avg.toFixed(1),
                count,
              })
            : t("trainerDashboard.noReviewsYet")
        }
        onBack={() => navigation.goBack()}
      />

      {q.isLoading ? (
        <View style={styles.centered}>
          <NetQwixLoader variant="inline" size="md" motion="quick" message={t("common.loading", { defaultValue: "Loading…" })} />
        </View>
      ) : reviews.length === 0 ? (
        <View style={styles.empty}>
          <Icon name="chatbubble-ellipses-outline" size={48} color={c.textMuted} />
          <Text style={styles.emptyTitle}>
            {t("trainerDashboard.reviewsEmptyTitle", { defaultValue: "No reviews yet" })}
          </Text>
          <Text style={styles.emptyText}>
            {t("trainerDashboard.reviewsEmpty", {
              defaultValue: "When enthusiasts rate a session, their stars and written feedback show up here.",
            })}
          </Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
        >
          {reviews.map((r) => (
            <View key={r.id} style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.name}>{r.traineeName}</Text>
                <View style={styles.stars}>
                  <Icon name="star" size={14} color={c.warning} />
                  <Text style={styles.score}>{r.sessionRating.toFixed(1)}</Text>
                </View>
              </View>
              {r.title ? <Text style={styles.title}>{r.title}</Text> : null}
              {r.remarks ? <Text style={styles.body}>{r.remarks}</Text> : null}
              {!r.title && !r.remarks ? (
                <Text style={styles.muted}>
                  {t("trainerDashboard.reviewStarsOnly", {
                    defaultValue: "Rated the session — no written comment.",
                  })}
                </Text>
              ) : (
                <ReviewReply review={r} />
              )}
            </View>
          ))}
        </ScrollView>
      )}
    </ScreenContainer>
  );
}

const REPLY_MAX = 500;
const REPLY_EDIT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

function ReviewReply({ review }: { review: TrainerReview }) {
  const { t } = useAppTranslation();
  const styles = useStyles();
  const qc = useQueryClient();
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(review.coachReply ?? "");
  const editable =
    !review.coachReplyAt || Date.now() - new Date(review.coachReplyAt).getTime() <= REPLY_EDIT_WINDOW_MS;
  const save = useMutation({
    mutationFn: () => replyToReview(review.id, draft),
    onSuccess: () => {
      setEditing(false);
      void qc.invalidateQueries({ queryKey: queryKeys.trainer.myStats });
    },
    onError: (e) => Alert.alert(getApiErrorMessage(e, "Could not save your reply.")),
  });

  if (editing) {
    return (
      <View style={styles.replyBox}>
        <TextInput
          value={draft}
          onChangeText={(v) => setDraft(v.slice(0, REPLY_MAX))}
          multiline
          maxLength={REPLY_MAX}
          placeholder={t("trainerDashboard.replyPlaceholder", {
            defaultValue: "Thank them or add context. Replies are public.",
          })}
          accessibilityLabel={t("trainerDashboard.replyLabel", { defaultValue: "Your public reply" })}
          style={styles.replyInput}
        />
        <View style={styles.replyActions}>
          <Text style={styles.muted}>{draft.length}/{REPLY_MAX}</Text>
          <Pressable onPress={() => setEditing(false)} hitSlop={8}>
            <Text style={styles.replyLink}>{t("common.cancel", { defaultValue: "Cancel" })}</Text>
          </Pressable>
          <Pressable onPress={() => save.mutate()} disabled={save.isPending} hitSlop={8}>
            <Text style={styles.replyLink}>
              {save.isPending
                ? t("common.saving", { defaultValue: "Saving…" })
                : t("trainerDashboard.postReply", { defaultValue: "Post reply" })}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }
  if (review.coachReply) {
    return (
      <View style={styles.replyBox}>
        <Text style={styles.muted}>{t("trainerDashboard.yourReply", { defaultValue: "Your reply" })}</Text>
        <Text style={styles.body}>{review.coachReply}</Text>
        {editable ? (
          <Pressable onPress={() => setEditing(true)} hitSlop={8}>
            <Text style={styles.replyLink}>{t("common.edit", { defaultValue: "Edit" })}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }
  return (
    <Pressable onPress={() => setEditing(true)} hitSlop={8} accessibilityRole="button">
      <Text style={[styles.replyLink, { marginTop: space.xs }]}>
        {t("trainerDashboard.replyPublicly", { defaultValue: "Reply publicly" })}
      </Text>
    </Pressable>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      centered: { flex: 1, alignItems: "center", justifyContent: "center" },
      empty: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: space.xl,
        gap: space.md,
      },
      emptyTitle: { ...typography.titleSm, color: palette.text, textAlign: "center" },
      emptyText: {
        ...typography.bodyMd,
        color: palette.textMuted,
        textAlign: "center",
      },
      list: { padding: space.md, paddingBottom: space.xxl, gap: space.sm },
      card: {
        padding: space.md,
        borderRadius: 14,
        backgroundColor: palette.surfaceElevated,
        borderWidth: 1,
        borderColor: palette.borderSubtle,
      },
      cardTop: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: space.sm,
      },
      name: { ...typography.label, color: palette.text, fontWeight: "700", flex: 1 },
      stars: { flexDirection: "row", alignItems: "center", gap: 4 },
      score: { ...typography.label, color: palette.text, fontWeight: "700" },
      title: {
        ...typography.label,
        color: palette.text,
        marginTop: space.xs,
        fontWeight: "600",
      },
      body: {
        ...typography.bodySm,
        color: palette.textSecondary,
        marginTop: space.xs,
        lineHeight: 20,
      },
      muted: {
        ...typography.caption,
        color: palette.textMuted,
        marginTop: space.xs,
        fontStyle: "italic",
      },
      replyBox: {
        marginTop: space.sm,
        padding: space.sm,
        borderRadius: 10,
        backgroundColor: palette.surface,
        gap: space.xs,
      },
      replyInput: {
        ...typography.bodySm,
        color: palette.text,
        minHeight: 72,
        textAlignVertical: "top",
        borderWidth: 1,
        borderColor: palette.borderSubtle,
        borderRadius: 8,
        padding: space.sm,
      },
      replyActions: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: space.md },
      replyLink: { ...typography.label, color: palette.primary, fontWeight: "700" },
    })
  );
}
