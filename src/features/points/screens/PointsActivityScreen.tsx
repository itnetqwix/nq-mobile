import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import React, { useMemo, useRef, useState } from "react";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Button, Card, MorphRefreshHeader } from "../../../components/ui";
import { FadeInView, CountUpText } from "../../../lib/motion/FadeInView";
import { useMorphRefreshBundle } from "../../../lib/refresh/useMorphRefreshBundle";
import { queryKeys } from "../../../lib/queryKeys";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { useFloatingTabBarBottomInset } from "../../../navigation/useFloatingTabBarBottomInset";
import type { WalletStackParamList } from "../../wallet/navigation/WalletNavigator";
import {
  fetchPointsBalance,
  fetchPointsCatalog,
  fetchPointsLedger,
  postRedeemPoints,
  type PointsLedgerEntry,
  type PointsLedgerFilter,
} from "../api/pointsApi";
import { usePointsFeatures } from "../hooks/usePointsFeatures";

type Props = NativeStackScreenProps<WalletStackParamList, "PointsActivity">;

export function PointsActivityScreen({ navigation }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const bottomPad = useFloatingTabBarBottomInset(space.md);
  const qc = useQueryClient();
  const features = usePointsFeatures();
  const hubVisible = features.master && features.hub;
  const [amount, setAmount] = useState<number | null>(null);
  // One key per redeem attempt: a double tap or network retry reuses it, so the server redeems at most once.
  const attemptKey = useRef<string | null>(null);

  const balanceQuery = useQuery({
    queryKey: queryKeys.points.balance,
    queryFn: fetchPointsBalance,
    refetchOnMount: "always",
  });
  const catalogQuery = useQuery({
    queryKey: queryKeys.points.catalog,
    queryFn: fetchPointsCatalog,
  });
  const [tab, setTab] = useState<"overview" | "history">("overview");
  const [filter, setFilter] = useState<PointsLedgerFilter>("all");
  const ledgerQuery = useInfiniteQuery({
    queryKey: queryKeys.points.ledgerFiltered(filter),
    queryFn: ({ pageParam }) => fetchPointsLedger(pageParam, 20, filter),
    initialPageParam: 1,
    getNextPageParam: (last, all) =>
      last && (last.totalPages ?? 1) > all.length ? all.length + 1 : undefined,
    refetchOnMount: "always",
  });
  const ledgerEntries = useMemo(
    () => (ledgerQuery.data?.pages ?? []).flatMap((p) => p?.entries ?? []),
    [ledgerQuery.data]
  );

  const balance = balanceQuery.data;
  const step = balance?.redeemStepPoints ?? balance?.redeemBlockPoints ?? 20;
  const minPts = balance?.minRedeemPoints ?? step;
  const maxPts = balance?.maxRedeemPoints ?? balance?.redeemablePoints ?? 0;
  const perDollar = balance?.pointsPerDollar ?? 20;
  const canRedeem = balance?.canRedeem ?? maxPts >= minPts;
  // Selected amount is always clamped to what the server will actually allow right now.
  const selected = Math.min(Math.max(amount ?? maxPts, 0), maxPts);
  const selectedDollars = selected / perDollar;

  const redeemMutation = useMutation({
    mutationFn: (points: number) => {
      if (!attemptKey.current) attemptKey.current = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      return postRedeemPoints(points, attemptKey.current);
    },
    onSuccess: (data) => {
      attemptKey.current = null;
      setAmount(null);
      void qc.invalidateQueries({ queryKey: queryKeys.points.balance });
      void qc.invalidateQueries({ queryKey: queryKeys.points.ledger });
      void qc.invalidateQueries({ queryKey: queryKeys.wallet.balance });
      if (data?.underReview) {
        Alert.alert(t("points.redeemReviewTitle"), t("points.redeemReviewBody"));
        return;
      }
      Alert.alert(
        t("points.redeemSuccessTitle"),
        t("points.redeemSuccessBody", {
          points: data?.pointsSpent ?? selected,
          dollars: (data?.walletCreditDollars ?? selectedDollars).toFixed(2),
        })
      );
    },
    onError: (e) => {
      // Server answered with a definite failure -> a fresh attempt may use a new key.
      attemptKey.current = null;
      void qc.invalidateQueries({ queryKey: queryKeys.points.balance });
      Alert.alert(t("points.errorTitle"), getApiErrorMessage(e));
    },
  });

  const onPointsRefresh = () => {
    void balanceQuery.refetch();
    void ledgerQuery.refetch();
  };
  const morph = useMorphRefreshBundle(
    onPointsRefresh,
    balanceQuery.isRefetching || ledgerQuery.isRefetching
  );

  const adjust = (delta: number) => setAmount(Math.min(Math.max(selected + delta, step), maxPts));

  const onRedeem = () => {
    if (!canRedeem || selected < minPts) {
      Alert.alert(t("points.errorTitle"), balance?.reason ?? t("points.needMore", { block: minPts }));
      return;
    }
    Alert.alert(
      t("points.redeemConfirmTitle"),
      t("points.redeemConfirmBody", { points: selected, dollars: selectedDollars.toFixed(2) }),
      [
        { text: t("points.redeemCancel"), style: "cancel" },
        { text: t("points.redeemConfirm"), onPress: () => redeemMutation.mutate(selected) },
      ]
    );
  };

  const labelFor = (row: PointsLedgerEntry) =>
    t(`points.label.${row.action_key}`, {
      defaultValue: row.label ?? row.action_key.replace(/_/g, " "),
    });
  const milestone = features.milestones ? balance?.milestone : undefined;
  const expiresAt = features.expiry && balance?.expiresAt ? new Date(balance.expiresAt) : null;
  const expiringSoon = expiresAt != null && expiresAt.getTime() - Date.now() < 45 * 24 * 60 * 60 * 1000;
  const loadFailed = balanceQuery.isError && !balance;

  if (features.ready && !hubVisible) {
    return (
      <View style={styles.root}>
        <Pressable style={styles.backRow} onPress={() => navigation.goBack()}>
          <Text style={styles.backText}>← {t("common.back")}</Text>
        </Pressable>
        <Text style={[styles.hint, { padding: space.md }]}>{t("points.unavailable")}</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <Pressable style={styles.backRow} onPress={() => navigation.goBack()}>
        <Text style={styles.backText}>← {t("common.back")}</Text>
      </Pressable>
      <MorphRefreshHeader {...morph.headerProps} />
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: bottomPad }]}
        onScroll={morph.onMorphScroll}
        scrollEventThrottle={morph.scrollEventThrottle}
        refreshControl={
          <RefreshControl
            refreshing={morph.refreshing}
            onRefresh={morph.onRefreshControl}
          />
        }
      >
        <Card variant="outlined" style={styles.balanceCard}>
          <Text style={styles.balanceLabel}>{t("points.balance")}</Text>
          {balanceQuery.isLoading ? (
            <ActivityIndicator color={c.brandAccent} />
          ) : (
            <CountUpText
              value={balance?.balance ?? 0}
              style={styles.balanceValue}
              suffix=" pts"
            />
          )}
          {loadFailed ? (
            <>
              <Text style={styles.hint}>{t("points.loadFailed")}</Text>
              <Button
                label={t("points.retry")}
                onPress={() => void balanceQuery.refetch()}
                style={{ marginTop: space.md }}
              />
            </>
          ) : (
            <>
              <Text style={styles.hint}>
                {t("points.walletBalance", { balance: balance?.balance ?? 0, rate: perDollar })}
              </Text>
              {balance?.dailyCapDollars != null ? (
                <Text style={styles.hint}>
                  {t("points.limitsToday", {
                    dollars: (balance.remainingTodayDollars ?? 0).toFixed(2),
                    cap: balance.dailyCapDollars.toFixed(2),
                  })}
                </Text>
              ) : null}
              {balance?.monthlyCapDollars != null ? (
                <Text style={styles.hint}>
                  {t("points.limitsMonth", {
                    dollars: (balance.remainingMonthDollars ?? 0).toFixed(2),
                    cap: balance.monthlyCapDollars.toFixed(2),
                  })}
                </Text>
              ) : null}
              {canRedeem ? (
                <View style={{ marginTop: space.md }}>
                  <Text style={styles.ruleLabel}>{t("points.redeemAmount")}</Text>
                  <View style={styles.stepperRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="-"
                      style={styles.stepBtn}
                      onPress={() => adjust(-step)}
                      disabled={selected <= step}
                    >
                      <Text style={styles.stepBtnText}>−</Text>
                    </Pressable>
                    <Text style={styles.stepValue}>{selected}</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="+"
                      style={styles.stepBtn}
                      onPress={() => adjust(step)}
                      disabled={selected >= maxPts}
                    >
                      <Text style={styles.stepBtnText}>+</Text>
                    </Pressable>
                    <Pressable style={styles.maxBtn} onPress={() => setAmount(maxPts)}>
                      <Text style={styles.maxBtnText}>{t("points.redeemMax")}</Text>
                    </Pressable>
                  </View>
                  <Text style={styles.hint}>
                    {t("points.redeemYouGet", { dollars: selectedDollars.toFixed(2) })}
                  </Text>
                </View>
              ) : balance?.reason ? (
                <Text style={[styles.hint, { color: c.danger }]}>{balance.reason}</Text>
              ) : null}
              <Button
                label={t("points.redeemCta", { block: selected })}
                onPress={onRedeem}
                loading={redeemMutation.isPending}
                disabled={!canRedeem || selected < minPts}
                style={{ marginTop: space.md }}
              />
            </>
          )}
        </Card>

        {expiringSoon && expiresAt ? (
          <Card variant="outlined" style={styles.balanceCard}>
            <Text style={[styles.ruleLabel, { color: c.danger }]}>
              {t("points.expiryWarn", {
                date: expiresAt.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }),
              })}
            </Text>
          </Card>
        ) : null}

        <View style={styles.tabRow}>
          {(["overview", "history"] as const).map((k) => (
            <Pressable
              key={k}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === k }}
              onPress={() => setTab(k)}
              style={[styles.tab, tab === k && styles.tabActive]}
            >
              <Text style={[styles.tabText, tab === k && styles.tabTextActive]}>
                {t(k === "overview" ? "points.tabOverview" : "points.tabHistory")}
              </Text>
            </Pressable>
          ))}
        </View>

        {tab === "overview" ? (
          <>
            {milestone ? (
              <Card variant="outlined" style={styles.balanceCard}>
                <Text style={styles.balanceLabel}>{t("points.milestoneTitle")}</Text>
                <Text style={styles.ruleLabel}>
                  {milestone.next != null
                    ? t("points.milestoneNext", {
                        left: Math.max(0, milestone.next - (balance?.lifetimeEarned ?? 0)),
                        target: milestone.next,
                      })
                    : t("points.milestoneDone")}
                </Text>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${Math.round(milestone.progress * 100)}%` }]} />
                </View>
                <Text style={styles.ruleDesc}>
                  {t("points.lifetime", { points: balance?.lifetimeEarned ?? 0 })}
                </Text>
              </Card>
            ) : null}

            <Text style={styles.sectionTitle}>{t("points.howToEarn")}</Text>
            {(catalogQuery.data?.earnRules ?? []).map((rule, index) => (
              <FadeInView key={rule.actionKey} index={index}>
                <View style={styles.ruleRow}>
                  <Text style={styles.rulePts}>+{rule.points}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.ruleLabel}>{rule.label}</Text>
                    <Text style={styles.ruleDesc}>{rule.description}</Text>
                  </View>
                </View>
              </FadeInView>
            ))}
          </>
        ) : (
          <>
            <View style={styles.filterRow}>
              {(["all", "earned", "redeemed"] as const).map((f) => (
                <Pressable
                  key={f}
                  onPress={() => setFilter(f)}
                  style={[styles.chip, filter === f && styles.chipActive]}
                >
                  <Text style={[styles.chipText, filter === f && styles.chipTextActive]}>
                    {t(`points.filter.${f}`)}
                  </Text>
                </Pressable>
              ))}
            </View>
            {ledgerQuery.isError && !ledgerEntries.length ? (
              <Button label={t("points.retry")} onPress={() => void ledgerQuery.refetch()} />
            ) : ledgerEntries.length === 0 && !ledgerQuery.isLoading ? (
              <Text style={styles.hint}>{t("points.empty")}</Text>
            ) : null}
            {ledgerEntries.map((row, index) => (
              <FadeInView key={row._id} index={Math.min(index, 8)}>
                <View style={styles.ledgerRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.ledgerKey}>{labelFor(row)}</Text>
                    {row.createdAt ? (
                      <Text style={styles.ruleDesc}>
                        {new Date(row.createdAt).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={[styles.ledgerPts, { color: row.points >= 0 ? c.success : c.danger }]}>
                    {row.points >= 0 ? "+" : ""}
                    {row.points}
                  </Text>
                </View>
              </FadeInView>
            ))}
            {ledgerQuery.hasNextPage ? (
              <Button
                label={t("points.loadMore")}
                variant="secondary"
                onPress={() => void ledgerQuery.fetchNextPage()}
                loading={ledgerQuery.isFetchingNextPage}
                style={{ marginTop: space.md }}
              />
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: palette.surface },
      backRow: { padding: space.md },
      backText: { color: palette.brandAccent, fontWeight: "600" },
      scroll: { paddingHorizontal: space.md },
      balanceCard: { marginBottom: space.md },
      balanceLabel: { ...typography.caption, color: palette.textMuted },
      balanceValue: { fontSize: 32, fontWeight: "700", color: palette.text, marginTop: 4 },
      hint: { ...typography.bodySm, color: palette.textMuted, marginTop: space.sm },
      sectionTitle: { ...typography.subtitle, color: palette.text, marginBottom: space.sm },
      ruleRow: {
        flexDirection: "row",
        gap: space.md,
        paddingVertical: space.sm,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: palette.border,
      },
      rulePts: { fontWeight: "700", color: palette.brandAccent, width: 36 },
      ruleLabel: { ...typography.bodyMdStrong, color: palette.text },
      ruleDesc: { ...typography.caption, color: palette.textMuted },
      ledgerRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        paddingVertical: 8,
      },
      ledgerKey: { ...typography.bodySm, color: palette.text },
      tabRow: { flexDirection: "row", gap: space.sm, marginBottom: space.md },
      tab: { flex: 1, paddingVertical: 10, borderRadius: radii.md, alignItems: "center", borderWidth: 1, borderColor: palette.border },
      tabActive: { backgroundColor: palette.brandAccent, borderColor: palette.brandAccent },
      tabText: { fontWeight: "600", color: palette.text },
      tabTextActive: { color: "#fff" },
      track: { height: 8, borderRadius: 4, backgroundColor: palette.border, overflow: "hidden", marginVertical: space.sm },
      fill: { height: 8, borderRadius: 4, backgroundColor: palette.brandAccent },
      filterRow: { flexDirection: "row", gap: space.sm, marginBottom: space.md },
      chip: { paddingHorizontal: space.md, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: palette.border },
      chipActive: { backgroundColor: palette.brandAccent, borderColor: palette.brandAccent },
      chipText: { color: palette.text, fontWeight: "600" },
      chipTextActive: { color: "#fff" },
      stepperRow: { flexDirection: "row", alignItems: "center", gap: space.md, marginTop: space.sm },
      stepBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1,
        borderColor: palette.border,
      },
      stepBtnText: { ...typography.titleMd, color: palette.text },
      stepValue: { fontSize: 22, fontWeight: "700", color: palette.text, minWidth: 56, textAlign: "center" },
      maxBtn: { paddingHorizontal: space.md, paddingVertical: 8, borderRadius: 16, backgroundColor: palette.brandAccent },
      maxBtnText: { color: "#fff", fontWeight: "700" },
      ledgerPts: { fontWeight: "600" },
    })
  );
}
