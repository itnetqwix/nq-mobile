import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
  type ScrollViewInstance,
  type ViewInstance,
} from "react-native";
import { haptics } from "../../../../lib/haptics";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { fetchPointsBalance } from "../../../points/api/pointsApi";
import { usePointsFeatures } from "../../../points/hooks/usePointsFeatures";
import { ErrorState, SkeletonGroup, TrainerBrowseCardSkeleton } from "../../../../components/ui";
import { AccountType } from "../../../../constants/accountType";
import { fetchSportCategories } from "../../../auth/api/masterApi";
import { TrainerBrowseCard } from "../../../bookexpert/components/TrainerBrowseCard";
import {
  dedupeRowsById,
  fetchOnlineUsers,
  fetchTrainersWithSlots,
} from "../../../home/api/homeApi";
import { useOnlinePresence } from "../../../socket/useOnlinePresence";
import {
  getTrainerCategories,
  pickMostLikedTrainerIds,
  trainerHasOpenSlots,
} from "../../../bookexpert/lib/trainerUtils";
import { useDebouncedValue, SEARCH_API_DEBOUNCE_MS } from "../../../../lib/timing";
import {
  TRAINEE_COACH_PAGE_SIZE,
  TRAINEE_COACH_PREVIEW_COUNT,
} from "../../lib/traineeDiscoverConstants";
import { sortTrainersForDiscover } from "../../lib/sortTrainersForDiscover";
import { useBlockedIdSet } from "../../../safety/blockContact";
import { GuestSeededCoachesSection } from "./GuestSeededCoachesSection";
import { useRecentlyViewedTrainers } from "../../hooks/useRecentlyViewedTrainers";
import { ContinueWhereYouLeftOffCard } from "../trainee/ContinueWhereYouLeftOffCard";
import { TraineePendingRequestsBanner } from "../trainee/TraineePendingRequestsBanner";
import { CategoryEmptySuggestions } from "../trainee/CategoryEmptySuggestions";
import { TopRatedExpertsSection } from "./TopRatedExpertsSection";
import { useDashboardSessions } from "../../hooks/useDashboardSessions";
import { useFavoriteTrainers } from "../../hooks/useFavoriteTrainers";
import { useWalletBalance } from "../../../wallet/hooks/useWalletBalance";
import { TrainerBrowseFiltersSheet } from "../../../bookexpert/components/TrainerBrowseFiltersSheet";
import {
  countActiveFilters,
  DEFAULT_BROWSE_FILTERS,
  filtersToApiParams,
  type TrainerBrowseFilters,
} from "../../../bookexpert/lib/trainerBrowseConstants";
import { trainerListItemKey } from "../../../../lib/lists/trainerListUtils";
import { resolveTraineeTimeZone } from "../../../../lib/user/resolveTraineeTimeZone";
import { queryKeys } from "../../../../lib/queryKeys";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { getCategoryIcon } from "../../lib/categoryIcons";
import {
  getTraineeInterests,
  resolveTraineeDashboardCategories,
} from "../../lib/traineeInterests";
import { HomeHeroCarousel } from "../../../home/components/HomeHeroCarousel";
import { HomeOffersCarousel } from "../../../home/components/HomeOffersCarousel";
import { StickyBottomPromoBar } from "../../../home/components/StickyBottomPromoBar";
import { DiscoverHomeChrome } from "../../../home/layout/DiscoverHomeChrome";
import { MiniFriendsSection } from "../shared/MiniFriendsSection";
import { DashboardClipsPreviewSection } from "../shared/DashboardClipsPreviewSection";
import { TipsForYouSection } from "../shared/TipsForYouSection";
import { useHomeScrollHandler } from "../../../home/hooks/useHomeScrollHandler";
import { useSearchVoice } from "../../../home/hooks/useSearchVoice";
import type { HomeCategoryChip } from "../../../home/components/HomeCategoryChipsRow";
import { Icon } from "@/components/ui";
import {
  useMarketplaceContentWidth,
  useMarketplaceHorizontalPad,
  useMarketplaceScrollPadding,
} from "../../../home/layout/marketplaceLayout";
import { KeyboardLiftView } from "../../../../components/ui/KeyboardLiftView";

type Props = {
  /** Browse without account — trainer directory only; booking requires sign-in. */
  isGuest?: boolean;
  name: string;
  accountType: string;
  profilePicture?: string;
  user: Record<string, unknown> | null | undefined;
  onSettings: () => void;
  /** Tap locker avatar to change photo (logged-in only). Falls back to onSettings when omitted. */
  onPressProfilePhoto?: () => void;
  onViewTrainer: (t: Record<string, unknown>) => void;
  onInstantBook: (t: Record<string, unknown>) => void;
  onScheduleBook: (t: Record<string, unknown>) => void;
  /** When set, guest users see favorite control and tapping redirects to auth. */
  onToggleFavoriteGuest?: (t: Record<string, unknown>) => void;
  onOpenWallet?: () => void;
  onOpenPoints?: () => void;
  onOpenSession?: (session: Record<string, unknown>) => void;
  onOpenPendingRequests?: () => void;
  onOpenFriends?: () => void;
  onOpenClips?: () => void;
  onQuickBook?: () => void;
  leadingContent?: React.ReactNode;
  footer?: React.ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  refreshControl?: React.ReactElement<React.ComponentProps<typeof RefreshControl>>;
  /** Combined morph + tab-bar scroll handler from the parent home screen. */
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  scrollEventThrottle?: number;
  onDeepLink?: (url: string) => void;
};

export function TraineeDiscoverDashboard({
  isGuest = false,
  name,
  accountType,
  profilePicture,
  user,
  onSettings,
  onPressProfilePhoto,
  onViewTrainer,
  onInstantBook,
  onScheduleBook,
  onToggleFavoriteGuest,
  onOpenWallet,
  onOpenPoints,
  onOpenSession,
  onOpenPendingRequests,
  onOpenFriends,
  onOpenClips,
  onQuickBook,
  leadingContent,
  footer,
  contentContainerStyle,
  refreshControl,
  onScroll: onScrollProp,
  scrollEventThrottle: scrollEventThrottleProp,
  onDeepLink,
}: Props) {
  const marketplacePad = useMarketplaceHorizontalPad("sm");
  const marketplaceContentWidth = useMarketplaceContentWidth("sm");
  const marketplaceScrollBottom = useMarketplaceScrollPadding();
  const homeScroll = useHomeScrollHandler();
  const { t } = useAppTranslation();
  const themeColors = useThemeColors();
  const styles = useStyles();
  const [search, setSearch] = useState("");
  const { voice, toggle: toggleVoice } = useSearchVoice(setSearch);
  const debouncedSearch = useDebouncedValue(search.trim(), SEARCH_API_DEBOUNCE_MS);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [browseFilters, setBrowseFilters] = useState<TrainerBrowseFilters>(DEFAULT_BROWSE_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(TRAINEE_COACH_PREVIEW_COUNT);
  const homeScrollRef = useRef<ScrollViewInstance>(null);
  const scrollContentRef = useRef<ViewInstance>(null);
  const trainersSectionRef = useRef<ViewInstance>(null);
  const trainersYRef = useRef(0);

  const scrollToTrainersList = useCallback(() => {
    const child = trainersSectionRef.current;
    const parent = scrollContentRef.current;
    const fallback = () => {
      homeScrollRef.current?.scrollTo({
        y: Math.max(0, trainersYRef.current - 12),
        animated: true,
      });
    };
    if (!child || !parent) {
      fallback();
      return;
    }
    // Fabric-safe: avoid findNodeHandle + measureLayout (warns / no-ops on non-native refs).
    child.measureInWindow((_cx, cy) => {
      parent.measureInWindow((_px, py) => {
        if (typeof cy !== "number" || typeof py !== "number") {
          fallback();
          return;
        }
        const y = cy - py;
        trainersYRef.current = y;
        homeScrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true });
      });
    });
  }, []);

  const handleSelectCategory = useCallback(
    (id: string | null) => {
      haptics.select();
      setSelectedCategory(id);
      requestAnimationFrame(() => {
        setTimeout(scrollToTrainersList, 80);
      });
    },
    [scrollToTrainersList]
  );

  const captureTrainersY = useCallback(() => {
    const child = trainersSectionRef.current;
    const parent = scrollContentRef.current;
    if (!child || !parent) return;
    child.measureInWindow((_cx, cy) => {
      parent.measureInWindow((_px, py) => {
        if (typeof cy === "number" && typeof py === "number") {
          trainersYRef.current = cy - py;
        }
      });
    });
  }, []);

  const { nextSession, pendingSessions } = useDashboardSessions(isGuest ? null : accountType);
  const { data: walletBalance } = useWalletBalance(!isGuest);
  const isTraineeAccount = accountType === AccountType.TRAINEE;
  const { isFavorite, toggleFavorite } = useFavoriteTrainers(!isGuest && isTraineeAccount);
  const userId = user?._id != null ? String(user._id) : null;
  const { track: trackRecentTrainer } = useRecentlyViewedTrainers(
    isGuest ? null : userId
  );
  const handleViewTrainer = useCallback(
    (trainer: Record<string, unknown>) => {
      void trackRecentTrainer(trainer);
      onViewTrainer(trainer);
    },
    [onViewTrainer, trackRecentTrainer]
  );
  const apiFilterParams = useMemo(() => filtersToApiParams(browseFilters), [browseFilters]);
  const activeFilterCount = countActiveFilters(browseFilters);

  const trimmed = debouncedSearch;
  const searchActive = trimmed.length >= 2 && !/^\d+$/.test(trimmed);

  const pointsFeatures = usePointsFeatures();
  const showPointsChip = pointsFeatures.master && pointsFeatures.hub && pointsFeatures.homeChip;
  const { data: pointsData } = useQuery({
    queryKey: queryKeys.points.balance,
    queryFn: fetchPointsBalance,
    enabled: !isGuest && showPointsChip,
    staleTime: 60_000,
  });
  const pointsBalance = pointsData?.balance ?? null;
  const { data: masterSports = [] } = useQuery({
    queryKey: queryKeys.master.sportCategories,
    queryFn: fetchSportCategories,
    staleTime: 1000 * 60 * 30,
  });

  const interests = useMemo(() => getTraineeInterests(user), [user]);
  const dashboardCategories = useMemo(
    () => resolveTraineeDashboardCategories(interests, masterSports),
    [interests, masterSports]
  );

  /** Category filter: explicit filter sheet > sport chip > trainee profile interests */
  const apiCategories = useMemo(() => {
    if (browseFilters.selectedCategories.length > 0) {
      return browseFilters.selectedCategories.join(",");
    }
    if (searchActive) return undefined;
    if (selectedCategory) return selectedCategory;
    if (interests.length > 0) return interests.join(",");
    return undefined;
  }, [
    browseFilters.selectedCategories,
    searchActive,
    selectedCategory,
    interests,
  ]);

  const traineeTimeZone = resolveTraineeTimeZone(user ?? undefined);

  const directoryFilterKey = JSON.stringify({
    apiCategories,
    searchActive,
    filters: apiFilterParams,
    traineeTimeZone,
  });

  useEffect(() => {
    setVisibleCount(TRAINEE_COACH_PREVIEW_COUNT);
  }, [trimmed, directoryFilterKey]);

  const {
    data: directoryPages,
    isLoading,
    isError,
    refetch,
    isRefetching,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
  } = useInfiniteQuery({
    queryKey: queryKeys.trainer.directorySearch(trimmed, directoryFilterKey),
    queryFn: ({ pageParam }) =>
      fetchTrainersWithSlots({
        search: searchActive ? trimmed : undefined,
        ...apiFilterParams,
        categories: apiCategories ?? apiFilterParams.categories,
        page: pageParam,
        limit: TRAINEE_COACH_PAGE_SIZE,
        traineeTimeZone,
      }),
    initialPageParam: 1,
    getNextPageParam: (lastPage, _pages, lastPageParam) =>
      lastPage.length >= TRAINEE_COACH_PAGE_SIZE ? lastPageParam + 1 : undefined,
    staleTime: 60_000,
  });

  const blockedIds = useBlockedIdSet();
  const directoryRows = useMemo(
    () =>
      dedupeRowsById(directoryPages?.pages.flat() ?? []).filter(
        (row: Record<string, unknown>) => !blockedIds.has(String(row._id))
      ),
    [directoryPages, blockedIds]
  );

  const { data: onlineRaw = [] } = useQuery({
    queryKey: queryKeys.presence.bookExpertOnline,
    queryFn: fetchOnlineUsers,
    staleTime: 30_000,
    refetchInterval: isGuest ? false : 30_000,
    enabled: !isGuest,
  });

  const { isOnline } = useOnlinePresence();

  const mergedRows = useMemo(() => {
    const apiOnlineIds = new Set(onlineRaw.map((row: { _id?: string }) => String(row._id)));
    let rows = directoryRows.map((row: Record<string, unknown>) => {
      const id = String(row._id ?? "");
      return {
        ...row,
        is_online: apiOnlineIds.has(id) || isOnline(id),
      };
    }) as Array<Record<string, unknown> & { is_online: boolean }>;
    if (browseFilters.onlineOnly) rows = rows.filter((r) => r.is_online);
    if (browseFilters.hasOpenSlots) {
      rows = rows.filter((r) => trainerHasOpenSlots(r));
    }
    return sortTrainersForDiscover(
      dedupeRowsById(rows as Array<{ _id?: unknown; id?: unknown }>)
    );
  }, [directoryRows, onlineRaw, isOnline, browseFilters.onlineOnly, browseFilters.hasOpenSlots]);

  const mostLikedIds = useMemo(
    () => pickMostLikedTrainerIds(mergedRows as Array<Record<string, unknown>>, 3),
    [mergedRows]
  );

  const visibleRows = useMemo(
    () => mergedRows.slice(0, visibleCount),
    [mergedRows, visibleCount]
  );

  const canShowMore =
    visibleCount < mergedRows.length || Boolean(hasNextPage);

  const handleShowMore = () => {
    const nextVisible = visibleCount + TRAINEE_COACH_PAGE_SIZE;
    if (nextVisible > mergedRows.length && hasNextPage) {
      void fetchNextPage().then(() => setVisibleCount(nextVisible));
      return;
    }
    setVisibleCount(nextVisible);
  };

  const totalLabel =
    hasNextPage || mergedRows.length > visibleCount
      ? `${mergedRows.length}+`
      : String(mergedRows.length);

  const marketplaceSubline = isGuest ? t("guest.exploringAsGuest") : undefined;

  const listTitle = searchActive
    ? t("traineeDiscover.resultsFor", { query: trimmed })
    : selectedCategory
      ? t("traineeDiscover.coachesIn", { category: selectedCategory })
      : isGuest
        ? t("traineeDiscover.guestBrowseAll", { defaultValue: "Browse experts" })
        : interests.length > 0
          ? t("traineeDiscover.coachesForYou")
          : t("traineeDiscover.allCoaches");

  const walletCredits =
    walletBalance?.balances?.available != null
      ? `$${walletBalance.balances.available.toFixed(2)}`
      : undefined;

  const altCategories = useMemo(() => {
    if (!selectedCategory) return [];
    return dashboardCategories.filter((c) => c !== selectedCategory).slice(0, 3);
  }, [selectedCategory, dashboardCategories]);

  const categoryStripItems = useMemo<HomeCategoryChip[]>(
    () => [
      { id: "__all__", label: t("traineeDiscover.all"), icon: "grid-outline" },
      ...dashboardCategories.map((c) => ({
        id: c,
        label: c,
        icon: getCategoryIcon(c),
      })),
    ],
    [dashboardCategories, t]
  );

  const discoverBody = (
    <>
      <TrainerBrowseFiltersSheet
        visible={filtersOpen}
        value={browseFilters}
        onApply={setBrowseFilters}
        onDismiss={() => setFiltersOpen(false)}
      />

      {!isGuest && pendingSessions.length > 0 && onOpenPendingRequests ? (
        <TraineePendingRequestsBanner
          count={pendingSessions.length}
          onPress={onOpenPendingRequests}
        />
      ) : null}

      {!isGuest && nextSession ? (
        <ContinueWhereYouLeftOffCard
          session={nextSession}
          onOpenSession={onOpenSession ? () => onOpenSession(nextSession) : undefined}
        />
      ) : null}

      {!isGuest ? (
        <TopRatedExpertsSection
          onSelectTrainer={handleViewTrainer}
          onViewAll={onQuickBook}
        />
      ) : null}

      {isGuest ? (
        <GuestSeededCoachesSection onSelectTrainer={handleViewTrainer} />
      ) : null}

      {!isGuest && onOpenClips ? (
        <DashboardClipsPreviewSection onViewMore={onOpenClips} />
      ) : null}

      <View
        ref={trainersSectionRef}
        collapsable={false}
        style={styles.listHeaderRow}
        onLayout={captureTrainersY}
      >
        <View style={{ flex: 1 }}>
          <Text style={styles.listTitle}>{listTitle}</Text>
          {!isLoading && mergedRows.length > 0 && (
            <Text style={styles.listMeta}>
              {t("traineeDiscover.showingCount", {
                shown: visibleRows.length,
                total: totalLabel,
              })}
            </Text>
          )}
          {isGuest && !searchActive && !selectedCategory ? (
            <Text style={styles.listHint}>{t("traineeDiscover.guestBrowseHint")}</Text>
          ) : null}
        </View>
      </View>

      {!isGuest ? (
      <View style={styles.filterChipRow}>
        <Pressable
          style={[styles.filterChip, browseFilters.onlineOnly && styles.filterChipOn]}
          onPress={() =>
            setBrowseFilters((f) => ({ ...f, onlineOnly: !f.onlineOnly }))
          }
        >
          <View
            style={[styles.liveFilterDot, browseFilters.onlineOnly && styles.liveFilterDotOn]}
          />
          <Text
            style={[
              styles.filterChipText,
              browseFilters.onlineOnly && styles.filterChipTextOn,
            ]}
          >
            {t("traineeDiscover.liveOnly")}
          </Text>
        </Pressable>
        <Pressable
          style={[styles.filterChip, browseFilters.hasOpenSlots && styles.filterChipOn]}
          onPress={() =>
            setBrowseFilters((f) => ({ ...f, hasOpenSlots: !f.hasOpenSlots }))
          }
        >
          <Icon
            name="calendar-outline"
            size={14}
            color={browseFilters.hasOpenSlots ? themeColors.brandNavy : themeColors.textMuted}
          />
          <Text
            style={[
              styles.filterChipText,
              browseFilters.hasOpenSlots && styles.filterChipTextOn,
            ]}
          >
            {t("traineeDiscover.hasOpenSlots")}
          </Text>
        </Pressable>
        <Pressable style={styles.filterChip} onPress={() => setFiltersOpen(true)}>
          <Icon name="options-outline" size={14} color={themeColors.brandNavy} />
          <Text style={[styles.filterChipText, styles.filterChipTextOn]}>
            {t("traineeDiscover.filters")}
            {activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
          </Text>
        </Pressable>
      </View>
      ) : null}

      {isLoading ? (
        <SkeletonGroup
          count={4}
          style={styles.loading}
          renderRow={() => <TrainerBrowseCardSkeleton />}
        />
      ) : isError && mergedRows.length === 0 ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : mergedRows.length === 0 ? (
        selectedCategory && altCategories.length > 0 ? (
          <CategoryEmptySuggestions
            category={selectedCategory}
            alternatives={altCategories}
            onPick={handleSelectCategory}
          />
        ) : (
          <View style={styles.empty}>
            <Icon name="people-outline" size={40} color={themeColors.textMuted} />
            <Text style={styles.emptyTitle}>{t("traineeDiscover.emptyTitle")}</Text>
            <Text style={styles.emptySub}>
              {isGuest ? t("traineeDiscover.guestEmptySub") : t("traineeDiscover.emptySub")}
            </Text>
            {isGuest ? (
              <Pressable
                style={({ pressed }) => [styles.guestEmptyBtn, pressed && { opacity: 0.88 }]}
                onPress={onSettings}
              >
                <Text style={styles.guestEmptyBtnText}>{t("auth.signIn")}</Text>
              </Pressable>
            ) : null}
          </View>
        )
      ) : (
        <View style={styles.trainerList}>
          {visibleRows.map((trainer, index) => {
            const highlight =
              searchActive && getTrainerCategories(trainer).length > 0
                ? getTrainerCategories(trainer)[0]
                : undefined;
            return (
              <TrainerBrowseCard
                key={trainerListItemKey(trainer, index, "discover-")}
                trainer={trainer}
                onPress={handleViewTrainer}
                onBook={onInstantBook}
                onSchedule={onScheduleBook}
                highlightCategory={highlight}
                isFavorite={isGuest ? false : isFavorite(trainer)}
                isMostLiked={mostLikedIds.has(String(trainer._id ?? ""))}
                onToggleFavorite={
                  isGuest
                    ? onToggleFavoriteGuest
                      ? () => onToggleFavoriteGuest(trainer)
                      : undefined
                    : () => toggleFavorite(trainer)
                }
              />
            );
          })}
          {canShowMore && (
            <Pressable
              style={({ pressed }) => [styles.showMoreBtn, pressed && { opacity: 0.85 }]}
              onPress={handleShowMore}
              disabled={isFetchingNextPage}
              accessibilityRole="button"
              accessibilityLabel={t("traineeDiscover.showMoreA11y")}
            >
              {isFetchingNextPage ? (
                <ActivityIndicator color={themeColors.brandNavy} />
              ) : (
                <>
                  <Text style={styles.showMoreText}>{t("traineeDiscover.showMore")}</Text>
                  <Icon name="chevron-down" size={18} color={themeColors.brandNavy} />
                </>
              )}
            </Pressable>
          )}
          {(isRefetching || isFetchingNextPage) && visibleRows.length > 0 && !canShowMore && (
            <ActivityIndicator style={{ marginVertical: space.md }} color={themeColors.brandNavy} />
          )}
        </View>
      )}
    </>
  );

  const marketplaceScrollContent = (
    <View style={contentContainerStyle}>
      {leadingContent}
      {!isGuest ? (
        <>
          <HomeHeroCarousel
            guest={isGuest}
            onDeepLink={onDeepLink}
            contentWidth={marketplaceContentWidth}
          />
          <HomeOffersCarousel guest={isGuest} onDeepLink={onDeepLink} />
        </>
      ) : null}
      <View style={styles.root}>{discoverBody}</View>
      {footer ? <View style={styles.footerWrap}>{footer}</View> : null}
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <KeyboardLiftView style={{ flex: 1 }}>
        <ScrollView
          automaticallyAdjustKeyboardInsets
          ref={homeScrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: marketplaceScrollBottom }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          onScroll={onScrollProp ?? homeScroll.onScroll}
          scrollEventThrottle={scrollEventThrottleProp ?? homeScroll.scrollEventThrottle}
          refreshControl={refreshControl}
        >
          <View ref={scrollContentRef} collapsable={false}>
          <DiscoverHomeChrome
            compactTop
            role={isGuest ? "guest" : AccountType.TRAINEE}
            subline={marketplaceSubline}
            profilePicture={profilePicture}
            profileName={name}
            user={user}
            onPressProfile={
              isGuest ? onSettings : (onPressProfilePhoto ?? onSettings)
            }
            walletBalanceLabel={
              !isGuest && walletCredits
                ? t("discoverHome.walletBalance", { amount: walletCredits, defaultValue: "{{amount}} credits" })
                : undefined
            }
            onOpenWallet={!isGuest ? onOpenWallet : undefined}
            pointsLabel={
              !isGuest && showPointsChip && pointsBalance != null
                ? t("points.chip", { points: pointsBalance, defaultValue: "{{points}} pts" })
                : undefined
            }
            onOpenPoints={!isGuest ? onOpenPoints : undefined}
            searchValue={search}
            onSearchChange={setSearch}
            onOpenFilters={isGuest ? undefined : () => setFiltersOpen(true)}
            activeFilterCount={isGuest ? 0 : activeFilterCount}
            categoryChips={!isGuest && !searchActive ? categoryStripItems : undefined}
            selectedCategoryId={selectedCategory ?? "__all__"}
            onSelectCategory={isGuest ? undefined : handleSelectCategory}
            voiceState={isGuest ? undefined : voice.state}
            onVoicePress={isGuest ? undefined : toggleVoice}
            showSearch
          />
          {search.trim().length > 0 && search.trim().length < 2 ? (
            <Text
              style={[
                styles.searchHint,
                {
                  paddingLeft: marketplacePad.paddingLeft,
                  paddingRight: marketplacePad.paddingRight,
                },
              ]}
            >
              {t("bookExpert.searchMinHint")}
            </Text>
          ) : null}
          {marketplaceScrollContent}
          </View>
        </ScrollView>
      </KeyboardLiftView>
      {!isGuest ? <StickyBottomPromoBar guest={isGuest} onDeepLink={onDeepLink} /> : null}
    </View>
  );
}

function useStyles() {
  const c = useThemeColors();
  return useThemedStyles((palette) =>
    StyleSheet.create({
      root: { gap: space.sm, paddingTop: space.sm },
      sectionBlock: { gap: space.sm },
      footerWrap: { marginTop: space.md },
      walletCard: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginTop: 0,
        paddingHorizontal: space.md,
        paddingVertical: space.md,
        borderRadius: radii.lg,
        backgroundColor: palette.surfaceElevated,
        borderWidth: 1,
        borderColor: palette.border,
      },
      walletLabel: {
        ...typography.bodySm,
        color: palette.textMuted,
        flexShrink: 0,
      },
      walletValue: {
        ...typography.titleSm,
        color: palette.text,
        flex: 1,
        textAlign: "right",
      },
      filterBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: palette.border,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.surface,
      },
      filterBtnActive: { backgroundColor: palette.brandNavy, borderColor: palette.brandNavy },
      filterBadge: {
        position: "absolute",
        top: -4,
        right: -4,
        minWidth: 16,
        height: 16,
        borderRadius: 8,
        backgroundColor: palette.danger,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 4,
      },
      filterBadgeText: { ...typography.micro, color: palette.brandTextOn },
      searchHint: {
        ...typography.caption,
        color: palette.textMuted,
        marginBottom: space.xs,
      },
      listHeaderRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginTop: space.xs,
        gap: space.sm,
      },
      listTitle: { ...typography.titleSm, color: palette.text },
      listMeta: { ...typography.caption, color: palette.textMuted, marginTop: space.xxs },
      listHint: {
        ...typography.caption,
        color: palette.textSecondary,
        marginTop: space.xxs,
        lineHeight: 18,
      },
      filterChipRow: {
        flexDirection: "row",
        flexWrap: "wrap",
        gap: space.xs,
        marginTop: space.xs,
      },
      filterChip: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: radii.pill,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.surfaceElevated,
      },
      filterChipOn: {
        borderColor: palette.brandNavy,
        backgroundColor: palette.brandSubtle,
      },
      filterChipText: { ...typography.captionStrong, color: palette.textMuted },
      filterChipTextOn: { color: palette.brandNavy, fontWeight: "700" },
      showMoreBtn: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: space.xs,
        paddingVertical: space.md,
        borderRadius: radii.lg,
        borderWidth: 1,
        borderColor: palette.brandNavy,
        backgroundColor: palette.surfaceElevated,
      },
      showMoreText: { ...typography.labelStrong, color: palette.brandNavy },
      liveFilterDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: palette.textMuted,
      },
      liveFilterDotOn: { backgroundColor: palette.success },
      loading: { gap: space.sm, marginTop: space.sm },
      trainerList: { gap: space.md, marginTop: space.sm },
      empty: {
        alignItems: "center",
        paddingVertical: space.xl,
        gap: space.sm,
        paddingHorizontal: space.md,
      },
      emptyTitle: { ...typography.titleSm, color: palette.text },
      emptySub: { ...typography.bodySm, color: palette.textMuted, textAlign: "center", lineHeight: 20 },
      guestEmptyBtn: {
        marginTop: space.sm,
        paddingHorizontal: space.lg,
        paddingVertical: 12,
        borderRadius: radii.pill,
        backgroundColor: palette.brandNavy,
      },
      guestEmptyBtnText: { color: palette.brandTextOn, ...typography.button },
    })
  );
}
