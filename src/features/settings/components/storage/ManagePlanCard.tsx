import { useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { Alert, Platform, StyleSheet, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AppText, Button, Card, Pill, StaggerIn, type PillTone } from "../../../../components/ui";
import { canHandOffPlanToWeb } from "../../../../config/storePolicy";
import { getApiErrorMessage } from "../../../../lib/http/getApiErrorMessage";
import { formatCurrencyMinor } from "../../../../lib/intl/currency";
import { queryKeys } from "../../../../lib/queryKeys";
import { formatStorageGb } from "../../../../lib/storageLimits";
import { radii, space, useThemeColors } from "../../../../theme";
import { cancelScheduledStorageChange, type StoragePlanInfo } from "../../../home/api/homeApi";
import { usePlanWebHandoff } from "../../../plans/hooks/usePlanWebHandoff";
import { formatPlanDate } from "../../../plans/planPromptCopy";
import {
  managePlanActions,
  managePlanInfo,
  planWaitId,
  settingsWaitCopyKeys,
  type ManagePlanActionId,
  type ManagePlanStatus,
} from "../../lib/managePlanActions";

type Props = { info: StoragePlanInfo | undefined };

const STATUS_TONE: Record<ManagePlanStatus, PillTone> = {
  active: "success",
  notRenewing: "warning",
  paymentFailed: "danger",
  renewalFailed: "danger",
  ended: "neutral",
};

const ACTION_LABEL: Record<ManagePlanActionId, string> = {
  updatePayment: "plans.continue.updatePayment",
  keepPlan: "plans.continue.keepPlan",
  renew: "plans.continue.renew",
  turnOnAutoRenew: "plans.manage.turnOnAutoRenew",
  manageAutoRenew: "plans.continue.manage",
  billing: "plans.manage.billingInvoices",
  changePlan: "plans.manage.changePlan",
  choosePlan: "plans.continue.choosePlan",
};

const INTERVAL_LABEL = {
  monthly: "storage.interval.monthly",
  yearly: "storage.interval.yearly",
  one_time: "plans.manage.oneTime",
} as const;

/**
 * Everything about the current plan in one place. Android buttons open the exact web page, signed
 * in; iOS shows the same facts and nothing to tap (Apple 3.1.1). What to show and offer is decided
 * in `managePlanActions.ts` (unit-tested).
 */
export function ManagePlanCard({ info }: Props) {
  const c = useThemeColors();
  const { t } = useAppTranslation();
  const queryClient = useQueryClient();
  const [keeping, setKeeping] = useState(false);
  const web = usePlanWebHandoff((i) => (i ? planWaitId(i) : null), info ? planWaitId(info).periodKey : null);

  if (!info) return null;

  const plan = managePlanInfo(info);
  const actions = managePlanActions(info, Platform.OS);
  const change = info.scheduledChange;
  const changeDate = formatPlanDate(change?.at);
  const busy = keeping || web.busy;
  const { waitState } = web;

  const rows: { label: string; value: string }[] = [
    { label: t("plans.manage.plan"), value: plan.planLabel },
    { label: t("plans.manage.storage"), value: formatStorageGb(plan.quotaBytes) },
  ];
  if (plan.interval) rows.push({ label: t("plans.manage.billing"), value: t(INTERVAL_LABEL[plan.interval]) });
  if (plan.date) rows.push({ label: t(`plans.manage.${plan.date.kind}`), value: formatPlanDate(plan.date.iso) });
  if (plan.nextCharge) {
    rows.push({
      label: t("plans.manage.nextCharge"),
      value: formatCurrencyMinor(plan.nextCharge.amountCents, { currency: plan.nextCharge.currency }),
    });
  }
  if (plan.paidWith) rows.push({ label: t("plans.manage.paidWith"), value: t(`plans.manage.${plan.paidWith}`) });
  if (plan.autoRenew !== null) {
    rows.push({ label: t("plans.autopay.label"), value: t(plan.autoRenew ? "plans.manage.on" : "plans.manage.off") });
  }

  const notes: string[] = [];
  if (plan.status === "paymentFailed") notes.push(t("plans.continue.info.paymentFailed", { plan: plan.planLabel }));
  if (plan.status === "renewalFailed") notes.push(t("plans.continue.info.autopayFailed", { plan: plan.planLabel }));
  if (plan.status === "ended") {
    const lapsed = info.plans.find((p) => p.id === info.lapsedPlan)?.label ?? "";
    if (lapsed) notes.push(t("plans.continue.info.ended", { plan: lapsed }));
  }
  if (info.actions?.uploadsBlocked) notes.push(t("plans.manage.lockerFull"));

  const keepCurrentPlan = async () => {
    setKeeping(true);
    try {
      await cancelScheduledStorageChange();
      await queryClient.invalidateQueries({ queryKey: queryKeys.storage.all });
    } catch (e) {
      Alert.alert(t("plans.manage.keepError"), getApiErrorMessage(e));
    } finally {
      setKeeping(false);
    }
  };

  let footer: React.ReactNode = null;
  if (waitState.phase !== "idle") {
    const { phase, target } = waitState;
    const copy = settingsWaitCopyKeys(phase, target, info);
    footer = (
      <View style={styles.actions}>
        <View accessibilityLiveRegion="polite">
          <AppText variant="bodyMdStrong" style={{ color: c.textHeading }}>
            {t(copy.title)}
          </AppText>
          <AppText variant="caption" tone="muted">
            {t(copy.body)}
          </AppText>
        </View>
        <Button label={t("plans.continue.refresh")} loading={busy} disabled={busy} onPress={() => void web.checkAfterReturn()} />
        {phase === "slow" ? (
          <Button
            label={t("plans.continue.openWebAgain")}
            variant="secondary"
            disabled={busy}
            onPress={() => void web.goToWeb(target, planWaitId(info))}
          />
        ) : null}
        <Button label={t("common.cancel")} variant="ghost" disabled={busy} onPress={web.cancelWait} />
      </View>
    );
  } else if (actions.length > 0) {
    footer = (
      <View style={styles.actions}>
        {actions.map((a, i) => (
          <Button
            key={a.id}
            label={t(ACTION_LABEL[a.id])}
            variant={i === 0 ? "primary" : "secondary"}
            disabled={busy}
            onPress={() => void web.goToWeb(a.target, planWaitId(info))}
          />
        ))}
      </View>
    );
  }

  return (
    <StaggerIn index={2}>
      <Card variant="outlined" padding="md" style={styles.card}>
        <AppText variant="bodyMdStrong" accessibilityRole="header" style={{ color: c.textHeading }}>
          {t("plans.manage.title")}
        </AppText>

        <View style={styles.rows}>
          <View style={styles.row}>
            <AppText variant="bodySm" tone="muted" style={styles.label}>
              {t("plans.manage.statusLabel")}
            </AppText>
            <Pill label={t(`plans.manage.status.${plan.status}`)} tone={STATUS_TONE[plan.status]} />
          </View>
          {rows.map((r) => (
            <View key={r.label} style={styles.row} accessible accessibilityLabel={`${r.label}: ${r.value}`}>
              <AppText variant="bodySm" tone="muted" style={styles.label}>
                {r.label}
              </AppText>
              <AppText variant="captionStrong" style={[styles.value, { color: c.textHeading }]}>
                {r.value}
              </AppText>
            </View>
          ))}
        </View>

        {notes.map((note) => (
          <AppText key={note} variant="caption" tone="muted" style={styles.note}>
            {note}
          </AppText>
        ))}

        {change ? (
          <View style={styles.actions}>
            <AppText variant="caption" tone="muted">
              {changeDate
                ? t("plans.manage.scheduled", { plan: change.planLabel, date: changeDate })
                : t("plans.manage.scheduledNextRenewal", { plan: change.planLabel })}
            </AppText>
            {canHandOffPlanToWeb(Platform.OS) ? (
              <Button
                label={t("plans.manage.keepCurrent")}
                variant="secondary"
                loading={keeping}
                disabled={busy}
                onPress={() => void keepCurrentPlan()}
              />
            ) : null}
          </View>
        ) : null}

        {footer}
      </Card>
    </StaggerIn>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.xl, marginBottom: space.md },
  rows: { marginTop: space.smd, gap: space.sm },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
  label: { flexShrink: 1 },
  value: { flexShrink: 1, textAlign: "right" },
  note: { marginTop: space.smd },
  actions: { marginTop: space.smd, gap: space.sm },
});
