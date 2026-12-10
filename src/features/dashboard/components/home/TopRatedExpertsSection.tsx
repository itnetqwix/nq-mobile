import { useQuery } from "@tanstack/react-query";
import React, { useMemo } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { CoachCarouselSkeleton, EmptyState } from "../../../../components/ui";
import {
  compareTrainersByMostLiked,
  getTrainerAvgRating,
  getTrainerId,
  getTrainerName,
  getTrainerReviewCount,
  pickMostLikedTrainerIds,
} from "../../../bookexpert/lib/trainerUtils";
import { fetchTrainersWithSlots } from "../../../home/api/homeApi";
import { trainerListItemKey } from "../../../../lib/lists/trainerListUtils";
import { queryKeys } from "../../../../lib/queryKeys";
import { resolveTraineeTimeZone } from "../../../../lib/user/resolveTraineeTimeZone";
import { space, typography, useThemeColors, useThemedStyles } from "../../../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useAuth } from "../../../auth/context/AuthContext";
import { TRAINEE_COACH_PREVIEW_COUNT } from "../../lib/traineeDiscoverConstants";
import { useTrainerOnlineLookup } from "../../hooks/useTrainerOnlineLookup";
import { DashboardPersonTile, PERSON_TILE_HEIGHT } from "../shared/DashboardPersonTile";
import { Icon } from "@/components/ui";
import { useBlockedIdSet } from "../../../safety/blockContact";

const PREVIEW_COUNT = Math.max(10, Math.min(12, TRAINEE_COACH_PREVIEW_COUNT));
/** How many of the strip get the Most liked badge. */
const MOST_LIKED_BADGE_COUNT = 3;

type Props = {
  onSelectTrainer: (trainer: Record<string, unknown>) => void;
  onViewAll?: () => void;
};

/** Single home strip: most liked experts (avg + review volume) + arrow → Book now. */
export function TopRatedExpertsSection({ onSelectTrainer, onViewAll }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const { user } = useAuth();
  const traineeTz = resolveTraineeTimeZone(user);
  const { isTrainerOnline } = useTrainerOnlineLookup();

  const blockedIds = useBlockedIdSet();
  const { data: allExperts = [], isLoading } = useQuery({
    queryKey: queryKeys.presence.topRatedExperts,
    queryFn: () =>
      fetchTrainersWithSlots({
        sortBy: "rating",
        page: 1,
        limit: 24,
        traineeTimeZone: traineeTz,
      }),
    staleTime: 120_000,
  });

  const experts = useMemo(() => {
    return allExperts
      .filter((e: any) => !blockedIds.has(String(e._id)))
      .sort((a, b) =>
        compareTrainersByMostLiked(a as Record<string, unknown>, b as Record<string, unknown>)
      )
      .slice(0, PREVIEW_COUNT);
  }, [allExperts, blockedIds]);

  const mostLikedIds = useMemo(
    () =>
      pickMostLikedTrainerIds(
        experts as Array<Record<string, unknown>>,
        MOST_LIKED_BADGE_COUNT
      ),
    [experts]
  );

  if (isLoading) {
    return (
      <View style={styles.wrap}>
        <CoachCarouselSkeleton count={4} variant="pastBooked" showHeader />
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <Icon name="ribbon-outline" size={15} color={c.brandNavy} />
        <Text style={styles.title}>
          {t("traineeDiscover.expertsTitle", { defaultValue: "Experts" })}
        </Text>
      </View>
      {!experts.length ? (
        <EmptyState
          icon="people-outline"
          title={t("traineeDiscover.expertsEmptyTitle", { defaultValue: "No experts yet" })}
          description={t("traineeDiscover.expertsEmptyBody", {
            defaultValue: "Check back soon, or try a different sport category.",
          })}
        />
      ) : (
      <ScrollView
        horizontal
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.strip}
      >
        {experts.map((item, i) => {
          const row = item as Record<string, unknown>;
          const id = getTrainerId(row);
          const rating = getTrainerAvgRating(row);
          const reviews = getTrainerReviewCount(row);
          const online = id ? isTrainerOnline(id) : false;
          return (
            <DashboardPersonTile
              key={trainerListItemKey(row, i, "top-expert-")}
              name={getTrainerName(row)}
              avatar={row.profile_picture as string | undefined}
              onPress={() => onSelectTrainer(row)}
              useHomeAvatar
              onlineStatus={online ? "online" : undefined}
              rating={rating}
              reviewCount={reviews}
              mostLiked={id ? mostLikedIds.has(id) : false}
            />
          );
        })}
        {onViewAll ? (
          <Pressable
            style={({ pressed }) => [styles.viewAllBtn, pressed && { opacity: 0.8 }]}
            onPress={onViewAll}
            accessibilityRole="button"
            accessibilityLabel={t("traineeDiscover.expertsViewAll", { defaultValue: "View all" })}
            hitSlop={8}
          >
            <Icon name="chevron-forward" size={22} color={c.brandNavy} />
          </Pressable>
        ) : null}
      </ScrollView>
      )}
    </View>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      wrap: { marginBottom: 2 },
      headerRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.xs,
        marginBottom: space.xs,
      },
      title: { ...typography.labelStrong, color: palette.text },
      strip: {
        gap: space.sm,
        paddingVertical: 2,
        paddingRight: space.sm,
        alignItems: "center",
      },
      viewAllBtn: {
        width: 32,
        height: PERSON_TILE_HEIGHT,
        alignItems: "center",
        justifyContent: "center",
      },
    })
  );
}
