import { useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { Alert, Platform, StyleSheet, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AppText, Button, Card, Pill, StaggerIn, type ButtonVariant, type PillTone } from "../../../../components/ui";
import { canMentionPlanUpgrade } from "../../../../config/storePolicy";
import { getApiErrorMessage } from "../../../../lib/http/getApiErrorMessage";
import { formatCurrencyMinor } from "../../../../lib/intl/currency";
import { queryKeys } from "../../../../lib/queryKeys";
import { formatStorageGb } from "../../../../lib/storageLimits";
import { radii, space, useThemeColors } from "../../../../theme";
import {
  cancelScheduledStorageChange,
  cancelStoragePlan,
  resumeStoragePlan,
  type StoragePlanInfo,
} from "../../../home/api/homeApi";
import { useAutopayToggle } from "../../../plans/hooks/useAutopayToggle";
import { usePlanWebHandoff } from "../../../plans/hooks/usePlanWebHandoff";
import { formatPlanDate } from "../../../plans/planPromptCopy";
import type { PlanHandoffTarget } from "../../../plans/planHandoff";
import {
  CONTROL_LABEL,
  managePlanActions,
  managePlanControls,
  managePlanInfo,
  planWaitId,
  settingsExpectsChange,
  settingsWaitCopyKeys,
  type ManagePlanControl,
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

const INTERVAL_LABEL = {
  monthly: "storage.interval.monthly",
  yearly: "storage.interval.yearly",
  one_time: "plans.manage.oneTime",
} as const;

/**
 * Everything about the current plan in one place. Stopping or undoing something works right here
 * on every platform; anything that leads to a payment opens the exact web page, on Android only
 * (Apple 3.1.1). What to show and offer is decided in `managePlanActions.ts` (unit-tested).
 */
export function ManagePlanCard({ info }: Props) {
  const c = useThemeColors();
  const { t } = useAppTranslation();
  const queryClient = useQueryClient();
  /** The button that is working, so only that one shows a spinner. */
  const [pressed, setPressed] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const autopay = useAutopayToggle(info);
  const web = usePlanWebHandoff((i) => (i ? planWaitId(i) : null), info ? planWaitId(info).periodKey : null);

  if (!info) return null;

  const plan = managePlanInfo(info);
  const actions = managePlanActions(info, Platform.OS);
  const controls = managePlanControls(info);
  const change = info.scheduledChange;
  const changeDate = formatPlanDate(change?.at);
  const busy = running || autopay.busy || web.busy;
  const { waitState } = web;

  const rows: { label: string; value: string }[] = [
    { label: t("plans.manage.plan"), value: plan.planLabel },
    { label: t("plans.manage.storage"), value: formatStorageGb(plan.quotaBytes) },
  ];
  if (plan.interval) rows.push({ label: t("plans.manage.billing"), value: t(INTERVAL_LABEL[plan.interval]) });
  if (plan.date) rows.push({ label: t(`plans.manage.${plan.date.kind}`), value: formatPlanDate(plan.date.iso) });
  // iOS store builds show no plan price at all, not even the renewal amount; the date is in the row above.
  if (plan.nextCharge && canMentionPlanUpgrade(Platform.OS)) {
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

  const openWeb = (id: string, target: PlanHandoffTarget) => {
    setPressed(id);
    void web.goToWeb(target, planWaitId(info), { expectsChange: settingsExpectsChange(target, info) });
  };

  const run = async (call: () => Promise<unknown>) => {
    setRunning(true);
    try {
      await call();
      await queryClient.invalidateQueries({ queryKey: queryKeys.storage.all });
    } catch (e) {
      Alert.alert(t("plans.manage.actionError"), getApiErrorMessage(e));
    } finally {
      setRunning(false);
    }
  };

  const confirmCancel = () => {
    const date = formatPlanDate(info.periodEnd);
    Alert.alert(
      t("plans.manage.cancelTitle", { plan: plan.planLabel }),
      date
        ? t("plans.manage.cancelBody", { plan: plan.planLabel, date })
        : t("plans.manage.cancelBodyNoDate", { plan: plan.planLabel }),
      [
        { text: t("plans.continue.keepPlan"), style: "cancel" },
        { text: t("plans.manage.cancelPlan"), style: "destructive", onPress: () => void run(cancelStoragePlan) },
      ]
    );
  };

  const CONTROL_PRESS: Record<ManagePlanControl, () => void> = {
    keepCurrentPlan: () => void run(cancelScheduledStorageChange),
    resumePlan: () => void run(resumeStoragePlan),
    // Only ever OFF: turning it on is a new charge and is not offered here. Confirms first.
    turnOffAutoRenew: () => autopay.toggle(false),
    cancelPlan: confirmCancel,
  };

  const control = (id: ManagePlanControl, variant: ButtonVariant) =>
    controls.includes(id) ? (
      <Button
        label={t(CONTROL_LABEL[id])}
        variant={variant}
        loading={busy && pressed === id}
        disabled={busy}
        onPress={() => {
          setPressed(id);
          CONTROL_PRESS[id]();
        }}
      />
    ) : null;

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
        <Button label={t("plans.continue.refresh")} disabled={busy} onPress={() => void web.checkAfterReturn()} />
        {phase === "slow" ? (
          <Button
            label={t("plans.continue.openWebAgain")}
            variant="secondary"
            loading={web.busy && pressed === "again"}
            disabled={busy}
            onPress={() => openWeb("again", target)}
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
            label={t(a.labelKey)}
            variant={i === 0 && !controls.includes("resumePlan") ? "primary" : "secondary"}
            loading={web.busy && pressed === a.id}
            disabled={busy}
            onPress={() => openWeb(a.id, a.target)}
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
            {control("keepCurrentPlan", "secondary")}
          </View>
        ) : null}

        {controls.includes("resumePlan") ? <View style={styles.actions}>{control("resumePlan", "primary")}</View> : null}
        {footer}
        {controls.includes("turnOffAutoRenew") || controls.includes("cancelPlan") ? (
          <View style={styles.actions}>
            {control("turnOffAutoRenew", "ghost")}
            {control("cancelPlan", "ghost")}
          </View>
        ) : null}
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
