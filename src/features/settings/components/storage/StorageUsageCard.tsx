import React from "react";
import { Platform, StyleSheet, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AppText, Card, StaggerIn, UsageBar } from "../../../../components/ui";
import { canMentionPlanUpgrade } from "../../../../config/storePolicy";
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
};

/** Current plan, usage meter, fair-use warning and recording note. Billing facts live in ManagePlanCard. */
export function StorageUsageCard({ info, used, quota, pct, isTrainer }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const critical = pct >= 95 || info?.fairUse?.level === "critical";
  const canMentionUpgrade = canMentionPlanUpgrade(Platform.OS);
  const warning = storageUsageWarning(pct, info?.fairUse?.message, canMentionUpgrade, t);
  const barColor = critical ? c.danger : pct >= 80 ? c.warning : c.brandNavy;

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
        <AppText variant="caption" tone="muted" style={styles.line}>
          {currentPlanRecordingCopy(
            {
              recordingEnabled: info?.recordingEnabled,
              recordingQualityLabel: info?.recordingQualityLabel,
              isTrainer,
            },
            canMentionUpgrade,
            t
          )}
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
