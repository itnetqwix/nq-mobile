import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import Animated, { FadeInLeft, FadeOutLeft, LinearTransition } from "react-native-reanimated";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import { durations } from "../../../theme/motion";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import {
  Button,
  OnlinePulseBorder,
  PressableScale,
  ProfileAvatar,
  ProfileHeaderSkeleton,
  Skeleton,
  VerifiedBadge,
} from "../../../components/ui";
import { notify } from "../../../lib/ui/notify";
import { fetchTrainersWithSlots } from "../../home/api/homeApi";
import { fetchDayAvailability } from "../../scheduled-booking/scheduledBookingApi";
import { countOpenDaySlots } from "../../scheduled-booking/daySlotChips";
import { parseSlotTimeOnDate } from "../../scheduled-booking/timeSlotUtils";
import { queryKeys } from "../../../lib/queryKeys";
import { DateTime } from "luxon";
import { useOnlinePresence } from "../../socket/useOnlinePresence";
import { type AppColors, radii, space, typography, useThemeColors } from "../../../theme";
import {
  extractTrainerReviews,
  getTrainerAvgRating,
  getTrainerBio,
  getTrainerCategories,
  getTrainerCertificates,
  getTrainerCompletedSessionCount,
  getTrainerDegrees,
  getTrainerExtraSection,
  getTrainerFriendsWhoBooked,
  getTrainerFriendsWhoFavorited,
  getTrainerHourlyRate,
  getTrainerId,
  getTrainerName,
  getTrainerNextSlots,
  getTrainerReviewCount,
  getTrainerTodaySlotsCount,
  getTrainerWorkExperience,
  isTrainerVerified,
} from "../lib/trainerUtils";
import { useAuth } from "../../auth/context/AuthContext";
import { useGuestMode } from "../../auth/hooks/useGuestMode";
import { resolveTraineeTimeZone } from "../../../lib/user/resolveTraineeTimeZone";
import { pageSheetPaddingTop } from "../../../lib/ui/useOverlaySheetStyles";
import { useRequireAuth } from "../../auth/hooks/useRequireAuth";
import { useFavoriteTrainers } from "../../dashboard/hooks/useFavoriteTrainers";
import { FavoriteHeartButton } from "../../dashboard/components/trainee/FavoriteHeartButton";
import { FriendSocialStrip } from "../../dashboard/components/trainee/FriendSocialStrip";
import { PublicSocialLinksRow } from "../../../components/social/PublicSocialLinksRow";
import { getSocialLinksFromUser, hasPublicSocialLinks } from "../../../lib/social/socialLinks";
import { PeerConnectActions } from "./PeerConnectActions";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import {
  getTrainerBookability,
  trainerBookabilityChecklist,
  traineeBookabilityView,
} from "../../../lib/trainer/bookability";
import { trainerProfileViewerFlags } from "../../../lib/trainer/trainerProfileViewer";
import { Icon } from "@/components/ui";
import { CalendarDayIcon } from "../../../components/ui/CalendarDayIcon";
import { track } from "../../../lib/analytics";
import { TrainerPackagesSection } from "../../packages/TrainerPackagesSection";
import { FLAGS, useFeatureFlag } from "../../../lib/featureFlags";
import { WaitlistToggle } from "../../waitlist/WaitlistToggle";

type Props = {
  visible: boolean;
  trainer: Record<string, unknown> | null;
  onDismiss: () => void;
  onInstant: (trainer: Record<string, unknown>) => void;
  onSchedule: (trainer: Record<string, unknown>) => void;
};

function ProfileSection({
  title,
  children,
  styles,
}: {
  title: string;
  children: React.ReactNode;
  styles: ReturnType<typeof makeStyles>;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

export function TrainerProfileModal({
  visible,
  trainer,
  onDismiss,
  onInstant,
  onSchedule,
}: Props) {
  const { t } = useAppTranslation();
  const packagesOn = useFeatureFlag(FLAGS.lessonPackages);
  const themeColors = useThemeColors();
  const styles = useMemo(() => makeStyles(themeColors), [themeColors]);
  const insets = useSafeAreaInsets();
  const { isOnline } = useOnlinePresence();
  const { user, accountType } = useAuth();
  const isGuest = useGuestMode();
  const { requireAuth } = useRequireAuth();
  const { showBooking, showFavorite } = trainerProfileViewerFlags(
    isGuest ? null : accountType
  );
  // Guests keep favourite CTA (sign-up prompt); trainers never see it.
  const showFavoriteUi = showFavorite || isGuest;
  const traineeTimeZone = resolveTraineeTimeZone(user ?? undefined);
  const { isFavorite, toggleFavorite } = useFavoriteTrainers(
    !isGuest && showFavorite
  );
  const trainerId = getTrainerId(trainer);
  const currentUserId = String(
    (user as { _id?: string; id?: string } | null)?._id ??
      (user as { _id?: string; id?: string } | null)?.id ??
      ""
  );
  const isSelf =
    Boolean(trainerId) && Boolean(currentUserId) && trainerId === currentUserId;
  const showPeerConnect =
    !isGuest && !isSelf && Boolean(currentUserId) && Boolean(trainerId);

  useEffect(() => {
    if (!visible || !isSelf) return;
    Alert.alert(
      t("expertProfile.ownProfileTitle", { defaultValue: "Your profile" }),
      t("expertProfile.ownProfileBody", {
        defaultValue: "That’s you — edit your profile from Settings.",
      })
    );
    onDismiss();
  }, [visible, isSelf, onDismiss, t]);

  useEffect(() => {
    if (visible && trainerId && !isSelf) track("trainer_profile_viewed", { trainer_id: trainerId });
  }, [visible, trainerId, isSelf]);

  const { data: enriched, isLoading } = useQuery({
    queryKey: queryKeys.trainer.profileInZone(trainerId, traineeTimeZone),
    queryFn: async () => {
      if (!trainerId) return trainer;
      const rows = await fetchTrainersWithSlots({
        limit: 100,
        traineeTimeZone,
      });
      return rows.find((r) => String(r._id) === trainerId) ?? trainer;
    },
    enabled: visible && !!trainerId,
    staleTime: 60_000,
  });

  const todayIso = DateTime.now().setZone(traineeTimeZone).toISODate()!;
  const todayAvailabilityQuery = useQuery({
    queryKey: queryKeys.scheduled.checkSlot(trainerId ?? "", todayIso, traineeTimeZone),
    queryFn: () =>
      fetchDayAvailability({
        trainerId: trainerId!,
        bookedDateIso: todayIso,
        traineeTimeZone,
      }),
    enabled: visible && !!trainerId && showBooking,
    staleTime: 60_000,
  });

  const [showAllReviews, setShowAllReviews] = useState(false);
  const [footerHeight, setFooterHeight] = useState(0);
  const reduceMotion = useReduceMotion();
  // Card CTA position in scroll content: card y (in ScrollView) + CTA box (in card).
  const instantCardY = useRef(0);
  const instantCtaBottom = useRef(0);
  const [cardCtaScrolledPast, setCardCtaScrolledPast] = useState(false);
  useEffect(() => {
    if (!visible) setShowAllReviews(false);
    setCardCtaScrolledPast(false);
  }, [visible, trainerId]);

  const onProfileScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!instantCtaBottom.current) return;
    setCardCtaScrolledPast(
      e.nativeEvent.contentOffset.y > instantCardY.current + instantCtaBottom.current
    );
  };

  const data = (enriched ?? trainer) as Record<string, unknown> | null;
  const todayDaySlots = todayAvailabilityQuery.data?.daySlots ?? [];
  // Hooks must run before any early return (isSelf / missing data).
  const todayPreviewChips = useMemo(() => {
    if (!data) return [];
    if (!todayDaySlots.length) return getTrainerNextSlots(data, 3);
    const sorted = [...todayDaySlots]
      .filter((s) => s.status !== "past")
      .sort((a, b) => {
        const am = parseSlotTimeOnDate(todayIso, a.start, traineeTimeZone)?.toMillis() ?? 0;
        const bm = parseSlotTimeOnDate(todayIso, b.start, traineeTimeZone)?.toMillis() ?? 0;
        return am - bm;
      })
      .slice(0, 3);
    return sorted.map((s) => ({
      label: "Today",
      time: s.start,
      status: s.status,
      iso: parseSlotTimeOnDate(todayIso, s.start, traineeTimeZone)?.toISO() ?? undefined,
    }));
  }, [todayDaySlots, todayIso, traineeTimeZone, data]);

  // iOS silently drops a pageSheet presented while another is still dismissing, so the next
  // sheet opens from this Modal's onDismiss (fires once the dismiss animation has finished).
  // Declared above the early return: a hook after it changes the hook count when `trainer`
  // goes null -> set, which crashes the app ("Rendered more hooks than during the previous render").
  const pendingHandoffRef = useRef<(() => void) | null>(null);
  const runPendingHandoff = () => {
    const next = pendingHandoffRef.current;
    pendingHandoffRef.current = null;
    next?.();
  };
  const handoffToWizard = (openWizard: () => void) => {
    if (Platform.OS !== "ios") {
      onDismiss();
      openWizard();
      return;
    }
    pendingHandoffRef.current = openWizard;
    onDismiss();
    // Safety net in case onDismiss never fires (e.g. the sheet was already hidden).
    setTimeout(runPendingHandoff, 1200);
  };

  if (!data || isSelf) return null;

  const name = getTrainerName(data);
  const categories = getTrainerCategories(data);
  const hourly = getTrainerHourlyRate(data);
  const avgRating = getTrainerAvgRating(data);
  const reviewCount = getTrainerReviewCount(data);
  const completedCount = getTrainerCompletedSessionCount(data);
  const verified = isTrainerVerified(data);
  const bio = getTrainerBio(data);
  const reviews = extractTrainerReviews(data);
  const online = isOnline(trainerId) || !!(data as { is_online?: boolean })?.is_online;
  const bookabilityRaw = getTrainerBookability(data);
  const bookability = traineeBookabilityView(bookabilityRaw);
  const bookabilityItems = trainerBookabilityChecklist(bookability);
  const canBook = showBooking && bookabilityRaw.ok;
  // Never show wallet-PIN setup details to enthusiasts — treat as unavailable.
  const hideForMissingPin =
    bookabilityRaw.reasons.includes("missing_wallet_pin") ||
    (data as { wallet_pin_set?: boolean })?.wallet_pin_set === false;
  const teachingStyle = getTrainerExtraSection(data, "teaching_style");
  const credentials = getTrainerExtraSection(data, "credentials_and_affiliations");
  const curriculum = getTrainerExtraSection(data, "curriculum");
  const certificateRows = getTrainerCertificates(data);
  const workRows = getTrainerWorkExperience(data);
  const degreeRows = getTrainerDegrees(data);

  const showInstantCard = showBooking && online && canBook && !hideForMissingPin;
  const firstName = name.trim().split(/\s+/)[0] || name;
  // One instant CTA on screen: the footer's appears once the card's has scrolled away.
  const showFooterInstant = !showInstantCard || cardCtaScrolledPast;

  const showHeroActions =
    showPeerConnect ||
    hasPublicSocialLinks(getSocialLinksFromUser(data)) ||
    getTrainerFriendsWhoBooked(data).length > 0 ||
    getTrainerFriendsWhoFavorited(data).length > 0;

  const visibleReviews = showAllReviews ? reviews : reviews.slice(0, 5);
  const hiddenReviewCount = Math.max(0, reviews.length - 5);

  const todayOpenCount =
    todayDaySlots.length > 0
      ? countOpenDaySlots(todayDaySlots)
      : getTrainerTodaySlotsCount(data);

  const openSchedule = () => {
    if (hideForMissingPin) {
      notify.info("This expert isn’t available right now.");
      return;
    }
    if (!canBook) {
      notify.info(bookability.message);
      return;
    }
    requireAuth(() => handoffToWizard(() => onSchedule(data)), {
      intent: "book",
      messageKey: "guest.signInToBook",
      trainer: data,
      bookMode: "schedule",
    });
  };

  const openInstant = () => {
    if (!online) return;
    if (hideForMissingPin) {
      notify.info("This expert isn’t available right now.");
      return;
    }
    if (!canBook) {
      notify.info(bookability.message);
      return;
    }
    requireAuth(() => handoffToWizard(() => onInstant(data)), {
      intent: "book",
      messageKey: "guest.signInToBook",
      trainer: data,
      bookMode: "instant",
    });
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onDismiss}
      onDismiss={runPendingHandoff}
    >
      <View style={[styles.root, { paddingTop: pageSheetPaddingTop(insets) }]}>
        <View style={styles.header}>
          <Pressable onPress={onDismiss} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <Icon name="chevron-down" size={28} color={themeColors.text} />
          </Pressable>
          <Text style={styles.headerTitle}>{t("expertProfile.title")}</Text>
          {showFavoriteUi ? (
            <FavoriteHeartButton
              active={isGuest ? false : isFavorite(data)}
              onPress={() => {
                if (isGuest) {
                  requireAuth(undefined, {
                    intent: "favorite",
                    messageKey: "guest.signInToContinue",
                    screen: "SignUp",
                  });
                  return;
                }
                toggleFavorite(data);
              }}
              accessibilityLabel={t("traineeDiscover.favoriteA11y", { name })}
              size={24}
            />
          ) : (
            <View style={{ width: 24 }} />
          )}
        </View>

        {isLoading ? (
          <View style={styles.loading} accessibilityLabel={t("common.loading", { defaultValue: "Loading" })}>
            <ProfileHeaderSkeleton />
            <View style={styles.loadingSection}>
              <Skeleton width="45%" height={14} />
              <View style={styles.todaySlotsRow}>
                <Skeleton width={88} height={48} radius={radii.lg} />
                <Skeleton width={88} height={48} radius={radii.lg} />
                <Skeleton width={88} height={48} radius={radii.lg} />
              </View>
            </View>
            <View style={styles.loadingSection}>
              <Skeleton width="30%" height={14} />
              <Skeleton width="100%" height={12} />
              <Skeleton width="85%" height={12} />
              <Skeleton width="70%" height={12} />
            </View>
          </View>
        ) : (
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[
              styles.scrollContent,
              {
                paddingBottom: showBooking
                  ? (footerHeight || insets.bottom + 128) + space.md
                  : insets.bottom + 24,
              },
            ]}
            showsVerticalScrollIndicator={false}
            onScroll={showInstantCard ? onProfileScroll : undefined}
            scrollEventThrottle={32}
          >
            <View style={styles.heroCard}>
              <View style={styles.heroRow}>
                <OnlinePulseBorder active={online} borderRadius={radii.pill}>
                  <View style={styles.heroInner}>
                    <ProfileAvatar user={data} name={name} size={80} />
                  </View>
                </OnlinePulseBorder>

                <View style={styles.heroInfo}>
                  <View style={[styles.presencePill, online ? styles.presencePillLive : styles.presencePillOffline]}>
                    {online ? <View style={styles.liveDot} /> : null}
                    <Text style={[styles.presenceText, online ? styles.presenceTextLive : styles.presenceTextOffline]}>
                      {online ? t("expertProfile.onlineNow") : t("expertProfile.offline")}
                    </Text>
                  </View>

                  <View style={styles.nameRow}>
                    <Text style={styles.name} numberOfLines={2}>
                      {name}
                    </Text>
                    {verified ? (
                      <View style={styles.verifiedBadge}>
                        <VerifiedBadge size={14} tint={themeColors.success} />
                        <Text style={styles.verifiedText}>{t("traineeDiscover.verified")}</Text>
                      </View>
                    ) : null}
                  </View>

                  {categories.length > 0 ? (
                    <Text style={styles.categoryLine} numberOfLines={2}>
                      {categories.slice(0, 3).join(" · ")}
                    </Text>
                  ) : null}

                  <View style={styles.statsRow}>
                    {avgRating != null ? (
                      <View style={styles.statChip}>
                        <Icon name="star" size={13} color={themeColors.warning} />
                        <Text style={styles.statChipValue}>{avgRating.toFixed(1)}</Text>
                        <Text style={styles.statChipLabel}>
                          ({reviewCount || reviews.length})
                        </Text>
                      </View>
                    ) : null}
                    {hourly != null ? (
                      <View style={styles.statChip}>
                        <Icon name="videocam-outline" size={13} color={themeColors.brandNavy} />
                        <Text style={styles.statChipValue}>${hourly.toFixed(0)}</Text>
                        <Text style={styles.statChipLabel}>/hr</Text>
                      </View>
                    ) : (
                      <View style={styles.statChip}>
                        <Icon name="cash-outline" size={13} color={themeColors.textMuted} />
                        <Text style={[styles.statChipValue, { color: themeColors.textMuted }]}>—</Text>
                      </View>
                    )}
                    {completedCount > 0 ? (
                      <View style={styles.statChip}>
                        <Icon name="checkmark-circle-outline" size={13} color={themeColors.success} />
                        <Text style={styles.statChipValue}>{completedCount}</Text>
                        <Text style={styles.statChipLabel}>sessions</Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              </View>

              {showBooking && hideForMissingPin ? (
                <View
                  style={{
                    width: "100%",
                    borderRadius: radii.md,
                    borderWidth: 1,
                    borderColor: themeColors.warning + "55",
                    backgroundColor: themeColors.warning + "18",
                    padding: space.sm,
                  }}
                >
                  <Text style={[typography.caption, { color: themeColors.text, fontWeight: "700" }]}>
                    Not available right now
                  </Text>
                  <Text
                    style={[typography.caption, { color: themeColors.textSecondary, marginTop: 2 }]}
                  >
                    This expert isn’t available for booking at the moment.
                  </Text>
                </View>
              ) : showBooking && !canBook ? (
                <View
                  style={{
                    width: "100%",
                    borderRadius: radii.md,
                    borderWidth: 1,
                    borderColor: themeColors.warning + "55",
                    backgroundColor: themeColors.warning + "18",
                    padding: space.sm,
                  }}
                >
                  <Text style={[typography.caption, { color: themeColors.text, fontWeight: "700" }]}>
                    Not bookable yet
                  </Text>
                  {bookabilityItems.map((item) => (
                    <Text
                      key={item.reason}
                      style={[typography.caption, { color: themeColors.textSecondary, marginTop: 2 }]}
                    >
                      • {item.label}
                    </Text>
                  ))}
                </View>
              ) : null}

              {!showBooking ? (
                <Text
                  style={[
                    typography.caption,
                    { color: themeColors.textMuted },
                  ]}
                >
                  Peer view — booking is for enthusiasts. Connect below.
                </Text>
              ) : null}

              {showHeroActions ? (
                <View style={styles.heroActions}>
                  <PublicSocialLinksRow user={data} size="sm" style={styles.heroActionsItem} />
                  <FriendSocialStrip trainer={data} style={styles.heroActionsItem} />
                  {showPeerConnect && trainerId ? (
                    <View style={styles.heroActionsEnd}>
                      <PeerConnectActions
                        peerId={trainerId}
                        currentUserId={currentUserId}
                        enabled={showPeerConnect}
                      />
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>

            {showInstantCard ? (
              <View
                style={styles.instantCard}
                onLayout={(e: LayoutChangeEvent) => {
                  instantCardY.current = e.nativeEvent.layout.y;
                }}
              >
                <View style={styles.instantLivePill}>
                  <View style={styles.liveDot} />
                  <Text style={styles.instantLiveLabel}>
                    {t("expertProfile.instantCardLive", { name: firstName })}
                  </Text>
                </View>
                <View style={styles.instantCopy}>
                  <Text style={styles.instantTitle}>
                    {t("expertProfile.instantCardTitle", { name: firstName })}
                  </Text>
                  <Text style={styles.instantBody}>{t("expertProfile.instantCardBody")}</Text>
                </View>

                <View style={styles.instantSteps}>
                  <View style={styles.instantStepsTrack} />
                  {(
                    [
                      ["time-outline", t("expertProfile.instantStepPick")],
                      ["checkmark-circle-outline", t("expertProfile.instantStepAccept", { name: firstName })],
                      ["videocam-outline", t("expertProfile.instantStepLive")],
                    ] as const
                  ).map(([icon, label], i) => (
                    <View key={icon} style={styles.instantStep}>
                      <View style={styles.instantStepIcon}>
                        <Icon name={icon} size={18} color={themeColors.brandNavy} />
                        <View style={styles.instantStepBadge}>
                          <Text style={styles.instantStepBadgeText}>{i + 1}</Text>
                        </View>
                      </View>
                      <Text style={styles.instantStepText} numberOfLines={2}>
                        {label}
                      </Text>
                    </View>
                  ))}
                </View>

                <View
                  onLayout={(e: LayoutChangeEvent) => {
                    const { y, height } = e.nativeEvent.layout;
                    instantCtaBottom.current = y + height;
                  }}
                >
                  <Button
                    label={t("expertProfile.instantCardCta")}
                    leftIcon="flash"
                    size="lg"
                    onPress={openInstant}
                  />
                </View>
                <View style={styles.instantRefundRow}>
                  <Icon name="shield-checkmark-outline" size={14} color={themeColors.success} />
                  <Text style={styles.instantRefund}>
                    {t("expertProfile.instantCardRefund", { name: firstName })}
                  </Text>
                </View>
              </View>
            ) : null}

            {showBooking ? (
            <ProfileSection title={t("expertProfile.todayAvailability")} styles={styles}>
              {todayOpenCount != null && todayOpenCount > 0 ? (
                <>
                  <Text style={styles.bodyText}>
                    {t("expertProfile.slotsLeftToday", { count: todayOpenCount })}
                  </Text>
                  <View style={styles.todaySlotsRow}>
                    {todayPreviewChips.map((slot) => {
                      const statusKey =
                        slot.status === "yours"
                          ? "slotYours"
                          : slot.status === "held"
                            ? "slotHeld"
                            : slot.status === "buffer"
                              ? "slotUnavailable"
                              : slot.status === "booked"
                                ? "slotBooked"
                                : null;
                      const statusLabel = statusKey
                        ? t(`scheduledBooking.datetime.${statusKey}`)
                        : null;
                      const bookable = !slot.status || slot.status === "available";
                      return (
                        <PressableScale
                          pressedScale={0.94}
                          key={slot.iso ?? `${slot.time}-${slot.status ?? "open"}`}
                          style={[
                            styles.todaySlotChip,
                            !bookable && styles.todaySlotChipDisabled,
                          ]}
                          onPress={bookable ? openSchedule : undefined}
                          disabled={!bookable}
                          accessibilityRole="button"
                          accessibilityLabel={t("bookExpert.bookSlotA11y", {
                            day: slot.label,
                            time: slot.time,
                          })}
                        >
                          <Text style={styles.todaySlotDay}>{slot.label}</Text>
                          <Text style={styles.todaySlotTime}>{slot.time}</Text>
                          {statusLabel ? (
                            <Text
                              style={[
                                styles.todaySlotStatus,
                                slot.status === "yours" && styles.todaySlotStatusYours,
                              ]}
                            >
                              {statusLabel}
                            </Text>
                          ) : null}
                        </PressableScale>
                      );
                    })}
                  </View>
                  <Pressable onPress={openSchedule} style={styles.calendarLink} hitSlop={8}>
                    <Text style={styles.calendarLinkText}>{t("expertProfile.openFullCalendar")}</Text>
                    <Icon name="chevron-forward" size={14} color={themeColors.brandNavy} />
                  </Pressable>
                </>
              ) : todayPreviewChips.length > 0 ? (
                <>
                  <Text style={styles.bodyText}>{t("expertProfile.noSlotsToday")}</Text>
                  <View style={styles.todaySlotsRow}>
                    {todayPreviewChips.map((slot) => {
                      const statusKey =
                        slot.status === "yours"
                          ? "slotYours"
                          : slot.status === "held"
                            ? "slotHeld"
                            : slot.status === "buffer"
                              ? "slotUnavailable"
                              : "slotBooked";
                      return (
                        <View
                          key={slot.iso ?? `${slot.time}-${slot.status}`}
                          style={[styles.todaySlotChip, styles.todaySlotChipDisabled]}
                        >
                          <Text style={styles.todaySlotDay}>{slot.label}</Text>
                          <Text style={styles.todaySlotTime}>{slot.time}</Text>
                          <Text
                            style={[
                              styles.todaySlotStatus,
                              slot.status === "yours" && styles.todaySlotStatusYours,
                            ]}
                          >
                            {t(`scheduledBooking.datetime.${statusKey}`)}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                  <Pressable onPress={openSchedule} style={styles.calendarLink} hitSlop={8}>
                    <Text style={styles.calendarLinkText}>{t("expertProfile.openFullCalendar")}</Text>
                    <Icon name="chevron-forward" size={14} color={themeColors.brandNavy} />
                  </Pressable>
                </>
              ) : (
                <>
                  <Text style={styles.bodyText}>{t("expertProfile.noSlotsToday")}</Text>
                  <Pressable onPress={openSchedule} style={styles.calendarLink} hitSlop={8}>
                    <Text style={styles.calendarLinkText}>{t("expertProfile.schedule")}</Text>
                    <Icon name="calendar-outline" size={14} color={themeColors.brandNavy} />
                  </Pressable>
                </>
              )}
            </ProfileSection>
            ) : null}

            {showBooking && !isGuest && trainerId ? (
              <>
                <WaitlistToggle trainerId={trainerId} />
                {packagesOn ? <TrainerPackagesSection trainerId={trainerId} /> : null}
              </>
            ) : null}

            {categories.length > 0 && (
              <ProfileSection title={t("expertProfile.specialties")} styles={styles}>
                <View style={styles.catWrap}>
                  {categories.map((cat) => (
                    <View key={cat} style={styles.catChip}>
                      <Text style={styles.catChipText}>{cat}</Text>
                    </View>
                  ))}
                </View>
              </ProfileSection>
            )}

            {!!bio && (
              <ProfileSection title={t("expertProfile.about")} styles={styles}>
                <Text style={styles.bodyText}>{bio}</Text>
              </ProfileSection>
            )}

            {!!teachingStyle && (
              <ProfileSection title={t("expertProfile.teachingStyle")} styles={styles}>
                <Text style={styles.bodyText}>{teachingStyle}</Text>
              </ProfileSection>
            )}

            {certificateRows.length > 0 && (
              <ProfileSection title={t("trainerProfile.certificatesTitle")} styles={styles}>
                {certificateRows.map((cert) => (
                  <View key={cert.id} style={styles.credentialCard}>
                    <Text style={styles.credentialTitle}>{cert.title}</Text>
                    <Text style={styles.bodyText}>{cert.issuer}</Text>
                    {cert.issued_at ? (
                      <Text style={styles.credentialMeta}>
                        {t("trainerProfile.issued")}: {cert.issued_at}
                        {cert.expires_at ? ` · ${t("trainerProfile.expires")}: ${cert.expires_at}` : ""}
                      </Text>
                    ) : null}
                  </View>
                ))}
              </ProfileSection>
            )}

            {workRows.length > 0 && (
              <ProfileSection title={t("trainerProfile.workTitle")} styles={styles}>
                {workRows.map((job) => (
                  <View key={job.id} style={styles.credentialCard}>
                    <Text style={styles.credentialTitle}>{job.title}</Text>
                    {job.company ? <Text style={styles.bodyText}>{job.company}</Text> : null}
                    <Text style={styles.credentialMeta}>
                      {job.location} · {job.start_date}
                      {job.is_current
                        ? ` – ${t("trainerProfile.present")}`
                        : job.end_date
                          ? ` – ${job.end_date}`
                          : ""}
                    </Text>
                    {job.description ? <Text style={styles.bodyText}>{job.description}</Text> : null}
                  </View>
                ))}
              </ProfileSection>
            )}

            {degreeRows.length > 0 && (
              <ProfileSection title={t("trainerProfile.degreesTitle")} styles={styles}>
                {degreeRows.map((deg) => (
                  <View key={deg.id} style={styles.credentialCard}>
                    <Text style={styles.credentialTitle}>{deg.degree}</Text>
                    <Text style={styles.bodyText}>{deg.institution}</Text>
                    {deg.field_of_study ? (
                      <Text style={styles.credentialMeta}>{deg.field_of_study}</Text>
                    ) : null}
                    {(deg.location || deg.graduation_year) && (
                      <Text style={styles.credentialMeta}>
                        {[deg.location, deg.graduation_year].filter(Boolean).join(" · ")}
                      </Text>
                    )}
                  </View>
                ))}
              </ProfileSection>
            )}

            {!!credentials && (
              <ProfileSection title={t("expertProfile.credentials")} styles={styles}>
                <Text style={styles.bodyText}>{credentials}</Text>
              </ProfileSection>
            )}

            {!!curriculum && (
              <ProfileSection title={t("expertProfile.curriculum")} styles={styles}>
                <Text style={styles.bodyText}>{curriculum}</Text>
              </ProfileSection>
            )}

            <ProfileSection title={t("expertProfile.reviews")} styles={styles}>
              {reviews.length === 0 ? (
                <View style={styles.emptyReviewBox}>
                  <Icon name="chatbubble-ellipses-outline" size={18} color={themeColors.textMuted} />
                  <Text style={styles.emptyReviews}>{t("expertProfile.noReviews")}</Text>
                </View>
              ) : (
                <>
                  <Text style={styles.reviewMetaText}>
                    {t("expertProfile.showingReviews", {
                      shown: Math.min(visibleReviews.length, reviews.length),
                      count: reviews.length,
                    })}
                  </Text>
                  {visibleReviews.map((r) => (
                    <View key={r.id} style={styles.reviewCard}>
                      <View style={styles.reviewTop}>
                        <Text style={styles.reviewName}>{r.traineeName}</Text>
                        <View style={styles.reviewStars}>
                          <Icon name="star" size={14} color={themeColors.warning} />
                          <Text style={styles.reviewScore}>{r.sessionRating.toFixed(1)}</Text>
                        </View>
                      </View>
                      {!!r.title && <Text style={styles.reviewTitle}>{r.title}</Text>}
                      {!!r.remarks && <Text style={styles.reviewBody}>{r.remarks}</Text>}
                      {r.replies.map((m) => (
                        <Text key={m._id} style={[styles.reviewBody, { fontStyle: "italic" }]}>
                          {m.authorRole === "trainer"
                            ? t("expertProfile.coachReply", { defaultValue: "Coach reply: {{reply}}", reply: m.text })
                            : t("expertProfile.traineeReply", { defaultValue: "Enthusiast: {{reply}}", reply: m.text })}
                        </Text>
                      ))}
                    </View>
                  ))}
                  {hiddenReviewCount > 0 ? (
                    <Pressable style={styles.viewMoreBtn} onPress={() => setShowAllReviews(true)}>
                      <Text style={styles.viewMoreText}>
                        {t("expertProfile.viewMoreReviews", { count: hiddenReviewCount })}
                      </Text>
                    </Pressable>
                  ) : reviews.length > 5 ? (
                    <Pressable style={styles.viewMoreBtn} onPress={() => setShowAllReviews(false)}>
                      <Text style={styles.viewMoreText}>{t("expertProfile.showLess")}</Text>
                    </Pressable>
                  ) : null}
                </>
              )}
            </ProfileSection>
          </ScrollView>
        )}

        {showBooking ? (
        <View
          style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}
          onLayout={(e) => setFooterHeight(Math.ceil(e.nativeEvent.layout.height))}
        >
          {!canBook ? (
            <Text style={styles.footerHint}>This expert hasn’t finished profile setup yet.</Text>
          ) : !online ? (
            <Text style={styles.footerHint}>{t("expertProfile.instantOfflineHint")}</Text>
          ) : null}
          <View style={styles.footerBtns}>
            {showFooterInstant ? (
              <Animated.View
                style={{ flex: 1 }}
                entering={reduceMotion ? undefined : FadeInLeft.duration(durations.slow)}
                exiting={reduceMotion ? undefined : FadeOutLeft.duration(durations.base)}
              >
                <Button
                  label={t("expertProfile.instantLesson")}
                  leftIcon="flash"
                  variant={online && canBook ? "primary" : "secondary"}
                  disabled={!online || !canBook}
                  onPress={openInstant}
                  accessibilityState={{ disabled: !online || !canBook }}
                />
              </Animated.View>
            ) : null}
            <Animated.View
              style={{ flex: 1 }}
              layout={reduceMotion ? undefined : LinearTransition.duration(durations.slow)}
            >
              <Button
                label={t("expertProfile.schedule")}
                variant={online ? "secondary" : "primary"}
                leftIconElement={
                  <CalendarDayIcon
                    size={18}
                    color={online ? themeColors.brand : themeColors.brandTextOn}
                    timeZone={traineeTimeZone}
                  />
                }
                disabled={!canBook}
                onPress={openSchedule}
                accessibilityState={{ disabled: !canBook }}
              />
            </Animated.View>
          </View>
        </View>
        ) : null}
      </View>
    </Modal>
  );
}

function makeStyles(colors: AppColors) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.surface },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: space.sm,
      paddingVertical: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    headerTitle: { ...typography.titleSm, color: colors.text, fontWeight: "700" },
    loading: { flex: 1, padding: space.md, gap: space.md },
    loadingSection: { gap: space.sm },
    scroll: { flex: 1 },
    scrollContent: { paddingTop: 0, gap: 0 },
    heroCard: {
      padding: space.md,
      marginBottom: 0,
      backgroundColor: colors.surfaceElevated,
      borderRadius: 0,
      borderWidth: 0,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      gap: space.sm,
    },
    heroRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.md,
    },
    heroInner: {
      padding: 2,
      borderRadius: radii.pill,
    },
    heroInfo: {
      flex: 1,
      minWidth: 0,
      gap: 4,
    },
    heroActions: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: space.sm,
      paddingTop: space.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.borderSubtle,
    },
    heroActionsItem: { marginTop: 0 },
    heroActionsEnd: { marginLeft: "auto" },
    presencePill: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: 5,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: radii.pill,
    },
    presencePillLive: { backgroundColor: `${colors.success}18` },
    presencePillOffline: { backgroundColor: colors.surfaceMuted },
    liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success },
    presenceText: { ...typography.caption, fontWeight: "700" },
    presenceTextLive: { color: colors.success },
    presenceTextOffline: { color: colors.textMuted },
    nameRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: 6,
    },
    name: {
      ...typography.titleSm,
      color: colors.text,
      fontWeight: "800",
      flexShrink: 1,
    },
    verifiedBadge: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: radii.pill,
      backgroundColor: `${colors.success}18`,
    },
    verifiedText: { ...typography.caption, color: colors.success, fontWeight: "700" },
    categoryLine: {
      ...typography.caption,
      color: colors.textMuted,
    },
    statsRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 6,
      marginTop: 2,
    },
    statChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 3,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: radii.pill,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    statChipValue: { ...typography.caption, color: colors.text, fontWeight: "700" },
    statChipLabel: { ...typography.caption, color: colors.textMuted, fontSize: 10 },
    section: {
      padding: space.md,
      backgroundColor: colors.surfaceElevated,
      borderRadius: 0,
      borderWidth: 0,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    sectionTitle: {
      ...typography.bodyMd,
      color: colors.text,
      marginBottom: space.sm,
      fontWeight: "700",
    },
    bodyText: { ...typography.bodyMd, color: colors.textSecondary, lineHeight: 22 },
    todaySlotsRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
      marginTop: space.sm,
    },
    todaySlotChip: {
      alignItems: "center",
      gap: 2,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: radii.lg,
      backgroundColor: colors.brandAccentSubtle,
      borderWidth: 1,
      borderColor: colors.brandAccent,
      minWidth: 88,
    },
    todaySlotChipDisabled: {
      opacity: 0.75,
      backgroundColor: colors.surfaceMuted,
      borderColor: colors.border,
    },
    todaySlotDay: {
      fontSize: 10,
      fontWeight: "700",
      color: colors.brandNavy,
      textTransform: "uppercase",
      letterSpacing: 0.3,
    },
    todaySlotTime: { fontSize: 13, fontWeight: "600", color: colors.brandNavy },
    todaySlotStatus: {
      fontSize: 10,
      fontWeight: "700",
      color: colors.danger,
      marginTop: 2,
    },
    todaySlotStatusYours: { color: colors.brandNavy },
    calendarLink: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      marginTop: space.sm,
      alignSelf: "flex-start",
    },
    calendarLinkText: {
      ...typography.bodySm,
      color: colors.brandNavy,
      fontWeight: "700",
    },
    catWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    catChip: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: radii.pill,
      backgroundColor: `${colors.brandNavy}10`,
    },
    catChipText: { ...typography.caption, color: colors.brandNavy, fontWeight: "600" },
    emptyReviews: { ...typography.bodySm, color: colors.textMuted, fontStyle: "italic", flex: 1 },
    emptyReviewBox: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingVertical: 4,
    },
    reviewMetaText: {
      ...typography.caption,
      color: colors.textMuted,
      fontWeight: "600",
      marginBottom: 8,
    },
    reviewCard: {
      paddingVertical: space.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.borderSubtle,
    },
    reviewTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    reviewName: { ...typography.bodySm, fontWeight: "600", color: colors.text },
    reviewStars: { flexDirection: "row", alignItems: "center", gap: 4 },
    reviewScore: { ...typography.caption, fontWeight: "700", color: colors.text },
    reviewTitle: { ...typography.bodySm, fontWeight: "600", color: colors.text, marginTop: 4 },
    reviewBody: { ...typography.bodySm, color: colors.textMuted, marginTop: 4, lineHeight: 20 },
    viewMoreBtn: {
      marginTop: space.sm,
      alignSelf: "flex-start",
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    viewMoreText: {
      ...typography.bodySm,
      color: colors.brandNavy,
      fontWeight: "700",
    },
    credentialCard: {
      marginBottom: space.sm,
      paddingBottom: space.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.borderSubtle,
    },
    credentialTitle: { ...typography.bodyMd, fontWeight: "700", color: colors.text },
    credentialMeta: { ...typography.caption, color: colors.textMuted, marginTop: 4 },
    footer: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      paddingHorizontal: space.sm,
      paddingTop: 8,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      backgroundColor: colors.surfaceElevated,
    },
    footerHint: {
      ...typography.caption,
      color: colors.textMuted,
      textAlign: "center",
      marginBottom: 8,
      lineHeight: 16,
    },
    footerBtns: { flexDirection: "row", gap: 8 },
    instantCard: {
      margin: space.md,
      padding: space.md,
      gap: space.md,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: `${colors.success}55`,
      backgroundColor: colors.surfaceElevated,
    },
    instantLivePill: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radii.pill,
      backgroundColor: `${colors.success}18`,
    },
    instantLiveLabel: { ...typography.caption, color: colors.success, fontWeight: "700" },
    instantCopy: { gap: 4 },
    instantTitle: { ...typography.titleSm, color: colors.text, fontWeight: "800" },
    instantBody: { ...typography.bodySm, color: colors.textSecondary, lineHeight: 20 },
    instantSteps: {
      flexDirection: "row",
      paddingVertical: space.sm,
      paddingHorizontal: 4,
      borderRadius: radii.md,
      backgroundColor: colors.surface,
    },
    // Connector behind the icons: spans first→last icon centre (each step is 1/3 wide).
    instantStepsTrack: {
      position: "absolute",
      top: space.sm + 19,
      left: "18%",
      right: "18%",
      height: 1,
      backgroundColor: colors.border,
    },
    instantStep: { flex: 1, alignItems: "center", gap: 6, paddingHorizontal: 4 },
    instantStepIcon: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.brandAccentSubtle,
      borderWidth: 2,
      borderColor: colors.surface,
    },
    instantStepBadge: {
      position: "absolute",
      top: -4,
      right: -6,
      minWidth: 16,
      height: 16,
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.brandNavy,
    },
    instantStepBadgeText: { fontSize: 10, fontWeight: "800", color: colors.brandTextOn },
    instantStepText: {
      ...typography.caption,
      color: colors.text,
      textAlign: "center",
      fontWeight: "600",
      lineHeight: 16,
    },
    instantRefundRow: { flexDirection: "row", alignItems: "flex-start", gap: 6, marginTop: -4 },
    instantRefund: { ...typography.caption, color: colors.textMuted, flex: 1, lineHeight: 16 },
  });
}
