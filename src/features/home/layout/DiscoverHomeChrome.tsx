import { useQuery } from "@tanstack/react-query";
import React from "react";
import { Pressable, StyleSheet, Text, View, Platform } from "react-native";
import Animated, { interpolateColor, useAnimatedStyle } from "react-native-reanimated";
import { Skeleton } from "../../../components/ui";
import { AccountType, type AccountTypeValue } from "../../../constants/accountType";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { queryKeys } from "../../../lib/queryKeys";
import { useCompactA11yGuard } from "../../../lib/layout";
import { radii, space, useScaledTypography, useThemeColors, useThemedStyles } from "../../../theme";
import { fetchMyTrainerStats } from "../../home/api/homeApi";
import { HomeUserAvatar } from "../../dashboard/components/home/HomeUserAvatar";
import { PresenceWave, usePresenceProgress } from "../../dashboard/components/trainer/PresenceWave";
import { TrainerOnlineToggle } from "../../dashboard/components/TrainerOnlineToggle";
import {
  HomeCategoryChipsRow,
  type HomeCategoryChip,
} from "../components/HomeCategoryChipsRow";
import { HomeStickySearchBar } from "../components/HomeStickySearchBar";
import type { VoiceInputState } from "../../ai/useVoiceInput";
import { useMarketplaceTopPadding } from "./marketplaceLayout";
import { Icon } from "@/components/ui";

const PROFILE_AVATAR_SIZE = 88;

type Props = {
  /** @deprecated Use profileName in the profile band. Kept for callers that still pass it. */
  headline?: string;
  subline?: string;
  profilePicture?: string;
  profileName?: string;
  role?: AccountTypeValue | "trainer" | "trainee" | "guest";
  onPressHourlyRate?: () => void;
  user?: Record<string, unknown> | null;
  onPressProfile?: () => void;
  onPressReviews?: () => void;
  searchValue?: string;
  onSearchChange?: (text: string) => void;
  onOpenFilters?: () => void;
  activeFilterCount?: number;
  categoryChips?: HomeCategoryChip[];
  selectedCategoryId?: string | null;
  onSelectCategory?: (id: string | null) => void;
  compactTop?: boolean;
  showSearch?: boolean;
  trailing?: React.ReactNode;
  walletBalanceLabel?: string;
  onOpenWallet?: () => void;
  pointsLabel?: string;
  onOpenPoints?: () => void;
  voiceState?: VoiceInputState;
  onVoicePress?: () => void;
  showAsOnline?: boolean;
  onAvailabilityToggle?: (next: boolean) => Promise<boolean | void>;
  /** When true, blocks turning online (offline still allowed). */
  availabilityToggleDisabled?: boolean;
};

function formatHourlyRate(user: Record<string, unknown> | null | undefined): string | null {
  if (!user) return null;
  const extra = user.extraInfo;
  let raw: unknown = user.hourly_rate;
  if (extra && typeof extra === "object") {
    const rate = (extra as Record<string, unknown>).hourly_rate;
    if (rate != null && rate !== "") raw = rate;
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n % 1 === 0 ? String(Math.round(n)) : n.toFixed(2);
}

function RoleBadge({ label }: { label: string }) {
  const c = useThemeColors();
  const text = useScaledTypography();
  const badgeStyles = useBadgeStyles();
  return (
    <View style={[badgeStyles.chip, { backgroundColor: c.brandSubtle, borderColor: c.border }]}>
      <Text style={[badgeStyles.text, text.caption, { color: c.brandNavy }]}>{label}</Text>
    </View>
  );
}

function useBadgeStyles() {
  return useThemedStyles(() =>
    StyleSheet.create({
      chip: {
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: radii.pill,
        borderWidth: 1,
      },
      text: { fontWeight: "700", fontSize: 11, letterSpacing: 0.2 },
    })
  );
}

function TrainerProfileMeta({
  user,
  onPressReviews,
  showAsOnline,
  onAvailabilityToggle,
  availabilityToggleDisabled,
  onPressHourlyRate,
}: {
  user?: Record<string, unknown> | null;
  onPressReviews?: () => void;
  showAsOnline?: boolean;
  onAvailabilityToggle?: (next: boolean) => Promise<boolean | void>;
  availabilityToggleDisabled?: boolean;
  onPressHourlyRate?: () => void;
}) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const text = useScaledTypography();
  const styles = useMetaStyles();
  const hourly = formatHourlyRate(user);

  const q = useQuery({
    queryKey: queryKeys.trainer.myStats,
    queryFn: fetchMyTrainerStats,
    staleTime: 60_000,
  });

  const avg = q.data?.avgRating;
  const count = q.data?.reviewCount ?? 0;
  const hasRating = avg != null && avg > 0 && count > 0;

  if (q.isLoading) {
    return (
      <View style={styles.row}>
        <Skeleton width={140} height={36} radius={radii.pill} />
        <Skeleton width={72} height={36} radius={radii.pill} />
      </View>
    );
  }

  const ratingBody = (
    <>
      <Icon name="star" size={15} color={c.warning} />
      <Text style={[styles.ratingValue, text.caption, { color: c.text }]}>
        {hasRating ? avg!.toFixed(1) : "—"}
      </Text>
      <Text style={[styles.ratingMeta, text.caption, { color: c.textMuted }]} numberOfLines={1}>
        {count > 0
          ? t("traineeDiscover.reviewCount", { count })
          : t("trainerDashboard.noReviewsYet")}
      </Text>
      {onPressReviews ? (
        <Icon name="chevron-forward" size={14} color={c.textMuted} />
      ) : null}
    </>
  );

  return (
    <View style={styles.row}>
      {onPressReviews ? (
        <Pressable
          onPress={onPressReviews}
          style={({ pressed }) => [styles.pill, styles.ratingPill, pressed && { opacity: 0.88 }]}
          accessibilityRole="button"
          accessibilityLabel={
            hasRating
              ? t("trainerDashboard.openReviewsA11y", {
                  rating: avg!.toFixed(1),
                  count,
                })
              : t("trainerDashboard.noReviewsYet")
          }
        >
          {ratingBody}
        </Pressable>
      ) : (
        <View style={[styles.pill, styles.ratingPill]}>{ratingBody}</View>
      )}
      {hourly ? (
        <Pressable
          onPress={onPressHourlyRate}
          style={({ pressed }) => [styles.pill, styles.ratePill, { borderColor: c.border }, pressed && { opacity: 0.82 }]}
          accessibilityRole="button"
        >
          <Icon name="cash-outline" size={14} color={c.brandNavy} />
          <Text style={[styles.rateValue, text.caption, { color: c.brandNavy }]}>
            {t("discoverHome.sessionRate", { rate: hourly, defaultValue: "${{rate}}/hr" })}
          </Text>
        </Pressable>
      ) : (
        <Pressable
          onPress={onPressHourlyRate}
          style={({ pressed }) => [styles.pill, styles.ratePillMuted, { borderColor: c.border }, pressed && { opacity: 0.82 }]}
          accessibilityRole="button"
        >
          <Text style={[styles.rateHint, text.caption, { color: c.textMuted }]}>
            {t("discoverHome.setHourlyRate", { defaultValue: "Set your hourly rate" })}
          </Text>
        </Pressable>
      )}
      {onAvailabilityToggle != null ? (
        <TrainerOnlineToggle
          compact
          value={showAsOnline ?? false}
          disabled={availabilityToggleDisabled}
          onToggle={onAvailabilityToggle}
        />
      ) : null}
    </View>
  );
}

function TraineeProfileMeta({
  subline,
  walletBalanceLabel,
  onOpenWallet,
  pointsLabel,
  onOpenPoints,
}: {
  subline?: string;
  walletBalanceLabel?: string;
  onOpenWallet?: () => void;
  pointsLabel?: string;
  onOpenPoints?: () => void;
}) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const text = useScaledTypography();
  const styles = useMetaStyles();

  return (
    <View style={styles.row}>
      {subline ? (
        <View style={[styles.pill, styles.sublinePill, { borderColor: c.border }]}>
          <Text style={[styles.sublineText, text.caption, { color: c.textSecondary }]} numberOfLines={1}>
            {subline}
          </Text>
        </View>
      ) : null}
      {walletBalanceLabel && onOpenWallet ? (
        <Pressable
          onPress={onOpenWallet}
          style={({ pressed }) => [styles.pill, styles.walletPill, pressed && { opacity: 0.88 }]}
          accessibilityRole="button"
          accessibilityLabel={t("traineeDiscover.walletA11y")}
        >
          <Icon name="wallet-outline" size={14} color={c.brandNavy} />
          <Text style={[styles.walletValue, text.caption, { color: c.brandNavy }]} numberOfLines={1}>
            {walletBalanceLabel}
          </Text>
          <Icon name="chevron-forward" size={14} color={c.brandNavy} />
        </Pressable>
      ) : null}
      {pointsLabel && onOpenPoints ? (
        <Pressable
          onPress={onOpenPoints}
          style={({ pressed }) => [styles.pill, styles.walletPill, pressed && { opacity: 0.88 }]}
          accessibilityRole="button"
          accessibilityLabel={t("points.chipA11y", { defaultValue: "Open your points" })}
        >
          <Icon name="star" size={14} color={c.brandNavy} />
          <Text style={[styles.walletValue, text.caption, { color: c.brandNavy }]} numberOfLines={1}>
            {pointsLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function useMetaStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      row: {
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: space.xs,
        marginTop: space.xs,
      },
      pill: {
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: radii.pill,
        borderWidth: 1,
        maxWidth: "100%",
      },
      ratingPill: {
        backgroundColor: palette.surfaceElevated,
        borderColor: palette.borderSubtle,
        flexShrink: 1,
      },
      ratePill: {
        backgroundColor: palette.brandSubtle,
      },
      ratePillMuted: {
        backgroundColor: palette.surfaceElevated,
      },
      rateValue: { fontWeight: "800" },
      rateHint: { fontWeight: "600" },
      ratingValue: { fontWeight: "800" },
      ratingMeta: { fontWeight: "500", flexShrink: 1 },
      sublinePill: {
        backgroundColor: palette.surfaceElevated,
        flexShrink: 1,
      },
      sublineText: { fontWeight: "600" },
      walletPill: {
        backgroundColor: palette.brandSubtle,
        borderColor: palette.brandSubtle,
      },
      walletValue: { fontWeight: "800", flexShrink: 1 },
    })
  );
}

function useChromeStyles() {
  const c = useThemeColors();
  return useThemedStyles((palette) =>
    StyleSheet.create({
      band: {
        marginBottom: space.xs,
        paddingBottom: space.xs,
      },
      profileCard: {
        marginHorizontal: 0,
        marginBottom: space.xs,
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        backgroundColor: palette.surfaceElevated,
        borderBottomLeftRadius: 16,
        borderBottomRightRadius: 16,
        borderBottomWidth: 1,
        borderBottomColor: palette.borderSubtle,
        overflow: "hidden",
      },
      // Trainer: no box or edge line, just the shade melting into the page below.
      profileCardShaded: {
        backgroundColor: palette.background,
        borderBottomWidth: 0,
        borderBottomLeftRadius: 0,
        borderBottomRightRadius: 0,
        paddingBottom: space.lg,
        marginBottom: 0,
      },
      topRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
      },
      avatarWrap: {
        position: "relative",
      },
      avatarRing: {
        padding: 3,
        borderRadius: radii.pill,
        borderWidth: 2,
        borderColor: c.brandAccent,
        backgroundColor: palette.surface,
      },
      statusDot: {
        position: "absolute",
        right: 2,
        bottom: 2,
        width: 18,
        height: 18,
        borderRadius: 9,
        borderWidth: 3,
        borderColor: palette.surfaceElevated,
      },
      profileCol: {
        flex: 1,
        minWidth: 0,
        justifyContent: "center",
      },
      greeting: {
        fontWeight: "600",
        marginBottom: 2,
      },
      nameRow: {
        flexDirection: "row",
        alignItems: "center",
        flexWrap: "wrap",
        gap: space.xs,
        minWidth: 0,
      },
      name: {
        flexShrink: 1,
        minWidth: 0,
        fontWeight: "800",
        letterSpacing: -0.35,
      },
      searchWrap: {
        paddingHorizontal: space.md,
        marginBottom: space.xs,
      },
      chipsWrap: {
        paddingHorizontal: space.md,
      },
    })
  );
}

/**
 * Marketplace header: profile band + search + category chips (scrolls with feed).
 */
export function DiscoverHomeChrome({
  subline,
  profilePicture,
  profileName,
  role,
  user,
  onPressProfile,
  onPressReviews,
  searchValue,
  onSearchChange,
  onOpenFilters,
  activeFilterCount,
  categoryChips,
  selectedCategoryId = null,
  onSelectCategory,
  compactTop = false,
  showSearch = true,
  trailing,
  walletBalanceLabel,
  onOpenWallet,
  pointsLabel,
  onOpenPoints,
  voiceState,
  onVoicePress,
  showAsOnline,
  onAvailabilityToggle,
  availabilityToggleDisabled,
  onPressHourlyRate,
}: Props) {
  const c = useThemeColors();
  const text = useScaledTypography();
  const styles = useChromeStyles();
  useCompactA11yGuard();
  const { t } = useAppTranslation();
  const topPadding = useMarketplaceTopPadding(compactTop);

  const isTrainer = role === AccountType.TRAINER || role === "trainer";
  const isGuest = role === "guest";

  const displayName = profileName?.trim() || t("dashboardHome.userDefault", { defaultValue: "Member" });

  // Trainers: the ring turns green with the box's water (see PresenceWave).
  const presence = usePresenceProgress(isTrainer && !!showAsOnline);
  const ringTint = useAnimatedStyle(() =>
    isTrainer
      ? { borderColor: interpolateColor(presence.value, [0, 1], [c.iconMuted, c.success]) }
      : {},
    [isTrainer, c]
  );

  const avatarNode = (
    <View style={styles.avatarWrap}>
      <Animated.View style={[styles.avatarRing, isTrainer && { borderWidth: 3 }, ringTint]}>
        <HomeUserAvatar uri={profilePicture} name={displayName} size={PROFILE_AVATAR_SIZE} />
      </Animated.View>
    </View>
  );

  const avatar = onPressProfile ? (
    <Pressable
      onPress={onPressProfile}
      accessibilityRole="button"
      accessibilityLabel={t("profile.changePhoto", { defaultValue: "Change photo" })}
    >
      {avatarNode}
    </Pressable>
  ) : (
    avatarNode
  );

  return (
    <View
      style={[
        styles.band,
        {
          backgroundColor: c.background,
          paddingTop: topPadding,
        },
      ]}
    >
      <View style={[styles.profileCard, isTrainer && styles.profileCardShaded]}>
        {isTrainer ? <PresenceWave online={!!showAsOnline} /> : null}
        <View style={styles.topRow}>
          {avatar}
          <View style={styles.profileCol}>
            <View style={styles.nameRow}>
              <Text
                style={[styles.name, text.titleLg, { color: c.text, flexShrink: 1 }]}
                numberOfLines={2}
                maxFontSizeMultiplier={1.35}
              >
                {displayName}
              </Text>
              {trailing}
            </View>
            {isTrainer ? (
              <TrainerProfileMeta
                user={user}
                onPressReviews={onPressReviews}
                showAsOnline={showAsOnline}
                onAvailabilityToggle={onAvailabilityToggle}
                availabilityToggleDisabled={availabilityToggleDisabled}
                onPressHourlyRate={onPressHourlyRate}
              />
            ) : (
              <TraineeProfileMeta
                subline={isGuest ? undefined : subline}
                walletBalanceLabel={isGuest ? undefined : walletBalanceLabel}
                onOpenWallet={isGuest ? undefined : onOpenWallet}
                pointsLabel={isGuest ? undefined : pointsLabel}
                onOpenPoints={isGuest ? undefined : onOpenPoints}
              />
            )}
          </View>
        </View>
      </View>

      {showSearch ? (
        <View style={styles.searchWrap}>
          <HomeStickySearchBar
            value={searchValue ?? ""}
            onChangeText={onSearchChange ?? (() => {})}
            onOpenFilters={onOpenFilters}
            activeFilterCount={activeFilterCount}
            embedded
            voiceState={voiceState}
            onVoicePress={onVoicePress}
          />
        </View>
      ) : null}

      {categoryChips && categoryChips.length > 0 && onSelectCategory ? (
        <View style={styles.chipsWrap}>
          <HomeCategoryChipsRow
            items={categoryChips}
            selectedId={selectedCategoryId ?? "__all__"}
            onSelect={(id) => {
              if (id === "__all__") onSelectCategory(null);
              else onSelectCategory(id);
            }}
          />
        </View>
      ) : null}
    </View>
  );
}
