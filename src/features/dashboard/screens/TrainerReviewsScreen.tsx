import React, { useCallback, useMemo, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import {
  AppText,
  Button,
  EmptyState,
  Header,
  Pill,
  ScreenContainer,
  SegmentedControl,
} from "../../../components/ui";
import { NetQwixLoader } from "../../../components/brand/NetQwixLoader";
import { queryKeys } from "../../../lib/queryKeys";
import { space, useThemeColors, useThemedStyles } from "../../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { promptReport } from "../../safety/promptReport";
import { fetchMyTrainerStats } from "../../home/api/homeApi";
import { mapTrainerStatsReviews } from "../lib/mapTrainerStatsReviews";
import type { TrainerReview } from "../../bookexpert/lib/trainerUtils";
import { ReviewReplyThread } from "../components/ReviewReplyThread";
import { ReviewCard } from "../../reviews/ReviewCard";
import { RatingSummary } from "../../reviews/RatingSummary";
import {
  applyReviewFilters,
  needsReply,
  reviewFilterCounts,
  type ReviewFilter,
} from "../../reviews/reviewFilters";

/**
 * Full-screen trainer reviews list. Not a sidebar item: opened from the
 * rating chip on the dashboard greeting card and from Insights.
 */
export function TrainerReviewsScreen() {
  const navigation = useNavigation();
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<ReviewFilter>("all");
  const [starFilter, setStarFilter] = useState<number | null>(null);
  const [composerId, setComposerId] = useState<string | null>(null);

  const q = useQuery({
    queryKey: queryKeys.trainer.myStats,
    queryFn: fetchMyTrainerStats,
    staleTime: 30_000,
  });

  const reviews = useMemo(() => mapTrainerStatsReviews(q.data?.reviews), [q.data?.reviews]);
  const avg = q.data?.avgRating;
  const count = q.data?.reviewCount ?? 0;
  const counts = useMemo(() => reviewFilterCounts(reviews), [reviews]);
  const visible = useMemo(
    () => applyReviewFilters(reviews, filter, starFilter),
    [reviews, filter, starFilter]
  );

  const clearFilters = useCallback(() => {
    setFilter("all");
    setStarFilter(null);
  }, []);

  const renderItem = useCallback(
    ({ item: r }: { item: TrainerReview }) => {
      const written = Boolean(r.title || r.remarks);
      const pending = needsReply(r);
      const composerOpen = composerId === r.id;
      return (
        <ReviewCard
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
          badge={
            pending ? (
              <Pill tone="warning" label={t("reviews.needsReply", { defaultValue: "Needs reply" })} />
            ) : null
          }
        >
          {written ? (
            <>
              {r.replies.length > 0 || composerOpen ? (
                <ReviewReplyThread
                  sessionId={r.id}
                  replies={r.replies}
                  viewerRole="trainer"
                  showComposer={composerOpen}
                  autoFocusComposer={composerOpen}
                  onPosted={() => {
                    setComposerId(null);
                    void qc.invalidateQueries({ queryKey: queryKeys.trainer.myStats });
                  }}
                />
              ) : null}
              {!composerOpen ? (
                <Button
                  label={
                    r.replies.length > 0
                      ? t("reviews.addReply", { defaultValue: "Add a reply" })
                      : t("reviews.reply", { defaultValue: "Reply" })
                  }
                  leftIcon="chatbubble-outline"
                  variant={pending ? "secondary" : "ghost"}
                  size="sm"
                  fullWidth={false}
                  onPress={() => setComposerId(r.id)}
                />
              ) : null}
            </>
          ) : null}
        </ReviewCard>
      );
    },
    [composerId, qc, t]
  );

  const subtitle =
    count > 0 && avg != null
      ? t("trainerDashboard.reviewsSheetSubtitle", {
          defaultValue: "{{rating}} average · {{count}} reviews from enthusiasts",
          rating: avg.toFixed(1),
          count,
        })
      : t("trainerDashboard.noReviewsYet");

  const header = (
    <Header
      title={t("trainerDashboard.reviewsSheetTitle", { defaultValue: "Your reviews" })}
      subtitle={subtitle}
      onBack={() => navigation.goBack()}
    />
  );

  if (q.isLoading) {
    return (
      <ScreenContainer scroll={false}>
        {header}
        <View style={styles.centered}>
          <NetQwixLoader variant="inline" size="md" motion="quick" message={t("common.loading", { defaultValue: "Loading…" })} />
        </View>
      </ScreenContainer>
    );
  }

  if (q.isError && reviews.length === 0) {
    return (
      <ScreenContainer scroll={false}>
        {header}
        <EmptyState
          icon="cloud-offline-outline"
          title={t("reviews.errorTitle", { defaultValue: "Couldn't load your reviews" })}
          description={t("reviews.errorBody", { defaultValue: "Check your connection and try again." })}
          actionLabel={t("common.retry", { defaultValue: "Retry" })}
          onAction={() => void q.refetch()}
        />
      </ScreenContainer>
    );
  }

  if (reviews.length === 0) {
    return (
      <ScreenContainer scroll={false}>
        {header}
        <EmptyState
          icon="chatbubble-ellipses-outline"
          title={t("trainerDashboard.reviewsEmptyTitle", { defaultValue: "No reviews yet" })}
          description={t("trainerDashboard.reviewsEmpty", {
            defaultValue: "When enthusiasts rate a session, their stars and written feedback show up here.",
          })}
        />
      </ScreenContainer>
    );
  }

  const filtersActive = filter !== "all" || starFilter != null;

  return (
    <ScreenContainer scroll={false}>
      {header}
      <FlatList
        data={visible}
        keyExtractor={(r) => r.id}
        renderItem={renderItem}
        ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        refreshControl={
          <RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.brand} />
        }
        ListHeaderComponent={
          <View style={styles.top}>
            <RatingSummary
              average={avg}
              count={count}
              ratings={reviews.map((r) => r.sessionRating)}
              selectedStar={starFilter}
              onSelectStar={setStarFilter}
            />
            <SegmentedControl
              scrollable
              compact
              value={filter}
              onChange={setFilter}
              options={[
                { key: "all", label: t("reviews.filter.all", { defaultValue: "All" }), badge: counts.all },
                { key: "needsReply", label: t("reviews.filter.needsReply", { defaultValue: "Needs reply" }), badge: counts.needsReply },
                { key: "positive", label: t("reviews.filter.positive", { defaultValue: "4–5 stars" }), badge: counts.positive },
                { key: "critical", label: t("reviews.filter.critical", { defaultValue: "1–3 stars" }), badge: counts.critical },
              ]}
            />
            {starFilter != null ? (
              <View style={styles.activeRow}>
                <AppText variant="caption" tone="muted" style={{ flex: 1 }}>
                  {t("reviews.showingStar", {
                    defaultValue: "Showing {{star}}-star reviews",
                    star: starFilter,
                  })}
                </AppText>
                <Button
                  label={t("reviews.clearFilter", { defaultValue: "Clear" })}
                  variant="link"
                  size="sm"
                  fullWidth={false}
                  onPress={() => setStarFilter(null)}
                />
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            icon="search-outline"
            title={t("reviews.emptyFilteredTitle", { defaultValue: "No reviews match" })}
            description={t("reviews.emptyFilteredBody", {
              defaultValue: "Try a different filter to see more of your reviews.",
            })}
            actionLabel={filtersActive ? t("reviews.clearFilters", { defaultValue: "Clear filters" }) : undefined}
            onAction={filtersActive ? clearFilters : undefined}
          />
        }
      />
    </ScreenContainer>
  );
}

function useStyles() {
  return useThemedStyles(() =>
    StyleSheet.create({
      centered: { flex: 1, alignItems: "center", justifyContent: "center" },
      list: { paddingTop: space.sm, paddingBottom: space.xxl },
      top: { gap: space.sm, marginBottom: space.md },
      activeRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
    })
  );
}
