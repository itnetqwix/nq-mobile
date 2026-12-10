import { useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AppText, Button, Icon, Pill, SegmentedControl, Sheet, Skeleton, UsageBar } from "../../../components/ui";
import { AccountType } from "../../../constants/accountType";
import { haptics } from "../../../lib/haptics";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import {
  formatPlanSubtitle,
  planBullets,
  planChangeCta,
  RECOMMENDED_STORAGE_PLAN_ID,
  type PlanDisplayRole,
} from "../../../lib/locker/planDisplay";
import { useCountUp } from "../../../lib/motion/useCountUp";
import { queryKeys } from "../../../lib/queryKeys";
import { formatStorageGb } from "../../../lib/storageLimits";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import { canPurchaseLockerPlans } from "../../../config/storePolicy";
import { radii, space, useThemeColors } from "../../../theme";
import { useAuth } from "../../auth/context/AuthContext";
import { fetchStorageInfo, resumeStoragePlan, type StoragePlanInfo } from "../../home/api/homeApi";
import { useStorageCheckoutFlow, type StorageCheckoutInterval } from "../../settings/hooks/useStorageCheckoutFlow";
import type { PlanOpenReason } from "../PlanSheetContext";

type Plan = StoragePlanInfo["plans"][number];

type Props = {
  visible: boolean;
  reason: PlanOpenReason;
  /** Tier the triggering prompt recommended; preselected when it is a real paid plan. */
  suggestedPlanId?: string | null;
  onClose: () => void;
};

/** Smallest paid plan that holds the user's current usage with headroom; falls back to the recommended plan. */
function pickSuggestedPlan(plans: Plan[], usedBytes: number, currentPlanId?: string): Plan | undefined {
  const paid = plans.filter((p) => p.id !== "free" && p.id !== currentPlanId);
  const fits = paid
    .filter((p) => p.quotaBytes >= usedBytes * 1.5)
    .sort((a, b) => a.quotaBytes - b.quotaBytes)[0];
  return fits ?? paid.find((p) => p.id === RECOMMENDED_STORAGE_PLAN_ID) ?? paid[0];
}

function SuccessMoment({ quotaBytes, onDone }: { quotaBytes: number; onDone: () => void }) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const reduceMotion = useReduceMotion();
  const scale = useSharedValue(reduceMotion ? 1 : 0.4);
  const gb = useCountUp(Math.round(quotaBytes / (1024 * 1024 * 1024)));

  useEffect(() => {
    haptics.success();
    if (!reduceMotion) scale.value = withSpring(1, { damping: 12, stiffness: 180 });
  }, [reduceMotion, scale]);

  const badge = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <View style={styles.success}>
      <Animated.View style={[styles.successBadge, { backgroundColor: c.brandSubtle }, badge]}>
        <Icon name="checkmark-circle" size={44} color={c.success} />
      </Animated.View>
      <AppText variant="titleMd" style={{ color: c.textHeading, textAlign: "center" }}>
        {t("plans.success.title")}
      </AppText>
      <AppText variant="bodyMd" tone="muted" style={{ textAlign: "center" }}>
        {t("plans.success.body", { gb })}
      </AppText>
      <Button label={t("plans.success.done")} onPress={onDone} style={{ alignSelf: "stretch" }} />
    </View>
  );
}

/**
 * The single purchase surface for Locker plans. Opens as a bottom sheet from
 * wherever the user hit the limit, with the plan that fits them preselected.
 */
export function PlanSheet({ visible, reason, suggestedPlanId, onClose }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const queryClient = useQueryClient();
  const { accountType } = useAuth();
  const { busyPlanId, subscribe } = useStorageCheckoutFlow();
  const [interval, setInterval] = useState<StorageCheckoutInterval>("monthly");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [done, setDone] = useState<{ quotaBytes: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resuming, setResuming] = useState(false);

  const q = useQuery({
    queryKey: queryKeys.storage.info,
    queryFn: fetchStorageInfo,
    enabled: visible,
  });
  const info = q.data;
  const plans = info?.plans ?? [];
  const paidPlans = useMemo(() => plans.filter((p) => p.id !== "free"), [plans]);
  const used = info?.usedBytes ?? 0;
  const quota = info?.quotaBytes ?? 0;
  const pct = quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0;
  const walletEnabled = canPurchaseLockerPlans() && (info?.paymentMethods ?? ["card"]).includes("wallet");
  const role: PlanDisplayRole = info?.role === "trainer" || accountType === AccountType.TRAINER ? "trainer" : "trainee";

  useEffect(() => {
    if (!visible) return;
    setDone(null);
    setError(null);
  }, [visible]);

  useEffect(() => {
    if (!visible || selectedId || !info) return;
    // Renewing means the CURRENT plan is a valid (and the expected) choice.
    const renewing = reason === "endingSoon" || reason === "pastDue";
    const hinted = plans.find(
      (p) => p.id === suggestedPlanId && p.id !== "free" && (renewing || p.id !== info.planId)
    );
    // A hint only wins if it can hold current usage with headroom; otherwise fit-by-usage decides.
    const hintFits = hinted && hinted.quotaBytes >= used * 1.2;
    setSelectedId((hintFits ? hinted : pickSuggestedPlan(plans, used, info.planId))?.id ?? null);
  }, [visible, selectedId, info, plans, used, suggestedPlanId, reason]);

  const selected = paidPlans.find((p) => p.id === selectedId);
  const price = selected ? (interval === "yearly" ? selected.yearlyPrice : selected.monthlyPrice) : 0;
  const isCurrent = !!selected && selected.id === info?.planId;
  // Same plan: a card subscription that renews itself needs nothing; one that is cancelling can be
  // resumed (no charge); a prepaid/wallet plan can be renewed early and the days stack.
  const renewMode: "none" | "resume" | "renew" = !isCurrent
    ? "none"
    : info?.actions?.canResume
      ? "resume"
      : info?.autopay?.method === "card" && info.autopay.enabled
        ? "none"
        : "renew";
  const blockedCurrent = isCurrent && renewMode === "none";
  const busy = !!selected && (busyPlanId === selected.id || resuming);
  const endDate = info?.periodEnd ? new Date(info.periodEnd) : null;
  const hasDaysLeft = !!endDate && endDate.getTime() > Date.now();

  const resume = async () => {
    if (!selected) return;
    setError(null);
    setResuming(true);
    try {
      await resumeStoragePlan();
      void queryClient.invalidateQueries({ queryKey: queryKeys.storage.all });
      setDone({ quotaBytes: selected.quotaBytes });
    } catch (e) {
      haptics.error();
      setError(getApiErrorMessage(e, t("storage.checkoutError")));
    } finally {
      setResuming(false);
    }
  };

  const buy = async (method: "card" | "wallet") => {
    if (!selected || blockedCurrent) return;
    setError(null);
    const result = await subscribe(selected.id, interval, method);
    if (result.ok) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.storage.all });
      setDone({ quotaBytes: selected.quotaBytes });
      return;
    }
    if ("canceled" in result && result.canceled) return;
    haptics.error();
    setError(result.message ?? t("storage.checkoutError"));
  };

  const close = () => {
    setSelectedId(null);
    onClose();
  };

  const reasonNs = ["nextTier", "endingSoon", "winBack"].includes(reason)
    ? "plans.upsell.reason"
    : "plans.reason";
  const headline = t(`${reasonNs}.${reason}.title`);
  const sub = t(`${reasonNs}.${reason}.body`);

  return (
    <Sheet
      visible={visible}
      onClose={close}
      title={done ? undefined : headline}
      description={done ? undefined : sub}
      showClose
      footer={
        done || !selected ? null : (
          <View style={styles.footer}>
            {error ? (
              <AppText variant="caption" style={{ color: c.danger }}>
                {error}
              </AppText>
            ) : null}
            {renewMode === "resume" ? (
              <Button
                label={busy ? t("common.loading") : t("plans.renew.resume")}
                onPress={() => void resume()}
                disabled={busy}
                loading={busy}
              />
            ) : (
              <>
                <Button
                  label={
                    busy
                      ? t("common.loading")
                      : `${renewMode === "renew" ? t("plans.renew.cta") : planChangeCta(info?.planId, selected.id)} · $${price.toFixed(2)}${
                          interval === "monthly" ? t("storage.perMonth") : t("storage.perYear")
                        }`
                  }
                  onPress={() => void buy("card")}
                  disabled={busy || blockedCurrent}
                  loading={busy}
                />
                {walletEnabled && !blockedCurrent ? (
                  <Button
                    label={t("plans.payWithWallet")}
                    variant="secondary"
                    onPress={() => void buy("wallet")}
                    disabled={busy}
                  />
                ) : null}
              </>
            )}
            {renewMode === "renew" && hasDaysLeft && endDate ? (
              <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>
                {walletEnabled
                  ? `${t("plans.renew.adds", { days: interval === "yearly" ? 365 : 30, date: endDate.toLocaleDateString() })} ${t("plans.renew.cardStartsToday")}`
                  : t("plans.renew.cardStartsToday")}
              </AppText>
            ) : null}
            <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>
              {t("plans.cancelAnytime")}
            </AppText>
          </View>
        )
      }
    >
      {done ? (
        <SuccessMoment quotaBytes={done.quotaBytes} onDone={close} />
      ) : q.isLoading || !info ? (
        <View style={{ gap: space.sm }}>
          <Skeleton width="100%" height={44} />
          <Skeleton width="100%" height={72} />
          <Skeleton width="100%" height={72} />
        </View>
      ) : (
        <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
          <View style={[styles.usage, { backgroundColor: c.surfaceMuted }]}>
            <View style={styles.usageRow}>
              <AppText variant="captionStrong" tone="muted">
                {t("plans.yourLocker")}
              </AppText>
              <AppText variant="captionStrong" style={{ color: c.textHeading }}>
                {formatStorageGb(used)} / {formatStorageGb(quota)}
              </AppText>
            </View>
            <UsageBar pct={pct} height={8} color={pct >= 90 ? c.danger : undefined} />
          </View>

          <SegmentedControl<StorageCheckoutInterval>
            options={[
              { key: "monthly", label: t("storage.interval.monthly") },
              { key: "yearly", label: t("storage.interval.yearly") },
            ]}
            value={interval}
            onChange={(v) => {
              haptics.select();
              setInterval(v);
            }}
          />
          {interval === "yearly" ? (
            <AppText variant="caption" style={{ color: c.success, marginTop: space.sm }}>
              {t("storage.yearlySavings")}
            </AppText>
          ) : null}

          <View style={{ marginTop: space.md, gap: space.sm }}>
            {paidPlans.map((plan) => {
              const active = plan.id === selectedId;
              const current = plan.id === info.planId;
              const p = interval === "yearly" ? plan.yearlyPrice : plan.monthlyPrice;
              return (
                <Pressable
                  key={plan.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    haptics.select();
                    setSelectedId(plan.id);
                  }}
                  style={[
                    styles.plan,
                    { borderColor: active ? c.brandNavy : c.border, backgroundColor: active ? c.brandSubtle : c.surfaceElevated },
                    active && { borderWidth: 1.5 },
                  ]}
                >
                  <View style={{ flex: 1, gap: space.xxs }}>
                    <View style={styles.planTitle}>
                      <AppText variant="bodyMdStrong" style={{ color: c.textHeading }}>
                        {plan.label}
                      </AppText>
                      {current ? (
                        <Pill label={t("storage.currentBadge")} tone="success" />
                      ) : plan.id === RECOMMENDED_STORAGE_PLAN_ID ? (
                        <Pill label={t("plans.popular")} tone="info" />
                      ) : null}
                    </View>
                    <AppText variant="caption" tone="muted">
                      {formatPlanSubtitle(plan)}
                    </AppText>
                  </View>
                  <AppText variant="amountMd" style={{ color: c.brandNavy }}>
                    ${p.toFixed(2)}
                  </AppText>
                </Pressable>
              );
            })}
          </View>

          {selected ? (
            <View style={styles.benefits}>
              <AppText variant="captionStrong" tone="muted">
                {t("plans.whatYouGet", { plan: selected.label })}
              </AppText>
              {selected.quotaBytes > quota ? (
                <AppText variant="caption" style={{ color: c.success }}>
                  {t("plans.upsell.addsStorage", { gb: Math.round((selected.quotaBytes - quota) / (1024 * 1024 * 1024)) })}
                </AppText>
              ) : null}
              {planBullets(selected, role).features.map((f) => (
                <View key={f} style={styles.benefit}>
                  <Icon name="checkmark-circle" size={18} color={c.success} />
                  <AppText variant="bodyMd" style={{ flex: 1 }}>
                    {f}
                  </AppText>
                </View>
              ))}
            </View>
          ) : null}
        </ScrollView>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: { maxHeight: 460 },
  usage: { borderRadius: radii.lg, padding: space.smd, gap: space.sm, marginBottom: space.md },
  usageRow: { flexDirection: "row", justifyContent: "space-between" },
  plan: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.xl,
    padding: space.md,
  },
  planTitle: { flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
  benefits: { marginTop: space.md, gap: space.sm },
  benefit: { flexDirection: "row", gap: space.sm, alignItems: "flex-start" },
  footer: { gap: space.sm },
  success: { alignItems: "center", gap: space.md, paddingVertical: space.md },
  successBadge: { width: 88, height: 88, borderRadius: 44, alignItems: "center", justifyContent: "center" },
});
