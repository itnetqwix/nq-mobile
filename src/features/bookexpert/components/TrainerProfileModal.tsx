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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Banner,
  Button,
  CloseButton,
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
import { type AppColors, layout, radii, shadows, space, typography, useThemeColors } from "../../../theme";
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
import { pageSheetKeyboardOffset, pageSheetPaddingTop } from "../../../lib/ui/useOverlaySheetStyles";
import { useRequireAuth } from "../../auth/hooks/useRequireAuth";
import { useFavoriteTrainers } from "../../dashboard/hooks/useFavoriteTrainers";
import { FavoriteHeartButton } from "../../dashboard/components/trainee/FavoriteHeartButton";
import { FriendSocialStrip } from "../../dashboard/components/trainee/FriendSocialStrip";
import { PublicSocialLinksRow } from "../../../components/social/PublicSocialLinksRow";
import { getSocialLinksFromUser, hasPublicSocialLinks } from "../../../lib/social/socialLinks";
import { PeerConnectActions } from "./PeerConnectActions";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { promptReport } from "../../safety/promptReport";
import { confirmBlock, refreshBlockState, useIsBlocked } from "../../safety/blockContact";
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
import { KeyboardLiftView } from "../../../components/ui/KeyboardLiftView";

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
  const queryClient = useQueryClient();
  const trainerBlocked = useIsBlocked(trainerId || undefined);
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
        defaultValue: "That’s you: edit your profile from Settings.",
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
  const instantReadyRaw = getTrainerBookability(data, {
    requireAvailability: false,
  });
  const scheduledRaw = getTrainerBookability(data);
  const instantReady = traineeBookabilityView(instantReadyRaw);
  const scheduledReady = traineeBookabilityView(scheduledRaw);
  const bookabilityItems = trainerBookabilityChecklist(instantReady);
  const canBookInstant = showBooking && instantReadyRaw.ok;
  const canBookScheduled = showBooking && scheduledRaw.ok;
  // Never show wallet-PIN setup details to enthusiasts — treat as unavailable.
  const hideForMissingPin =
    instantReadyRaw.reasons.includes("missing_wallet_pin") ||
    (data as { wallet_pin_set?: boolean })?.wallet_pin_set === false;
  const teachingStyle = getTrainerExtraSection(data, "teaching_style");
  const credentials = getTrainerExtraSection(data, "credentials_and_affiliations");
  const curriculum = getTrainerExtraSection(data, "curriculum");
  const certificateRows = getTrainerCertificates(data);
  const workRows = getTrainerWorkExperience(data);
  const degreeRows = getTrainerDegrees(data);

  const showInstantCard = showBooking && online && canBookInstant && !hideForMissingPin;
  const showScheduleCta = showBooking && canBookScheduled && !hideForMissingPin;
  const firstName = name.trim().split(/\s+/)[0] || name;
  const showFooterInstant = showInstantCard;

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
    if (!canBookScheduled) {
      notify.info(scheduledReady.message);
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
    if (!canBookInstant) {
      notify.info(instantReady.message);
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
          <CloseButton variant="down" onPress={onDismiss} />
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
            <View style={{ width: 44 }} />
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
          <KeyboardLiftView style={styles.scroll} keyboardVerticalOffset={pageSheetKeyboardOffset(insets)}>
            <ScrollView
              style={styles.scroll}
              keyboardShouldPersistTaps="handled"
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
                {showHeroActions ? (
                  <View style={styles.heroCorners}>
                    <View style={styles.heroCornerStart}>
                      <PublicSocialLinksRow user={data} size="sm" style={styles.heroActionsItem} />
                    </View>
                    <View style={styles.heroCornerEnd}>
                      {showPeerConnect && trainerId ? (
                        <PeerConnectActions
                          peerId={trainerId}
                          currentUserId={currentUserId}
                          enabled={showPeerConnect}
                        />
                      ) : null}
                      <FriendSocialStrip trainer={data} style={styles.heroActionsItem} />
                    </View>
                  </View>
                ) : null}

                <View style={styles.heroTop}>
                  <OnlinePulseBorder active={online} borderRadius={radii.pill}>
                    <View style={styles.heroInner}>
                      <ProfileAvatar user={data} name={name} size={104} />
                    </View>
                  </OnlinePulseBorder>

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
                    {verified ? <VerifiedBadge size={18} tint={themeColors.success} /> : null}
                  </View>

                  {categories.length > 0 ? (
                    <Text style={styles.categoryLine} numberOfLines={2}>
                      {categories.slice(0, 3).join(" · ")}
                    </Text>
                  ) : null}
                </View>

                <View style={styles.statsStrip}>
                  <View style={styles.statCell}>
                    <View style={styles.statValueRow}>
                      {avgRating != null ? <Icon name="star" size={14} color={themeColors.warning} /> : null}
                      <Text style={styles.statValue}>{avgRating != null ? avgRating.toFixed(1) : "—"}</Text>
                    </View>
                    <Text style={styles.statLabel}>
                      {avgRating != null
                        ? t("expertProfile.statReviews", {
                            defaultValue: "{{count}} reviews",
                            count: reviewCount || reviews.length,
                          })
                        : t("expertProfile.statNoReviews", { defaultValue: "No reviews yet" })}
                    </Text>
                  </View>
                  <View style={styles.statDivider} />
                  <View style={styles.statCell}>
                    <Text style={styles.statValue}>{hourly != null ? `$${hourly.toFixed(0)}` : "—"}</Text>
                    <Text style={styles.statLabel}>{t("expertProfile.statPerHour", { defaultValue: "per hour" })}</Text>
                  </View>
                  <View style={styles.statDivider} />
                  <View style={styles.statCell}>
                    <Text style={styles.statValue}>{completedCount > 0 ? String(completedCount) : "New"}</Text>
                    <Text style={styles.statLabel}>
                      {completedCount > 0
                        ? t("expertProfile.statSessions", { defaultValue: "sessions" })
                        : t("expertProfile.statNewCoach", { defaultValue: "coach" })}
                    </Text>
                  </View>
                </View>

                {showBooking && hideForMissingPin ? (
                  <Banner
                    tone="warning"
                    title="Not available right now"
                    description="This expert isn’t available for booking at the moment."
                  />
                ) : showBooking && !canBookInstant ? (
                  <Banner
                    tone="warning"
                    title="Not bookable yet"
                    description={bookabilityItems.map((item) => `• ${item.label}`).join("\n")}
                  />
                ) : null}

                {!showBooking ? (
                  <Text
                    style={[
                      typography.caption,
                      { color: themeColors.textMuted },
                    ]}
                  >
                    Peer view: booking is for enthusiasts. Connect below.
                  </Text>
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

              {showScheduleCta ? (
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
                    <Pressable accessibilityRole="button" onPress={openSchedule} style={styles.calendarLink} hitSlop={8}>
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
                    <Pressable accessibilityRole="button" onPress={openSchedule} style={styles.calendarLink} hitSlop={8}>
                      <Text style={styles.calendarLinkText}>{t("expertProfile.openFullCalendar")}</Text>
                      <Icon name="chevron-forward" size={14} color={themeColors.brandNavy} />
                    </Pressable>
                  </>
                ) : (
                  <>
                    <Text style={styles.bodyText}>{t("expertProfile.noSlotsToday")}</Text>
                    <Pressable accessibilityRole="button" onPress={openSchedule} style={styles.calendarLink} hitSlop={8}>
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
                  {showScheduleCta && packagesOn ? (
                    <TrainerPackagesSection trainerId={trainerId} />
                  ) : null}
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
                        {!isSelf && !isGuest && r.traineeId && r.traineeId !== currentUserId ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={t("safety.reportReview", { defaultValue: "Report this review" })}
                            onPress={() =>
                              promptReport(
                                t,
                                {
                                  userId: r.traineeId!,
                                  userName: r.traineeName,
                                  content: { type: "review", id: r.id },
                                },
                                { onBlocked: () => refreshBlockState(queryClient) }
                              )
                            }
                            hitSlop={8}
                            style={{ alignSelf: "flex-end", marginTop: space.xs }}
                          >
                            <Text style={styles.viewMoreText}>
                              {t("safety.reportReview", { defaultValue: "Report this review" })}
                            </Text>
                          </Pressable>
                        ) : null}
                      </View>
                    ))}
                    {hiddenReviewCount > 0 ? (
                      <Pressable accessibilityRole="button" style={styles.viewMoreBtn} onPress={() => setShowAllReviews(true)}>
                        <Text style={styles.viewMoreText}>
                          {t("expertProfile.viewMoreReviews", { count: hiddenReviewCount })}
                        </Text>
                      </Pressable>
                    ) : reviews.length > 5 ? (
                      <Pressable accessibilityRole="button" style={styles.viewMoreBtn} onPress={() => setShowAllReviews(false)}>
                        <Text style={styles.viewMoreText}>{t("expertProfile.showLess")}</Text>
                      </Pressable>
                    ) : null}
                  </>
                )}
              </ProfileSection>
              {!isSelf && !isGuest && trainerId ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("safety.reportProfile", { defaultValue: "Report this profile" })}
                  onPress={() =>
                    promptReport(t, {
                      userId: trainerId,
                      userName: name,
                      content: { type: "profile", id: trainerId },
                    })
                  }
                  hitSlop={8}
                  style={{ alignSelf: "center", paddingVertical: 16 }}
                >
                  <Text style={styles.viewMoreText}>
                    {t("safety.reportProfile", { defaultValue: "Report this profile" })}
                  </Text>
                </Pressable>
              ) : null}
              {!isSelf && !isGuest && trainerId && !trainerBlocked ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("safety.blockExpert", { defaultValue: "Block this expert" })}
                  onPress={() => confirmBlock(t, queryClient, { userId: trainerId, name })}
                  hitSlop={8}
                  style={{ alignSelf: "center", paddingBottom: 16 }}
                >
                  <Text style={styles.viewMoreText}>
                    {t("safety.blockExpert", { defaultValue: "Block this expert" })}
                  </Text>
                </Pressable>
              ) : null}
            </ScrollView>
          </KeyboardLiftView>
        )}

        {showBooking && (showFooterInstant || showScheduleCta) ? (
        <View
          style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}
          onLayout={(e) => setFooterHeight(Math.ceil(e.nativeEvent.layout.height))}
        >
          {!canBookInstant && !showScheduleCta ? (
            <Text style={styles.footerHint}>This expert hasn’t finished profile setup yet.</Text>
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
                  variant="primary"
                  onPress={openInstant}
                />
              </Animated.View>
            ) : null}
            {showScheduleCta ? (
            <Animated.View
              style={{ flex: 1 }}
              layout={reduceMotion ? undefined : LinearTransition.duration(durations.slow)}
            >
              <Button
                label={t("expertProfile.schedule")}
                variant={showFooterInstant ? "secondary" : "primary"}
                leftIconElement={
                  <CalendarDayIcon
                    size={18}
                    color={showFooterInstant ? themeColors.brand : themeColors.brandTextOn}
                    timeZone={traineeTimeZone}
                  />
                }
                onPress={openSchedule}
              />
            </Animated.View>
            ) : null}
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
      paddingVertical: space.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    headerTitle: { ...typography.titleSm, color: colors.textHeading },
    loading: { flex: 1, padding: space.md, gap: space.md },
    loadingSection: { gap: space.sm },
    scroll: { flex: 1 },
    scrollContent: { paddingTop: space.sm, gap: space.smd },
    heroCard: {
      marginHorizontal: space.md,
      padding: space.md,
      backgroundColor: colors.surfaceElevated,
      borderRadius: radii.xl,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      gap: space.smd,
    },
    heroCorners: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: space.sm,
      minHeight: layout.minTapTarget,
    },
    heroCornerStart: { flexShrink: 1, alignItems: "flex-start" },
    heroCornerEnd: { flexShrink: 0, marginLeft: "auto", alignItems: "flex-end" },
    heroTop: { alignItems: "center", gap: space.sm },
    heroInner: {
      padding: space.xs,
      borderRadius: radii.pill,
      backgroundColor: colors.surfaceBrandWash,
    },
    statsStrip: {
      flexDirection: "row",
      alignItems: "stretch",
      paddingVertical: space.smd,
      borderRadius: radii.lg,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    statCell: { flex: 1, alignItems: "center", gap: space.xxs, paddingHorizontal: space.xs },
    statValueRow: { flexDirection: "row", alignItems: "center", gap: space.xs },
    statValue: { ...typography.amountMd, color: colors.textHeading },
    statLabel: { ...typography.micro, color: colors.textMuted, textAlign: "center" },
    statDivider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.border },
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
      alignSelf: "center",
      justifyContent: "center",
      gap: space.sm,
      paddingHorizontal: space.smd,
      paddingVertical: space.xs,
      borderRadius: radii.pill,
    },
    presencePillLive: { backgroundColor: `${colors.success}18` },
    presencePillOffline: { backgroundColor: colors.surfaceMuted },
    liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success },
    presenceText: { ...typography.captionStrong },
    presenceTextLive: { color: colors.success },
    presenceTextOffline: { color: colors.textMuted },
    nameRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      justifyContent: "center",
      gap: space.sm,
    },
    name: {
      ...typography.titleLg,
      color: colors.textHeading,
      flexShrink: 1,
      textAlign: "center",
    },
    categoryLine: {
      ...typography.bodySm,
      color: colors.textMuted,
      textAlign: "center",
    },
    section: {
      marginHorizontal: space.md,
      padding: space.md,
      backgroundColor: colors.surfaceElevated,
      borderRadius: radii.xl,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    sectionTitle: {
      ...typography.titleSm,
      color: colors.textHeading,
      marginBottom: space.smd,
    },
    bodyText: { ...typography.bodyMd, color: colors.textSecondary, lineHeight: 22 },
    todaySlotsRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: space.sm,
      marginTop: space.sm,
    },
    todaySlotChip: {
      alignItems: "center",
      gap: space.xxs,
      paddingHorizontal: space.smd,
      paddingVertical: space.sm,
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
      ...typography.overline,
      color: colors.brandNavy,
      textTransform: "uppercase",
    },
    todaySlotTime: { ...typography.label, color: colors.brandNavy },
    todaySlotStatus: {
      ...typography.micro,
      color: colors.danger,
      marginTop: space.xxs,
    },
    todaySlotStatusYours: { color: colors.brandNavy },
    calendarLink: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.xs,
      marginTop: space.sm,
      alignSelf: "flex-start",
    },
    calendarLinkText: {
      ...typography.labelStrong,
      color: colors.brandAccent,
    },
    catWrap: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
    catChip: {
      paddingHorizontal: space.smd,
      paddingVertical: space.sm,
      borderRadius: radii.pill,
      backgroundColor: `${colors.brandNavy}10`,
    },
    catChipText: { ...typography.captionStrong, color: colors.brandNavy },
    emptyReviews: { ...typography.bodySm, color: colors.textMuted, fontStyle: "italic", flex: 1 },
    emptyReviewBox: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.sm,
      paddingVertical: space.xs,
    },
    reviewMetaText: {
      ...typography.captionStrong,
      color: colors.textMuted,
      marginBottom: space.sm,
    },
    reviewCard: {
      paddingVertical: space.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.borderSubtle,
    },
    reviewTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    reviewName: { ...typography.label, color: colors.text },
    reviewStars: { flexDirection: "row", alignItems: "center", gap: space.xs },
    reviewScore: { ...typography.captionStrong, color: colors.text },
    reviewTitle: { ...typography.label, color: colors.text, marginTop: space.xs },
    reviewBody: { ...typography.bodySm, color: colors.textMuted, marginTop: space.xs, lineHeight: 20 },
    viewMoreBtn: {
      marginTop: space.sm,
      alignSelf: "flex-start",
      paddingHorizontal: space.smd,
      paddingVertical: space.sm,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    viewMoreText: {
      ...typography.labelStrong,
      color: colors.brandNavy,
    },
    credentialCard: {
      marginBottom: space.sm,
      paddingBottom: space.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.borderSubtle,
    },
    credentialTitle: { ...typography.bodyMdStrong, color: colors.text },
    credentialMeta: { ...typography.caption, color: colors.textMuted, marginTop: space.xs },
    footer: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      paddingHorizontal: space.md,
      paddingTop: space.smd,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      backgroundColor: colors.surfaceElevated,
      ...shadows.lg,
    },
    footerHint: {
      ...typography.caption,
      color: colors.textMuted,
      textAlign: "center",
      marginBottom: space.sm,
      lineHeight: 16,
    },
    footerBtns: { flexDirection: "row", gap: space.sm },
    instantCard: {
      marginHorizontal: space.md,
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
      gap: space.sm,
      paddingHorizontal: space.smd,
      paddingVertical: space.xs,
      borderRadius: radii.pill,
      backgroundColor: `${colors.success}18`,
    },
    instantLiveLabel: { ...typography.captionStrong, color: colors.success },
    instantCopy: { gap: space.xs },
    instantTitle: { ...typography.titleSm, color: colors.textHeading },
    instantBody: { ...typography.bodySm, color: colors.textSecondary, lineHeight: 20 },
    instantSteps: {
      flexDirection: "row",
      paddingVertical: space.sm,
      paddingHorizontal: space.xs,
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
    instantStep: { flex: 1, alignItems: "center", gap: space.sm, paddingHorizontal: space.xs },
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
    instantStepBadgeText: { ...typography.nano, color: colors.brandTextOn },
    instantStepText: {
      ...typography.captionStrong,
      color: colors.text,
      textAlign: "center",
    },
    instantRefundRow: { flexDirection: "row", alignItems: "flex-start", gap: space.sm, marginTop: -4 },
    instantRefund: { ...typography.caption, color: colors.textMuted, flex: 1, lineHeight: 16 },
  });
}
