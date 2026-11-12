import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Button, OnlinePulseBorder, Pill, PressableScale, VerifiedBadge } from "../../../components/ui";
import { layout, radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { ProfileAvatar } from "../../../components/ui/ProfileAvatar";
import {
  getTrainerAvgRating,
  getTrainerCategories,
  getTrainerCompletedSessionCount,
  getTrainerHourlyRate,
  getTrainerName,
  getTrainerNextSlots,
  getTrainerReviewCount,
  getTrainerTodaySlotsCount,
  isTrainerVerified,
} from "../lib/trainerUtils";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { FavoriteHeartButton } from "../../dashboard/components/trainee/FavoriteHeartButton";
import { FriendSocialStrip } from "../../dashboard/components/trainee/FriendSocialStrip";
import { getTrainerBookability } from "../../../lib/trainer/bookability";
import { Icon } from "@/components/ui";

export type TrainerBrowseCardProps = {
  trainer: Record<string, unknown>;
  onPress: (t: Record<string, unknown>) => void;
  onBook: (t: Record<string, unknown>) => void;
  onSchedule: (t: Record<string, unknown>) => void;
  highlightCategory?: string;
  compact?: boolean;
  isFavorite?: boolean;
  onToggleFavorite?: (trainer: Record<string, unknown>) => void;
  /** When provided, renders a small "compare" pin in the card corner. */
  isComparePinned?: boolean;
  onToggleCompare?: (trainer: Record<string, unknown>) => void;
  /**
   * Most liked among the current list (avg rating + review volume).
   * When omitted, falls back to a simple avg≥4.5 heuristic.
   */
  isMostLiked?: boolean;
};

export function TrainerBrowseCard({
  trainer,
  onPress,
  onBook,
  onSchedule,
  highlightCategory,
  compact,
  isFavorite,
  onToggleFavorite,
  isComparePinned,
  onToggleCompare,
  isMostLiked,
}: TrainerBrowseCardProps) {
  const { t } = useAppTranslation();
  const themeColors = useThemeColors();
  const styles = useCardStyles();
  const name = getTrainerName(trainer);
  const showOnline = !!(trainer as { is_online?: boolean })?.is_online;
  const cats = getTrainerCategories(trainer);
  const categoryLabel =
    highlightCategory ||
    cats.slice(0, 2).join(" • ") ||
    "";
  const rating = getTrainerAvgRating(trainer);
  const reviewCount = getTrainerReviewCount(trainer);
  const completedCount = getTrainerCompletedSessionCount(trainer);
  const verified = isTrainerVerified(trainer);
  const hourly = getTrainerHourlyRate(trainer);
  const instantReady = React.useMemo(
    () => getTrainerBookability(trainer, { requireAvailability: false }),
    [trainer]
  );
  const scheduledReady = React.useMemo(
    () => getTrainerBookability(trainer),
    [trainer]
  );
  const canBookInstant = instantReady.ok;
  const canBookScheduled = scheduledReady.ok;
  const showInstantCta = showOnline && canBookInstant;
  const showScheduleCta = canBookScheduled;
  const todaySlotsCount = getTrainerTodaySlotsCount(trainer);
  const nextSlots = React.useMemo(() => getTrainerNextSlots(trainer, 2), [trainer]);
  const showMostLiked =
    isMostLiked ?? false;

  const metaBits: string[] = [];
  if (completedCount > 0) metaBits.push(t("traineeDiscover.sessionsCompleted", { count: completedCount }));
  const noSlotsToday = !compact && todaySlotsCount === 0 && nextSlots.length === 0;

  return (
    <OnlinePulseBorder active={showOnline && !compact} borderRadius={radii.lg}>
      <View
        style={[
          styles.card,
          compact && styles.cardCompact,
          showOnline && !compact && styles.cardOnlineBorderless,
          showOnline && compact && styles.cardOnline,
        ]}
      >
        <PressableScale
          pressedScale={0.985}
          onPress={() => onPress(trainer)}
          accessibilityRole="button"
          accessibilityLabel={t("bookExpert.viewProfileA11y", { name })}
        >
          <View style={styles.headerRow}>
            <View>
              <ProfileAvatar user={trainer as Record<string, unknown>} name={name} size={compact ? 44 : 56} />
              <View
                style={[styles.statusDot, showOnline ? styles.statusDotOnline : styles.statusDotOffline]}
                accessibilityLabel={t(showOnline ? "traineeDiscover.liveNow" : "traineeDiscover.offline")}
              />
            </View>

            <View style={styles.info}>
              <View style={styles.titleRow}>
                <Text style={styles.name} numberOfLines={1}>
                  {name}
                </Text>
                {verified ? <VerifiedBadge size={16} tint={themeColors.success} /> : null}
                <FriendSocialStrip trainer={trainer} style={styles.friends} />
              </View>

              {!!categoryLabel && (
                <Text style={styles.category} numberOfLines={1}>
                  {categoryLabel}
                </Text>
              )}

              <View style={styles.metaRow}>
                {rating != null ? (
                  <View style={styles.ratingChip}>
                    <Icon name="star" size={14} color={themeColors.warning} />
                    <Text style={styles.ratingValue}>{rating.toFixed(1)}</Text>
                    {reviewCount > 0 ? (
                      <Text style={styles.metaMuted}>({reviewCount})</Text>
                    ) : null}
                  </View>
                ) : null}
                {metaBits.map((b) => (
                  <Text key={b} style={styles.metaMuted} numberOfLines={1}>
                    {b}
                  </Text>
                ))}
              </View>

              {hourly != null ? (
                <Text style={styles.rate} numberOfLines={1}>
                  {t("traineeDiscover.fromRate", { rate: hourly.toFixed(0) })}
                </Text>
              ) : null}
            </View>

            {onToggleCompare && !compact ? (
              <Pressable
                onPress={() => onToggleCompare(trainer)}
                style={({ pressed }) => [
                  styles.compareBtn,
                  isComparePinned && styles.compareBtnActive,
                  pressed && { opacity: 0.8 },
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected: !!isComparePinned }}
                accessibilityLabel={t(
                  isComparePinned ? "bookExpert.compareRemoveA11y" : "bookExpert.compareAddA11y",
                  { name }
                )}
                hitSlop={space.xs}
              >
                <Icon
                  name={isComparePinned ? "checkmark" : "git-compare-outline"}
                  size={18}
                  color={isComparePinned ? themeColors.brandTextOn : themeColors.brandNavy}
                />
              </Pressable>
            ) : null}
          </View>

          {showMostLiked ? (
            <View style={styles.badgeRow}>
              <Pill label={t("traineeDiscover.mostLiked")} tone="danger" icon="heart" />
            </View>
          ) : null}
        </PressableScale>

        {!compact && showScheduleCta && nextSlots.length > 0 ? (
          <View style={styles.slotsRow}>
            <Text style={styles.slotsLabel}>{t("bookExpert.todayOpenLabel")}</Text>
            {nextSlots.map((slot) => (
              <PressableScale
                key={slot.iso || `${slot.label}-${slot.time}`}
                onPress={() => onSchedule(trainer)}
                style={styles.slotChip}
                pressedScale={0.94}
                hitSlop={space.xs}
                accessibilityRole="button"
                accessibilityLabel={t("bookExpert.bookSlotA11y", { day: slot.label, time: slot.time })}
              >
                <Text style={styles.slotChipText}>
                  {slot.label} · {slot.time}
                </Text>
              </PressableScale>
            ))}
          </View>
        ) : noSlotsToday && showScheduleCta ? (
          <Pressable onPress={() => onSchedule(trainer)} accessibilityRole="button" style={styles.slotsRow}>
            <Text style={styles.noSlots}>{t("bookExpert.noSlotsTodaySeeCalendar")}</Text>
          </Pressable>
        ) : null}

        <View style={styles.footer}>
          {onToggleFavorite ? (
            <View style={styles.heartWrap}>
              <FavoriteHeartButton
                compact
                active={!!isFavorite}
                onPress={() => onToggleFavorite(trainer)}
                accessibilityLabel={t("traineeDiscover.favoriteA11y", { name })}
              />
            </View>
          ) : null}
          {showInstantCta ? (
          <Button
            label={t("bookExpert.instant")}
            leftIcon="flash"
            variant="primary"
            fullWidth={false}
            style={styles.cta}
            onPress={() => onBook(trainer)}
          />
          ) : null}
          {showScheduleCta ? (
          <Button
            testID="book-expert-schedule"
            label={t("traineeDiscover.bookSession")}
            leftIcon="calendar-outline"
            variant="secondary"
            fullWidth={false}
            style={styles.cta}
            onPress={() => onSchedule(trainer)}
          />
          ) : null}
        </View>

        {!canBookInstant && !compact ? (
          <View style={styles.notBookableRow}>
            <Icon name="information-circle-outline" size={14} color={themeColors.textMuted} />
            <Text style={styles.notBookableText} numberOfLines={2}>
              {instantReady.message}
            </Text>
          </View>
        ) : null}
      </View>
    </OnlinePulseBorder>
  );
}

function useCardStyles() {
  return useThemedStyles((colors) =>
    StyleSheet.create({
      card: {
        backgroundColor: colors.surfaceElevated,
        borderRadius: radii.lg,
        padding: space.md,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
        gap: space.smd,
      },
      cardCompact: { padding: space.smd, gap: space.sm },
      cardOnlineBorderless: { borderWidth: 0 },
      cardOnline: { borderWidth: 2, borderColor: colors.success },

      headerRow: { flexDirection: "row", alignItems: "flex-start", gap: space.smd },
      statusDot: {
        position: "absolute",
        right: 0,
        bottom: 0,
        width: 14,
        height: 14,
        borderRadius: radii.pill,
        borderWidth: 2,
        borderColor: colors.surfaceElevated,
      },
      statusDotOnline: { backgroundColor: colors.success },
      statusDotOffline: { backgroundColor: colors.textMuted },

      info: { flex: 1, minWidth: 0, gap: space.xxs },
      titleRow: { flexDirection: "row", alignItems: "center", gap: space.xs },
      name: { ...typography.titleSm, color: colors.textHeading, flexShrink: 1 },
      friends: { marginTop: 0, flexShrink: 0 },
      category: { ...typography.caption, color: colors.textMuted },
      metaRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: space.sm, marginTop: space.xs },
      ratingChip: { flexDirection: "row", alignItems: "center", gap: space.xs },
      ratingValue: { ...typography.captionStrong, color: colors.text },
      metaMuted: { ...typography.caption, color: colors.textMuted },
      rate: { ...typography.captionStrong, color: colors.brandNavy, marginTop: space.xs },

      compareBtn: {
        width: layout.minTapTarget - space.sm,
        height: layout.minTapTarget - space.sm,
        borderRadius: radii.pill,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
        backgroundColor: colors.surface,
        alignItems: "center",
        justifyContent: "center",
      },
      compareBtnActive: { backgroundColor: colors.brandNavy, borderColor: colors.brandNavy },
      badgeRow: { flexDirection: "row", marginTop: space.sm },

      slotsRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: space.sm },
      slotsLabel: { ...typography.captionStrong, color: colors.textMuted },
      slotChip: {
        paddingHorizontal: space.smd,
        paddingVertical: space.xs + space.xxs,
        borderRadius: radii.pill,
        backgroundColor: colors.brandAccentSubtle,
      },
      slotChipText: { ...typography.captionStrong, color: colors.brandNavy },
      noSlots: { ...typography.caption, color: colors.textMuted, textDecorationLine: "underline" },

      footer: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        paddingTop: space.smd,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: colors.borderSubtle,
      },
      heartWrap: { minWidth: layout.minTapTarget, minHeight: layout.minTapTarget, alignItems: "center", justifyContent: "center" },
      cta: { flex: 1, minWidth: 0 },
      notBookableRow: { flexDirection: "row", alignItems: "center", gap: space.xs },
      notBookableText: { ...typography.caption, color: colors.textMuted, flex: 1 },
    })
  );
}
