import { useInfiniteQuery } from "@tanstack/react-query";
import { queryKeys } from "../../../lib/queryKeys";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import React, { useState } from "react";
import { FlashList } from "@shopify/flash-list";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { EmptyState, ErrorState, MorphRefreshScrollSurface, SkeletonGroup, TransactionRowSkeleton } from "../../../components/ui";
import {
  FLASHLIST_PERF_DEFAULTS,
} from "../../../lib/lists/flatListPerf";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import type { MenuStackParamList } from "../../../navigation/types";
import { useShellHeaderTitle } from "../../../navigation/useShellHeaderTitle";
import { fetchWalletLedger } from "../walletApi";
import { formatLedgerAmount, ledgerReferenceLabel } from "../lib/ledgerLabels";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { Icon } from "@/components/ui";

const PAGE_SIZE = 25;

/**
 * Ledger categories mirror the website's TRAINEE_CATEGORIES
 * (features/transactions/utils/transactionCategories.ts) so the two
 * clients group the same reference_type values the same way. "topup" and
 * "auto_topup" share the same backend reference_type ("topup") and are
 * split client-side by the is_auto_topup flag, matching the website.
 */
const LEDGER_CATEGORIES = ["all", "topup", "auto_topup", "storage"] as const;
type LedgerCategory = typeof LEDGER_CATEGORIES[number];

const ACTIVITY_FILTER_LABELS: Record<LedgerCategory, string> = {
  all: "All",
  topup: "Wallet top-up",
  auto_topup: "Auto top-up",
  storage: "Locker & recording",
};

function categoryReferenceType(category: LedgerCategory): string | undefined {
  if (category === "storage") return "storage_upgrade";
  if (category === "topup" || category === "auto_topup") return "topup";
  return undefined;
}

function matchesCategory(
  item: { reference_type?: string; is_auto_topup?: boolean },
  category: LedgerCategory
): boolean {
  if (category === "all") return true;
  if (category === "topup") return !item.is_auto_topup;
  if (category === "auto_topup") return Boolean(item.is_auto_topup);
  return true;
}

export function WalletActivityScreen() {
  const { t  } = useAppTranslation();
  useShellHeaderTitle(t("wallet.activity"));
  const c = useThemeColors();
  const styles = useThemedStyles((c) => StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { paddingBottom: space.xl },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.borderSubtle,
    backgroundColor: c.surfaceElevated,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.brandSubtle,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { ...typography.bodyMd, fontWeight: "600", color: c.text },
  date: { ...typography.caption, color: c.textMuted, marginTop: 2 },
  amount: { ...typography.bodyMd, fontWeight: "700" },
  credit: { color: c.success },
  debit: { color: c.text },
  filterBar: {
    flexDirection: "row",
    gap: space.xs,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surfaceElevated,
  },
  filterChipActive: { backgroundColor: c.brandNavy, borderColor: c.brandNavy },
  filterChipText: { ...typography.caption, color: c.text, fontWeight: "600" },
  filterChipTextActive: { color: c.brandTextOn },
}));

  const navigation = useNavigation<NativeStackNavigationProp<MenuStackParamList>>();
  const [category, setCategory] = useState<LedgerCategory>("all");

  const {
    data,
    isLoading,
    isError,
    isRefetching,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: [...queryKeys.wallet.ledger, category],
    queryFn: ({ pageParam }) =>
      fetchWalletLedger(pageParam, PAGE_SIZE, categoryReferenceType(category)),
    initialPageParam: 1,
    getNextPageParam: (lastPage, _all, lastPageParam) => {
      const items = lastPage?.items ?? [];
      return items.length >= PAGE_SIZE ? lastPageParam + 1 : undefined;
    },
    staleTime: 30_000,
  });

  const rows = (data?.pages.flatMap((p) => p?.items ?? []) ?? []).filter((item) =>
    matchesCategory(item, category)
  );

  if (isLoading) {
    return (
      <View style={styles.list}>
        <SkeletonGroup count={6} gap={space.sm} renderRow={() => <TransactionRowSkeleton />} />
      </View>
    );
  }

  if (isError && rows.length === 0) {
    return <ErrorState onRetry={() => void refetch()} />;
  }

  return (
    <MorphRefreshScrollSurface onRefresh={refetch} externalRefreshing={isRefetching} tintColor={c.iconPrimary}>
      {({ refreshControl, onScroll, scrollEventThrottle }) => (
    <FlashList
      data={rows}
      keyExtractor={(item, i) => item?.entry_id ?? String(i)}
      contentContainerStyle={styles.list}
      refreshControl={refreshControl}
      onScroll={onScroll}
      scrollEventThrottle={scrollEventThrottle}
      {...FLASHLIST_PERF_DEFAULTS}
      onEndReached={() => {
        if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
      }}
      onEndReachedThreshold={0.4}
      ListHeaderComponent={
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterBar}>
          {LEDGER_CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <Pressable
                key={cat}
                onPress={() => setCategory(cat)}
                style={[styles.filterChip, active && styles.filterChipActive, { marginRight: space.xs }]}
                accessibilityRole="button"
              >
                <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                  {t(`wallet.activityFilter.${cat}`, { defaultValue: ACTIVITY_FILTER_LABELS[cat] })}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      }
      ListFooterComponent={
        isFetchingNextPage ? (
          <ActivityIndicator style={{ padding: space.md }} color={c.iconPrimary} />
        ) : null
      }
      renderItem={({ item, index }) => (
        <FadeInView index={index}>
          <Pressable
            style={({ pressed }) => [styles.row, pressed && { opacity: 0.85 }]}
            onPress={() =>
              item?.entry_id &&
              navigation.navigate("TransactionDetail", { ledgerEntryId: String(item.entry_id) })
            }
          >
            <View style={styles.iconBox}>
              <Icon name="swap-horizontal" size={18} color={c.iconPrimary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>
                {ledgerReferenceLabel(item.reference_type, item.metadata)}
              </Text>
              <Text style={styles.date}>
                {item.createdAt ? new Date(item.createdAt).toLocaleString() : ""}
              </Text>
            </View>
            <Text
              style={[
                styles.amount,
                item.entry_type === "credit" ? styles.credit : styles.debit,
              ]}
            >
              {formatLedgerAmount(item.entry_type, item.amount_minor)}
            </Text>
          </Pressable>
        </FadeInView>
      )}
      ListEmptyComponent={
        <EmptyState
          icon="time-outline"
          title={t("wallet.noActivityYet")}
          description={t("wallet.noActivityDescription")}
        />
      }
    />
      )}
    </MorphRefreshScrollSurface>
  );
}


