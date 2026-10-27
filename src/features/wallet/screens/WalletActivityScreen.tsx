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
import {
  Chip,
  EmptyState,
  ErrorState,
  IconTile,
  MorphRefreshScrollSurface,
  PressableScale,
  SkeletonGroup,
  StickyBar,
  TransactionRowSkeleton,
} from "../../../components/ui";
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
  rowText: { flex: 1, minWidth: 0 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.smd,
    paddingHorizontal: space.md,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.borderSubtle,
    backgroundColor: c.surfaceElevated,
  },
  title: { ...typography.bodyMdStrong, color: c.text },
  date: { ...typography.caption, color: c.textMuted, marginTop: 2 },
  amount: { ...typography.amountSm, flexShrink: 0, maxWidth: 120, textAlign: "right" },
  credit: { color: c.success },
  debit: { color: c.text },
  filterBar: {
    flexDirection: "row",
    gap: space.sm,
    paddingHorizontal: space.md,
  },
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

  type ActivityRow =
    | { kind: "filters"; key: string }
    | { kind: "empty"; key: string }
    | { kind: "item"; key: string; item: any; index: number };

  /** Filter chips are row 0 and stay pinned; the ledger scrolls under them. */
  const listRows: ActivityRow[] = [{ kind: "filters", key: "filters" }];
  if (rows.length === 0) {
    listRows.push({ kind: "empty", key: "empty" });
  } else {
    rows.forEach((item: any, index: number) =>
      listRows.push({ kind: "item", key: item?.entry_id ?? String(index), item, index })
    );
  }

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
      data={listRows}
      keyExtractor={(row) => row.key}
      getItemType={(row) => row.kind}
      stickyHeaderIndices={[0]}
      contentContainerStyle={styles.list}
      refreshControl={refreshControl}
      onScroll={onScroll}
      scrollEventThrottle={scrollEventThrottle}
      {...FLASHLIST_PERF_DEFAULTS}
      onEndReached={() => {
        if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
      }}
      onEndReachedThreshold={0.4}
      ListFooterComponent={
        isFetchingNextPage ? (
          <ActivityIndicator style={{ padding: space.md }} color={c.iconPrimary} />
        ) : null
      }
      renderItem={({ item: row }) => {
        if (row.kind === "filters") {
          return (
            <StickyBar gutter={0}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterBar}
              >
                {LEDGER_CATEGORIES.map((cat) => (
                  <Chip
                    key={cat}
                    label={t(`wallet.activityFilter.${cat}`, { defaultValue: ACTIVITY_FILTER_LABELS[cat] })}
                    accessibilityRole="radio"
                    selected={category === cat}
                    onPress={() => setCategory(cat)}
                  />
                ))}
              </ScrollView>
            </StickyBar>
          );
        }
        if (row.kind === "empty") {
          return (
            <EmptyState
              icon="time-outline"
              title={t("wallet.noActivityYet")}
              description={t("wallet.noActivityDescription")}
            />
          );
        }
        const item = row.item;
        const isCredit = item.entry_type === "credit";
        return (
          <FadeInView index={row.index}>
            <PressableScale
              pressedScale={0.99}
              haptic="none"
              style={styles.row}
              onPress={() =>
                item?.entry_id &&
                navigation.navigate("TransactionDetail", { ledgerEntryId: String(item.entry_id) })
              }
            >
              <IconTile name="swap-horizontal" size="md" tone={isCredit ? "green" : "blue"} />
              <View style={styles.rowText}>
                <Text style={styles.title} numberOfLines={2}>
                  {ledgerReferenceLabel(item.reference_type, item.metadata)}
                </Text>
                <Text style={styles.date} numberOfLines={1}>
                  {item.createdAt ? new Date(item.createdAt).toLocaleString() : ""}
                </Text>
              </View>
              <Text
                style={[styles.amount, isCredit ? styles.credit : styles.debit]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {formatLedgerAmount(item.entry_type, item.amount_minor)}
              </Text>
            </PressableScale>
          </FadeInView>
        );
      }}
    />
      )}
    </MorphRefreshScrollSurface>
  );
}


