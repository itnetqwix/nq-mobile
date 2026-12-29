import { useNavigation } from "@react-navigation/native";
import { ErrorState } from "@/components/ui/ErrorState";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useMemo, useState } from "react";
import { ActivityIndicator, Alert } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AppText, ScreenContainer, SegmentedControl, StaggerIn } from "../../../components/ui";
import { useAuth } from "../../auth/context/AuthContext";
import { fetchStorageInfo } from "../../home/api/homeApi";
import { queryKeys } from "../../../lib/queryKeys";
import { planBullets, type PlanDisplayRole } from "../../../lib/locker/planDisplay";
import { StackSwipeBackShell } from "../../../navigation/StackSwipeBackShell";
import { AccountType } from "../../../constants/accountType";
import { space, useThemeColors } from "../../../theme";
import { useStorageCheckoutFlow, type StorageCheckoutInterval } from "../hooks/useStorageCheckoutFlow";
import { openShellSurface } from "../../../navigation/openShellSurface";
import { canPurchaseLockerPlans } from "../../../config/storePolicy";
import { PlanCard } from "../components/storage/PlanCard";
import { PlanComparisonTable } from "../components/storage/PlanComparisonTable";
import { PlanDetailsSheet } from "../components/storage/PlanDetailsSheet";
import { StorageUsageCard } from "../components/storage/StorageUsageCard";
import { ManagePlanCard } from "../components/storage/ManagePlanCard";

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
  const { accountType } = useAuth();
  const isTrainer = accountType === AccountType.TRAINER;
  const canBuy = canPurchaseLockerPlans();
  const { busyPlanId, subscribe } = useStorageCheckoutFlow();
  const [interval, setInterval] = useState<StorageCheckoutInterval>("monthly");
  const [detailsPlanId, setDetailsPlanId] = useState<string | null>(null);

  const q = useQuery({
    queryKey: queryKeys.storage.info,
    queryFn: fetchStorageInfo,
  });

  const info = q.data;
  const used = info?.usedBytes ?? 0;
  const quota = info?.quotaBytes ?? 2 * 1024 * 1024 * 1024;
  const pct = quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0;
  const walletEnabled = canBuy && (info?.paymentMethods ?? ["card"]).includes("wallet");
  const periodLabel = formatPeriod(info?.periodEnd);
  const intervalLabel =
    info?.billingInterval === "yearly"
      ? "Yearly"
      : info?.billingInterval === "monthly"
        ? "Monthly"
        : info?.billingInterval === "one_time"
          ? "Prepaid"
          : null;
  const periodCopy = periodLabel
    ? info?.billingStatus === "past_due"
      ? `Payment failed: update your card. Access continues until ${periodLabel}`
      : info?.renews
        ? `Auto-renews ${intervalLabel ? `(${intervalLabel}) ` : ""}on ${periodLabel}`
        : info?.willRevertToFree
          ? `Expires on ${periodLabel}, reverts to Free`
          : `Current period ends ${periodLabel}`
    : info?.billingStatus === "past_due"
      ? "Payment failed: update your card to keep your Locker plan"
      : null;

  const displayRole: PlanDisplayRole =
    info?.role === "trainer" || isTrainer ? "trainer" : "trainee";

  const paidPlans = useMemo(
    () => (info?.plans ?? []).filter((p) => p.id !== "free"),
    [info?.plans]
  );
  const allPlans = info?.plans ?? [];
  const detailsPlan = paidPlans.find((p) => p.id === detailsPlanId);
  const detailsCopy = detailsPlan ? planBullets(detailsPlan, displayRole) : null;

  const onSelectPlan = async (planId: string, paymentMethod: "card" | "wallet") => {
    if (planId === "free" || planId === info?.planId) return;
    setDetailsPlanId(null);
    const result = await subscribe(planId, interval, paymentMethod);
    if (result.ok && "scheduled" in result && result.scheduled) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.storage.all });
      const when = result.scheduled.effectiveAt ? formatPeriod(result.scheduled.effectiveAt) : null;
      const over = result.scheduled.overQuotaBytes
        ? ` You'll be over the new limit, so you won't be able to add new uploads until you free up space. Nothing is deleted.`
        : "";
      Alert.alert(
        "Plan change scheduled",
        `You keep your current plan until ${when ?? "the end of this period"}, then switch. No charge now.${over}`
      );
      return;
    }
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
        {q.isError && !info ? (
          <ErrorState onRetry={() => void q.refetch()} />
        ) : q.isLoading ? (
          <ActivityIndicator color={c.brandNavy} />
        ) : (
          <StorageUsageCard
            info={info}
            used={used}
            quota={quota}
            pct={pct}
            isTrainer={isTrainer}
            periodCopy={periodCopy}
            onUpdateCard={() => openShellSurface(navigation as any, { surfaceId: "wallet" })}
          />
        )}

        <ManagePlanCard info={info} />

        {!canBuy ? (
          <AppText variant="bodySm" tone="muted" style={{ marginBottom: space.md }}>
            {t("plans.summary.manageOnWeb", {
              defaultValue: "Plan changes aren't available in the app.",
            })}
          </AppText>
        ) : null}

        {/* iOS: usage only. No prices, plan cards, or purchase path (Guideline 3.1.1). */}
        {canBuy && allPlans.length > 0 ? (
          <PlanComparisonTable plans={allPlans} currentPlanId={info?.planId} interval={interval} isTrainer={displayRole === "trainer"} />
        ) : null}

        {canBuy ? (
        <StaggerIn index={3} style={{ marginBottom: space.md }}>
          <SegmentedControl<StorageCheckoutInterval>
            options={[
              { key: "monthly", label: t("storage.interval.monthly") },
              { key: "yearly", label: t("storage.interval.yearly") },
            ]}
            value={interval}
            onChange={setInterval}
          />
          {interval === "yearly" ? (
            <AppText variant="caption" style={{ color: c.success, marginTop: space.sm }}>
              {t("storage.yearlySavings")}
            </AppText>
          ) : null}
        </StaggerIn>
        ) : null}

        {canBuy ? paidPlans.map((plan, index) => (
          <PlanCard
            key={plan.id}
            plan={plan}
            index={index}
            interval={interval}
            currentPlanId={info?.planId}
            walletEnabled={walletEnabled}
            busy={busyPlanId === plan.id}
            onDetails={() => setDetailsPlanId(plan.id)}
            onSelect={(method) => void onSelectPlan(plan.id, method)}
          />
        )) : null}
      </ScreenContainer>

      <PlanDetailsSheet
        plan={detailsPlan}
        copy={detailsCopy}
        interval={interval}
        currentPlanId={info?.planId}
        busy={!!detailsPlan && busyPlanId === detailsPlan.id}
        onClose={() => setDetailsPlanId(null)}
        onSelect={() => detailsPlan && void onSelectPlan(detailsPlan.id, "card")}
      />
    </StackSwipeBackShell>
  );
}
