import { useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { Alert, Linking, StyleSheet, Switch, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { canPurchaseLockerPlans } from "../../../../config/storePolicy";
import { autopayDateLabel, renewalAmountLabel, useAutopayToggle } from "../../../plans/hooks/useAutopayToggle";
import { AppText, Button, Card, StaggerIn } from "../../../../components/ui";
import { getApiErrorMessage } from "../../../../lib/http/getApiErrorMessage";
import { queryKeys } from "../../../../lib/queryKeys";
import { radii, space, useThemeColors } from "../../../../theme";
import {
  cancelStoragePlan,
  createStoragePortalSession,
  resumeStoragePlan,
  cancelScheduledStorageChange,
  type StoragePlanInfo,
} from "../../../home/api/homeApi";

type Props = { info: StoragePlanInfo | undefined };

function fmtDate(value?: string | null): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

/**
 * Plan lifecycle in one place: what is happening to the plan right now and the one
 * action that fits (fix payment, resume, cancel, billing). Driven by the server's
 * `state` + `actions`, so app, web and admin always agree.
 */
export function ManagePlanCard({ info }: Props) {
  const c = useThemeColors();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<null | "cancel" | "resume" | "portal" | "keep">(null);
  const { t } = useAppTranslation();
  const autopay = useAutopayToggle(info);

  const actions = info?.actions;
  const state = info?.state;
  if (!info || !actions) return null;

  const periodEnd = fmtDate(info.periodEnd);
  const graceEnd = fmtDate(info.graceEndsAt);
  const planLabel = info.planLabel || "your plan";

  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.storage.all });

  const run = async (kind: "cancel" | "resume" | "portal" | "keep") => {
    setBusy(kind);
    try {
      if (kind === "cancel") {
        await cancelStoragePlan();
        await refresh();
      } else if (kind === "keep") {
        await cancelScheduledStorageChange();
        await refresh();
      } else if (kind === "resume") {
        await resumeStoragePlan();
        await refresh();
      } else {
        const { url } = await createStoragePortalSession();
        if (url) await Linking.openURL(url);
      }
    } catch (e) {
      Alert.alert("Couldn't complete that", getApiErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const confirmCancel = () =>
    Alert.alert(
      `Cancel ${planLabel}?`,
      `You keep ${planLabel} until ${periodEnd ?? "the end of this period"}. After that you move to Free (2 GB). Your files stay, but you won't be able to add new ones while you're over the Free limit, and recording turns off.`,
      [
        { text: "Keep plan", style: "cancel" },
        { text: "Cancel plan", style: "destructive", onPress: () => void run("cancel") },
      ]
    );

  let headline: string | null = null;
  let body: string | null = null;
  let tone = c.textMuted;
  if (state === "past_due") {
    headline = "Payment didn't go through";
    body = `Update your card to keep ${planLabel}.${graceEnd ? ` Access continues until ${graceEnd}.` : ""}`;
    tone = c.danger;
  } else if (state === "over_quota") {
    headline = "Your locker is full";
    body = "You can still watch everything. Free up space or add storage to upload new videos and recordings.";
    tone = c.danger;
  } else if (state === "canceling") {
    headline = `${planLabel} ends ${periodEnd ?? "soon"}`;
    body = "You'll move to Free after that. Changed your mind? You can resume any time before then.";
    tone = c.warning;
  }

  // One Auto-renew switch replaces the separate Cancel / Resume buttons. Wallet auto-renew is a
  // purchase mechanism, so it is not offered where plans can't be bought (iOS).
  const ap = info.autopay;
  const showAutopay = !!ap?.canToggle && (ap.method === "card" || canPurchaseLockerPlans());
  const apDate = autopayDateLabel(info);
  const apAmount = renewalAmountLabel(info);
  const apSub = ap?.enabled
    ? `${apAmount ? t("plans.autopay.renewsOnAmount", { date: apDate, amount: apAmount }) : t("plans.autopay.renewsOn", { date: apDate })} · ${
        ap.method === "wallet" ? t("plans.autopay.fromWallet") : t("plans.autopay.toCard")
      }`
    : t("plans.autopay.endsOn", { date: apDate });

  const hasAnything =
    headline || info.scheduledChange || showAutopay || actions.canCancel || actions.canResume || (actions.canManageBilling && canPurchaseLockerPlans());
  if (!hasAnything) return null;

  return (
    <StaggerIn index={2}>
      <Card variant="outlined" padding="md" style={styles.card}>
        <AppText variant="bodyMdStrong" style={{ color: c.textHeading }}>
          Manage plan
        </AppText>
        {headline ? (
          <View style={{ marginTop: space.xs }}>
            <AppText variant="captionStrong" style={{ color: tone }}>
              {headline}
            </AppText>
            {body ? (
              <AppText variant="caption" tone="muted" style={{ marginTop: 2 }}>
                {body}
              </AppText>
            ) : null}
          </View>
        ) : null}
        {showAutopay ? (
          <View style={[styles.autopayRow, { backgroundColor: c.surfaceMuted }]}>
            <View style={{ flex: 1 }}>
              <AppText variant="bodyMdStrong" style={{ color: c.textHeading }}>
                {t("plans.autopay.label")}
              </AppText>
              <AppText variant="caption" tone="muted">
                {apSub}
              </AppText>
            </View>
            <Switch
              value={!!ap?.enabled}
              onValueChange={autopay.toggle}
              disabled={autopay.busy || busy !== null}
              accessibilityLabel={t("plans.autopay.a11y")}
              accessibilityState={{ checked: !!ap?.enabled }}
            />
          </View>
        ) : null}
        {info.scheduledChange ? (
          <View style={styles.actions}>
            <AppText style={{ color: c.textMuted, flex: 1 }}>
              {`Moving to ${info.scheduledChange.planLabel} on ${fmtDate(info.scheduledChange.at) ?? "your next renewal"}.`}
            </AppText>
            <Button
              label="Keep my current plan"
              size="sm"
              variant="secondary"
              loading={busy === "keep"}
              disabled={busy !== null}
              onPress={() => void run("keep")}
            />
          </View>
        ) : null}
        <View style={styles.actions}>
          {actions.canResume && !showAutopay ? (
            <Button
              label="Resume plan"
              size="sm"
              loading={busy === "resume"}
              disabled={busy !== null}
              onPress={() => void run("resume")}
            />
          ) : null}
          {actions.canManageBilling && canPurchaseLockerPlans() ? (
            <Button
              label={state === "past_due" ? "Update payment method" : "Billing & invoices"}
              size="sm"
              variant={state === "past_due" ? "primary" : "secondary"}
              loading={busy === "portal"}
              disabled={busy !== null}
              onPress={() => void run("portal")}
            />
          ) : null}
          {actions.canCancel && !showAutopay ? (
            <Button
              label="Cancel plan"
              size="sm"
              variant="ghost"
              loading={busy === "cancel"}
              disabled={busy !== null}
              onPress={confirmCancel}
            />
          ) : null}
        </View>
      </Card>
      {autopay.pinModal}
    </StaggerIn>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.xl, marginBottom: space.md },
  actions: { marginTop: space.smd, gap: space.sm },
  autopayRow: {
    marginTop: space.smd,
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    padding: space.md,
    borderRadius: radii.lg,
  },
});
