import React from "react";
import { StyleSheet, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AppText, Button, Card, StaggerIn, UsageBar } from "../../../../components/ui";
import { currentPlanRecordingCopy, storageUsageWarning } from "../../../../lib/locker/planDisplay";
import { formatStorageGb } from "../../../../lib/storageLimits";
import { radii, space, useThemeColors } from "../../../../theme";
import type { StoragePlanInfo } from "../../../home/api/homeApi";

type Props = {
  info: StoragePlanInfo | undefined;
  used: number;
  quota: number;
  pct: number;
  isTrainer: boolean;
  periodCopy: string | null;
  onUpdateCard: () => void;
};

/** Current plan, usage meter, fair-use warning, billing line and recording note. */
export function StorageUsageCard({ info, used, quota, pct, isTrainer, periodCopy, onUpdateCard }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const critical = pct >= 95 || info?.fairUse?.level === "critical";
  const warning = info?.fairUse?.message || storageUsageWarning(pct);
  const barColor = critical ? c.danger : pct >= 80 ? c.warning : c.brandNavy;
  const pastDue = info?.billingStatus === "past_due";

  return (
    <StaggerIn index={1}>
      <Card variant="outlined" padding="md" style={styles.card}>
        <View style={[styles.planPill, { backgroundColor: c.brandNavy }]}>
          <AppText variant="labelStrong" style={{ color: c.brandTextOn }}>
            {(info?.planLabel ?? "Free").toUpperCase()}
          </AppText>
        </View>

        <AppText variant="bodySm" tone="muted" style={styles.usageLabel}>
          {t("storage.usage")}
        </AppText>
        <View style={styles.usageRow}>
          <AppText variant="displaySm" style={{ color: c.textHeading }}>
            {formatStorageGb(used)}
          </AppText>
          <AppText variant="bodyLg" tone="muted">
            {" "}
            / {formatStorageGb(quota)}
          </AppText>
        </View>
        <View style={styles.bar}>
          <UsageBar pct={pct} color={barColor} />
        </View>
        <AppText variant="caption" tone="muted" style={styles.pct}>
          {pct}%
        </AppText>

        {warning ? (
          <AppText
            variant="captionStrong"
            style={{ color: critical ? c.danger : c.warning, marginTop: space.xs }}
          >
            {warning}
          </AppText>
        ) : null}

        <AppText variant="caption" tone="muted" style={styles.line}>
          {t("storage.currentPlan", { plan: info?.planLabel ?? "Free" })}
          {info?.billingInterval ? ` · ${info.billingInterval}` : ""}
        </AppText>
        {isTrainer ? (
          <AppText variant="caption" tone="muted" style={styles.line}>
            Trainer benefits:{" "}
            {info?.entitlements?.featuredByNetqwix ? "Featured listing" : "Standard listing"}
            {" · "}
            {String(info?.entitlements?.analyticsLevel || "basic")} analytics
            {" · "}
            {String(info?.entitlements?.toolsPack || "basic")} tools pack
          </AppText>
        ) : null}
        {periodCopy ? (
          <AppText
            variant="captionStrong"
            style={[styles.line, { color: pastDue ? c.danger : c.text }]}
          >
            {periodCopy}
          </AppText>
        ) : null}
        {pastDue ? (
          <Button
            title={t("storage.updateCardCta", { defaultValue: "Update payment method" })}
            variant="secondary"
            size="sm"
            style={{ marginTop: space.sm }}
            onPress={onUpdateCard}
          />
        ) : null}
        <AppText variant="caption" tone="muted" style={styles.line}>
          {currentPlanRecordingCopy({
            recordingEnabled: info?.recordingEnabled,
            recordingQualityLabel: info?.recordingQualityLabel,
            isTrainer,
          })}
        </AppText>
      </Card>
    </StaggerIn>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.xl, marginBottom: space.md },
  planPill: {
    alignSelf: "flex-start",
    paddingHorizontal: space.smd,
    paddingVertical: space.xs,
    borderRadius: radii.pill,
    marginBottom: space.smd,
  },
  usageLabel: { marginBottom: space.xxs },
  usageRow: { flexDirection: "row", alignItems: "baseline" },
  bar: { marginTop: space.smd },
  pct: { alignSelf: "flex-end", marginTop: space.xs },
  line: { marginTop: space.sm },
});
