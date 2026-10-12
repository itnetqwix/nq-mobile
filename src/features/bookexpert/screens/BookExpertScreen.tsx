import { FlashList } from "@shopify/flash-list";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useDebouncedValue, SEARCH_API_DEBOUNCE_MS } from "../../../lib/timing";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { EmptyState, ErrorState, MorphRefreshScrollSurface, SkeletonGroup, TrainerBrowseCardSkeleton } from "../../../components/ui";
import {
  FLASHLIST_PERF_DEFAULTS,
} from "../../../lib/lists/flatListPerf";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { fetchOnlineUsers, fetchTrainersWithSlots } from "../../home/api/homeApi";
import { useOnlinePresence } from "../../socket/useOnlinePresence";
import { InstantLessonBookingWizardModal } from "../../instant-lesson/booking-wizard";
import { ScheduledBookingWizardModal } from "../../scheduled-booking/ScheduledBookingWizardModal";
import type { MenuStackParamList } from "../../../navigation/types";
import { TrainerBrowseFiltersSheet } from "../components/TrainerBrowseFiltersSheet";
import { TrainerProfileModal } from "../components/TrainerProfileModal";
import {
  countActiveFilters,
  filtersToApiParams,
} from "../lib/trainerBrowseConstants";
import { useTrainerBrowseFiltersStore } from "../../../stores/trainerBrowseFiltersStore";
import { TrainerBrowseCard } from "../components/TrainerBrowseCard";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { queryKeys } from "../../../lib/queryKeys";
import { dedupeTrainersById, flatListKeyExtractor } from "../../../lib/lists/trainerListUtils";
import { useAuth } from "../../auth/context/AuthContext";
import { resolveTraineeTimeZone } from "../../../lib/user/resolveTraineeTimeZone";
import { useGuestMode } from "../../auth/hooks/useGuestMode";
import { useRequireAuth } from "../../auth/hooks/useRequireAuth";
import { useFloatingTabBarBottomInset } from "../../../navigation/useFloatingTabBarBottomInset";
import { getTraineeInterests } from "../../dashboard/lib/traineeInterests";
import { sortTrainersForDiscover } from "../../dashboard/lib/sortTrainersForDiscover";
import { pickMostLikedTrainerIds } from "../lib/trainerUtils";
import { Icon } from "@/components/ui";

type Props = { bookLessonTrainerId?: string; preferredStart?: string; preferredDuration?: number };

function useBookExpertStyles() {
  return useThemedStyles((colors) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: colors.surface },
      hero: {
        paddingHorizontal: space.md,
        paddingTop: space.md,
        paddingBottom: space.sm,
        backgroundColor: colors.surfaceElevated,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: colors.border,
      },
      heroTitle: { ...typography.titleMd, color: colors.headerTitle },
      heroSub: { ...typography.bodySm, color: colors.textMuted, marginTop: 6, lineHeight: 20 },
      searchHint: {
        ...typography.caption,
        color: colors.text,
        paddingHorizontal: space.md,
        paddingVertical: 6,
        backgroundColor: colors.warningSubtle,
      },
      searchBar: {
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: colors.surfaceElevated,
        paddingHorizontal: space.md,
        paddingVertical: 10,
        gap: space.sm,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: colors.border,
      },
      searchInput: {
        flex: 1,
        fontSize: typography.bodyMd.fontSize,
        color: colors.text,
        paddingVertical: 0,
      },
      filterBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: colors.border,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.surface,
      },
      filterBtnActive: { backgroundColor: colors.brandNavy, borderColor: colors.brandNavy },
      filterBadge: {
        position: "absolute",
        top: -4,
        right: -4,
        minWidth: 18,
        height: 18,
        borderRadius: 9,
        backgroundColor: colors.danger,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 4,
      },
      filterBadgeText: { fontSize: 10, fontWeight: "700", color: colors.brandTextOn },
      activeFiltersHint: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingHorizontal: space.md,
        paddingVertical: 8,
        backgroundColor: `${colors.brandNavy}08`,
      },
      activeFiltersText: { ...typography.bodySm, color: colors.brandNavy, fontWeight: "600" },
      list: { padding: space.md, gap: space.sm },
      listBanner: {
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        marginBottom: space.sm,
        paddingVertical: 8,
      },
      listBannerText: { ...typography.bodySm, fontWeight: "600", color: colors.textSecondary, flex: 1 },
    })
  );
}

export function BookExpertScreen({ bookLessonTrainerId, preferredStart, preferredDuration }: Props) {
  const { t } = useAppTranslation();
  const { user } = useAuth();
  const isGuest = useGuestMode();
  const { requireAuth } = useRequireAuth();
  const themeColors = useThemeColors();
  const styles = useBookExpertStyles();
  const listBottomPad = useFloatingTabBarBottomInset(space.md);

  const traineeInterests = useMemo(() => getTraineeInterests(user), [user]);

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search.trim(), SEARCH_API_DEBOUNCE_MS);
  const browseFilters = useTrainerBrowseFiltersStore((s) => s.filters);
  const setBrowseFilters = useTrainerBrowseFiltersStore((s) => s.setFilters);
  const patchBrowseFilters = useTrainerBrowseFiltersStore((s) => s.patchFilters);

  const seededInterestsRef = useRef(false);
  useEffect(() => {
    if (seededInterestsRef.current || traineeInterests.length === 0) return;
    if (browseFilters.selectedCategories.length > 0) {
      seededInterestsRef.current = true;
      return;
    }
    seededInterestsRef.current = true;
    patchBrowseFilters({ selectedCategories: [...traineeInterests] });
  }, [browseFilters.selectedCategories.length, patchBrowseFilters, traineeInterests]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [profileTrainer, setProfileTrainer] = useState<Record<string, unknown> | null>(null);
  const [wizardTrainer, setWizardTrainer] = useState<Record<string, unknown> | null>(null);
  const [scheduleTrainer, setScheduleTrainer] = useState<Record<string, unknown> | null>(null);
  const navigation = useNavigation<NativeStackNavigationProp<MenuStackParamList>>();

  const trimmed = debouncedSearch;
  const searchActive = trimmed.length >= 2 && !/^\d+$/.test(trimmed);
  const apiFilterParams = useMemo(() => filtersToApiParams(browseFilters), [browseFilters]);
  const apiCategories = useMemo(() => {
    if (browseFilters.selectedCategories.length > 0) {
      return browseFilters.selectedCategories.join(",");
    }
    if (searchActive) return undefined;
    if (traineeInterests.length > 0) return traineeInterests.join(",");
    return undefined;
  }, [browseFilters.selectedCategories, searchActive, traineeInterests]);
  const activeFilterCount = countActiveFilters(browseFilters);
  const traineeTimeZone = resolveTraineeTimeZone(user ?? undefined);

  const {
    data: directoryRows = [],
    isLoading: directoryLoading,
    isError: directoryError,
    isRefetching: directoryRefetching,
    refetch: refetchDirectory,
  } = useQuery({
    queryKey: queryKeys.trainer.directorySearch(
      trimmed,
      JSON.stringify({ ...apiFilterParams, categories: apiCategories, traineeTimeZone })
    ),
    queryFn: () =>
      fetchTrainersWithSlots({
        search: searchActive ? trimmed : undefined,
        ...apiFilterParams,
        categories: apiCategories ?? apiFilterParams.categories,
        limit: 80,
        traineeTimeZone,
      }),
    staleTime: 60_000,
  });

  const { data: onlineRaw = [] } = useQuery({
    queryKey: queryKeys.presence.bookExpertOnline,
    queryFn: fetchOnlineUsers,
    staleTime: 60_000,
    // Live green dots come from socket; API is for bookable card reconcile.
    refetchInterval: isGuest ? false : 60_000,
    enabled: !isGuest,
  });

  const { isOnline } = useOnlinePresence();

  const mergedRows = useMemo(() => {
    const apiOnlineIds = new Set(onlineRaw.map((t: any) => String(t._id)));
    const isTrainerOnline = (id: string) => apiOnlineIds.has(id) || isOnline(id);
    const rows = directoryRows.map((t: any) => ({
      ...t,
      is_online: isTrainerOnline(String(t._id)),
    }));
    const filtered = browseFilters.onlineOnly ? rows.filter((t) => t.is_online) : rows;
    return sortTrainersForDiscover(dedupeTrainersById(filtered));
  }, [directoryRows, onlineRaw, isOnline, browseFilters.onlineOnly]);

  const mostLikedIds = useMemo(
    () => pickMostLikedTrainerIds(mergedRows as Array<Record<string, unknown>>, 3),
    [mergedRows]
  );

  const [rebookPreferred, setRebookPreferred] = useState<{ start: string; duration?: number } | null>(null);

  // Deep link / rebook: the coach may be outside the current category filter, so fall back to an id lookup.
  const { data: linkedTrainer } = useQuery({
    queryKey: queryKeys.trainer.byId(bookLessonTrainerId, traineeTimeZone),
    queryFn: async () =>
      (await fetchTrainersWithSlots({ trainerId: bookLessonTrainerId, traineeTimeZone }))[0] ?? null,
    enabled: !!bookLessonTrainerId && !directoryLoading,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (!bookLessonTrainerId || directoryLoading) return;
    const match =
      mergedRows.find((t) => String(t._id) === String(bookLessonTrainerId)) ?? linkedTrainer;
    if (!match) return;
    if (preferredStart && !isGuest) {
      setRebookPreferred({ start: preferredStart, duration: preferredDuration });
      setScheduleTrainer(match);
    } else {
      setProfileTrainer(match);
    }
    navigation.setParams({
      featureId: "book-lesson",
      bookLessonTrainerId: undefined,
      bookLessonPreferredStart: undefined,
      bookLessonPreferredDuration: undefined,
    });
  }, [bookLessonTrainerId, mergedRows, linkedTrainer, directoryLoading, preferredStart, preferredDuration, isGuest, navigation]);

  return (
    <View style={styles.root}>
      {!isGuest ? (
        <>
          <InstantLessonBookingWizardModal
            visible={!!wizardTrainer}
            trainer={wizardTrainer}
            onDismiss={() => setWizardTrainer(null)}
          />
          <ScheduledBookingWizardModal
            visible={!!scheduleTrainer}
            trainer={scheduleTrainer}
            preferredStartIso={rebookPreferred?.start}
            preferredDurationMinutes={rebookPreferred?.duration}
            onBooked={() => {
              try {
                navigation.getParent()?.navigate("Schedule" as never);
              } catch {
                /* stay on browse */
              }
            }}
            onDismiss={() => {
              setScheduleTrainer(null);
              setRebookPreferred(null);
            }}
          />
        </>
      ) : null}
      <TrainerProfileModal
        visible={!!profileTrainer}
        trainer={profileTrainer}
        onDismiss={() => setProfileTrainer(null)}
        onInstant={(tr) =>
          requireAuth(() => setWizardTrainer(tr), {
            intent: "book",
            messageKey: "guest.signInToBook",
            trainer: tr,
            bookMode: "instant",
          })
        }
        onSchedule={(tr) =>
          requireAuth(() => setScheduleTrainer(tr), {
            intent: "book",
            messageKey: "guest.signInToBook",
            trainer: tr,
            bookMode: "schedule",
          })
        }
      />
      <TrainerBrowseFiltersSheet
        visible={filtersOpen}
        value={browseFilters}
        onApply={setBrowseFilters}
        onDismiss={() => setFiltersOpen(false)}
      />

      <View style={styles.hero}>
        <Text style={styles.heroTitle}>{t("bookExpert.heroTitle")}</Text>
        <Text style={styles.heroSub}>{t("bookExpert.heroSub")}</Text>
      </View>

      <View style={styles.searchBar}>
        <Icon name="search-outline" size={18} color={themeColors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder={t("bookExpert.searchPlaceholder")}
          placeholderTextColor={themeColors.textMuted}
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
          autoCorrect={false}
        />
        {!!search && (
          <Pressable onPress={() => setSearch("")} accessibilityLabel={t("bookExpert.clearSearchA11y")}>
            <Icon name="close-circle" size={18} color={themeColors.textMuted} />
          </Pressable>
        )}
        <Pressable
          style={[styles.filterBtn, activeFilterCount > 0 && styles.filterBtnActive]}
          onPress={() => setFiltersOpen(true)}
          accessibilityLabel={t("bookExpert.openFiltersA11y")}
        >
          <Icon
            name="options-outline"
            size={20}
            color={activeFilterCount > 0 ? themeColors.brandTextOn : themeColors.brandNavy}
          />
          {activeFilterCount > 0 && (
            <View style={styles.filterBadge}>
              <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
            </View>
          )}
        </Pressable>
      </View>

      {activeFilterCount > 0 && (
        <Pressable style={styles.activeFiltersHint} onPress={() => setFiltersOpen(true)}>
          <Text style={styles.activeFiltersText}>
            {t("bookExpert.filtersApplied", { count: activeFilterCount })}
          </Text>
          <Icon name="chevron-forward" size={16} color={themeColors.brandNavy} />
        </Pressable>
      )}

      {search.trim().length > 0 && search.trim().length < 2 && (
        <Text style={styles.searchHint}>{t("bookExpert.searchMinHint")}</Text>
      )}

      {directoryLoading ? (
        <SkeletonGroup
          count={4}
          gap={space.md}
          style={styles.list}
          renderRow={() => <TrainerBrowseCardSkeleton />}
        />
      ) : directoryError && mergedRows.length === 0 ? (
        <ErrorState onRetry={() => void refetchDirectory()} />
      ) : (
        <MorphRefreshScrollSurface
          style={{ flex: 1 }}
          onRefresh={() => void refetchDirectory()}
          externalRefreshing={directoryRefetching}
          tintColor={themeColors.brandNavy}
        >
          {({ refreshControl, onScroll, scrollEventThrottle }) => (
        <FlashList
          data={mergedRows}
          keyExtractor={flatListKeyExtractor}
          renderItem={({ item, index }) => (
            <FadeInView index={index} direction="scale">
              <TrainerBrowseCard
                trainer={item}
                isMostLiked={mostLikedIds.has(String(item._id ?? ""))}
                onPress={setProfileTrainer}
                onBook={(tr) =>
                  requireAuth(() => setWizardTrainer(tr), {
                    intent: "book",
                    messageKey: "guest.signInToBook",
                    trainer: tr,
                    bookMode: "instant",
                  })
                }
                onSchedule={(tr) =>
                  requireAuth(() => setScheduleTrainer(tr), {
                    intent: "book",
                    messageKey: "guest.signInToBook",
                    trainer: tr,
                    bookMode: "schedule",
                  })
                }
              />
            </FadeInView>
          )}
          contentContainerStyle={[styles.list, { paddingBottom: listBottomPad }]}
          refreshControl={refreshControl}
          onScroll={onScroll}
          scrollEventThrottle={scrollEventThrottle}
          {...FLASHLIST_PERF_DEFAULTS}
          ListHeaderComponent={
            <View style={styles.listBanner}>
              <Icon name="people-outline" size={16} color={themeColors.brandNavy} />
              <Text style={styles.listBannerText}>
                {searchActive
                  ? t("bookExpert.resultsFor", { query: trimmed })
                  : t("bookExpert.coachCount", { count: mergedRows.length })}
              </Text>
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              icon="people-outline"
              title={t("bookExpert.emptyTitle")}
              description={t("bookExpert.emptyDescription")}
            />
          }
        />
          )}
        </MorphRefreshScrollSurface>
      )}
    </View>
  );
}
