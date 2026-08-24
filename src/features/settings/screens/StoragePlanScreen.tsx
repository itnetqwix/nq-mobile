import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Button, Card, ScreenContainer, SectionHeader } from "../../../components/ui";
import { fetchStorageInfo } from "../../home/api/homeApi";
import { queryKeys } from "../../../lib/queryKeys";
import { StackSwipeBackShell } from "../../../navigation/StackSwipeBackShell";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { useStorageCheckoutFlow, type StorageCheckoutInterval } from "../hooks/useStorageCheckoutFlow";

function formatGb(bytes: number): string {
  const gb = bytes / (1024 * 1024 * 1024);
  return gb >= 10 ? `${Math.round(gb)} GB` : `${gb.toFixed(1)} GB`;
}

function formatPeriod(value?: string | null): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function StoragePlanScreen() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const { busy, busyPlanId, subscribe } = useStorageCheckoutFlow();
  const [interval, setInterval] = useState<StorageCheckoutInterval>("monthly");
  const [pendingPlanId, setPendingPlanId] = useState<string | null>(null);

  const q = useQuery({
    queryKey: queryKeys.storage.info,
    queryFn: fetchStorageInfo,
  });

  const info = q.data;
  const used = info?.usedBytes ?? 0;
  const quota = info?.quotaBytes ?? 2 * 1024 * 1024 * 1024;
  const pct = quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0;
  const walletEnabled = (info?.paymentMethods ?? ["card"]).includes("wallet");
  const periodLabel = formatPeriod(info?.periodEnd);
  const periodCopy = periodLabel
    ? info?.renews
      ? `Renews on ${periodLabel}`
      : info?.willRevertToFree
        ? `Expires on ${periodLabel} — reverts to Free`
        : `Current period ends ${periodLabel}`
    : null;

  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      barTrack: {
        height: 10,
        borderRadius: radii.pill,
        backgroundColor: palette.surfaceMuted,
        overflow: "hidden",
        marginTop: space.sm,
      },
      barFill: { height: "100%", backgroundColor: palette.brandNavy },
      segment: {
        flexDirection: "row",
        padding: 4,
        borderRadius: radii.md,
        backgroundColor: palette.surfaceMuted,
        marginBottom: space.md,
      },
      segBtn: { flex: 1, paddingVertical: 8, borderRadius: radii.sm, alignItems: "center" },
      segOn: { backgroundColor: palette.surfaceElevated },
      planCard: {
        borderWidth: 1,
        borderColor: palette.border,
        borderRadius: radii.lg,
        padding: space.md,
        marginBottom: space.sm,
        gap: 4,
      },
      planCardCurrent: { borderColor: palette.brandNavy, backgroundColor: palette.brandSubtle },
      planRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
      actions: { flexDirection: "row", gap: space.sm, marginTop: space.sm },
    })
  );

  const paidPlans = useMemo(
    () => (info?.plans ?? []).filter((p) => p.id !== "free"),
    [info?.plans]
  );

  const onSelectPlan = async (planId: string, paymentMethod: "card" | "wallet") => {
    if (planId === "free" || planId === info?.planId) return;
    setPendingPlanId(planId);
    const result = await subscribe(planId, interval, paymentMethod).finally(() => {
      setPendingPlanId(null);
    });
    if (result.ok) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.storage.all });
      const end =
        "periodEnd" in result && result.periodEnd
          ? formatPeriod(result.periodEnd)
          : periodLabel;
      Alert.alert(
        t("storage.upgradedTitle"),
        end
          ? `${t("storage.upgradedBody")} Through ${end}.`
          : t("storage.upgradedBody")
      );
      return;
    }
    if ("canceled" in result && result.canceled) return;
    Alert.alert(t("storage.checkoutError"), result.message ?? t("storage.checkoutError"));
  };

  return (
    <StackSwipeBackShell>
      <ScreenContainer scroll padding="md">
        <SectionHeader label={t("storage.title")} />
        {q.isLoading ? (
          <ActivityIndicator color={c.brandNavy} />
        ) : (
          <Card variant="outlined" padding="md" style={{ marginBottom: space.md }}>
            <Text
              style={[
                typography.label,
                {
                  color: c.brandTextOn,
                  backgroundColor: c.brandNavy,
                  alignSelf: "flex-start",
                  paddingHorizontal: 10,
                  paddingVertical: 3,
                  borderRadius: 999,
                  overflow: "hidden",
                  marginBottom: 8,
                  fontWeight: "700",
                },
              ]}
            >
              {(info?.planLabel ?? "Free").toUpperCase()}
            </Text>
            <Text style={[typography.bodySm, { color: c.textMuted }]}>{t("storage.usage")}</Text>
            <Text style={[typography.titleMd, { color: c.text, marginTop: 4 }]}>
              {formatGb(used)} / {formatGb(quota)}
            </Text>
            <View style={styles.barTrack}>
              <View style={[styles.barFill, { width: `${pct}%` }]} />
            </View>
            <Text style={[typography.caption, { color: c.textMuted, marginTop: 6 }]}>
              {t("storage.currentPlan", { plan: info?.planLabel ?? "Free" })}
              {info?.billingInterval ? ` · ${info.billingInterval}` : ""}
            </Text>
            {periodCopy ? (
              <Text style={[typography.caption, { color: c.text, marginTop: 4, fontWeight: "600" }]}>
                {periodCopy}
              </Text>
            ) : null}
            <Text style={[typography.caption, { color: c.textMuted, marginTop: 6 }]}>
              {info?.recordingEnabled
                ? "Live recording included — the other person must also be Plus+."
                : "Upgrade to Plus to record lessons (the other person must be Plus+ too)."}
            </Text>
          </Card>
        )}

        <View style={styles.segment}>
          {(["monthly", "yearly"] as const).map((iv) => (
            <Pressable
              key={iv}
              style={[styles.segBtn, interval === iv && styles.segOn]}
              onPress={() => setInterval(iv)}
            >
              <Text
                style={[
                  typography.label,
                  { color: interval === iv ? c.brandNavy : c.textMuted, fontWeight: "700" },
                ]}
              >
                {t(`storage.interval.${iv}`)}
              </Text>
            </Pressable>
          ))}
        </View>

        {interval === "yearly" ? (
          <Text style={[typography.caption, { color: c.success, marginBottom: space.sm }]}>
            {t("storage.yearlySavings")}
          </Text>
        ) : null}

        {paidPlans.map((plan) => {
          const price = interval === "yearly" ? plan.yearlyPrice : plan.monthlyPrice;
          const isCurrent = info?.planId === plan.id;
          return (
            <View
              key={plan.id}
              style={[styles.planCard, isCurrent && styles.planCardCurrent]}
            >
              <View style={styles.planRow}>
                <View>
                  <Text style={[typography.titleSm, { color: c.text }]}>{plan.label}</Text>
                  <Text style={[typography.caption, { color: c.textMuted }]}>
                    {formatGb(plan.quotaBytes)}
                  </Text>
                </View>
                <Text style={[typography.titleSm, { color: c.brandNavy }]}>
                  ${price.toFixed(2)}
                  {interval === "monthly" ? t("storage.perMonth") : t("storage.perYear")}
                </Text>
              </View>
              {!isCurrent && plan.id !== "free" ? (
                <View style={styles.actions}>
                  <Button
                    label={
                      busyPlanId === plan.id
                        ? t("common.loading")
                        : t("storage.subscribe")
                    }
                    onPress={() => void onSelectPlan(plan.id, "card")}
                    disabled={busyPlanId === plan.id}
                    size="sm"
                    style={{ flex: 1 }}
                  />
                  {walletEnabled ? (
                    <Button
                      label={busyPlanId === plan.id ? t("common.loading") : "Wallet"}
                      onPress={() => void onSelectPlan(plan.id, "wallet")}
                      disabled={busyPlanId === plan.id}
                      size="sm"
                      variant="secondary"
                      style={{ flex: 1 }}
                    />
                  ) : null}
                </View>
              ) : isCurrent ? (
                <Text style={[typography.caption, { color: c.textMuted, marginTop: 4 }]}>
                  {t("storage.currentBadge")}
                </Text>
              ) : null}
            </View>
          );
        })}

        <Pressable
          onPress={() => navigation.goBack()}
          style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: space.lg }}
        >
          <Ionicons name="chevron-back" size={18} color={c.brandNavy} />
          <Text style={{ color: c.brandNavy, fontWeight: "600" }}>{t("common.back")}</Text>
        </Pressable>
      </ScreenContainer>
    </StackSwipeBackShell>
  );
}
