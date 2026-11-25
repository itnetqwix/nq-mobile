import React from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Sheet } from "../../../../components/ui";
import { queryKeys } from "../../../../lib/queryKeys";
import { space, typography, useThemeColors, useThemedStyles } from "../../../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { promptReport } from "../../../safety/promptReport";
import { fetchMyTrainerStats } from "../../../home/api/homeApi";
import { mapTrainerStatsReviews } from "../../lib/mapTrainerStatsReviews";
import { Icon } from "@/components/ui";
import { ReviewCard } from "../../../reviews/ReviewCard";
import { RatingSummary } from "../../../reviews/RatingSummary";

type Props = {
  visible: boolean;
  onClose: () => void;
};

export function TrainerReviewsSheet({ visible, onClose }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();

  const q = useQuery({
    queryKey: queryKeys.trainer.myStats,
    queryFn: fetchMyTrainerStats,
    enabled: visible,
    staleTime: 30_000,
  });

  const reviews = mapTrainerStatsReviews(q.data?.reviews);
  const avg = q.data?.avgRating;
  const count = q.data?.reviewCount ?? 0;

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      showClose
      fullHeight
      title={t("trainerDashboard.reviewsSheetTitle", { defaultValue: "Your reviews" })}
      description={
        count > 0 && avg != null
          ? t("trainerDashboard.reviewsSheetSubtitle", {
              defaultValue: "{{rating}} average · {{count}} reviews from enthusiasts",
              rating: avg.toFixed(1),
              count,
            })
          : t("trainerDashboard.noReviewsYet")
      }
    >
      {q.isLoading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={c.brandAccent} />
        </View>
      ) : reviews.length === 0 ? (
        <View style={styles.empty}>
          <Icon name="chatbubble-ellipses-outline" size={40} color={c.textMuted} />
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
          keyboardShouldPersistTaps="handled"
        >
          <RatingSummary average={avg} count={count} ratings={reviews.map((r) => r.sessionRating)} />
          {reviews.map((r) => (
            <ReviewCard
              key={r.id}
              name={r.traineeName}
              rating={r.sessionRating}
              title={r.title}
              remarks={r.remarks}
              updatedAt={r.updatedAt}
              onReport={
                r.traineeId
                  ? () =>
                      promptReport(t, {
                        userId: r.traineeId!,
                        userName: r.traineeName,
                        content: { type: "review", id: r.id },
                      })
                  : undefined
              }
            />
          ))}
        </ScrollView>
      )}
    </Sheet>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      centered: { paddingVertical: space.xl, alignItems: "center" },
      empty: {
        alignItems: "center",
        paddingVertical: space.xl,
        paddingHorizontal: space.lg,
        gap: space.md,
      },
      emptyText: {
        ...typography.bodyMd,
        color: palette.textMuted,
        textAlign: "center",
      },
      list: { paddingBottom: space.xl, gap: space.sm },
      card: {
        padding: space.md,
        borderRadius: 14,
        backgroundColor: palette.surfaceMuted,
        borderWidth: 1,
        borderColor: palette.borderSubtle,
      },
      cardTop: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: space.sm,
      },
      name: { ...typography.labelStrong, color: palette.text, flex: 1 },
      stars: { flexDirection: "row", alignItems: "center", gap: 4 },
      score: { ...typography.labelStrong, color: palette.text },
      title: {
        ...typography.label,
        color: palette.text,
        marginTop: space.xs,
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
    })
  );
}
