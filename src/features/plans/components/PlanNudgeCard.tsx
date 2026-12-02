import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AppText, Button, Icon, StaggerIn, UsageBar } from "../../../components/ui";
import { haptics } from "../../../lib/haptics";
import { formatStorageGb } from "../../../lib/storageLimits";
import { radii, space, useThemeColors } from "../../../theme";
import { useUpgradeNudge } from "../hooks/useUpgradeNudge";
import type { PlanNudgeSurface } from "../planNudge";
import type { UpgradeTrigger } from "../upgradeNudge";

/** Priority order: real problems first, then retention, then growth. */
const TRIGGERS: UpgradeTrigger[] = ["pastDue", "uploadBlocked", "endingSoon", "tierNext", "winBack"];
/** The home dashboard stays quiet: only payment problems and rejected uploads. */
const HOME_TRIGGERS: UpgradeTrigger[] = ["pastDue", "uploadBlocked"];

type Props = {
  surface: PlanNudgeSurface;
  /** Set right after an upload was rejected for lack of space. */
  blocked?: boolean;
  index?: number;
  /** The page already shows a usage meter; skip the duplicate bar. */
  hideMeter?: boolean;
};

/**
 * Contextual plan prompt. Renders nothing unless `decideUpgradeNudge` allows it:
 * tier-aware, capped to one non-urgent prompt a week, silent on iOS and in lessons.
 */
export function PlanNudgeCard({ surface, blocked, index = 0, hideMeter }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const { decision, info, pct, used, quota, dismiss, accept } = useUpgradeNudge(
    surface === "home" ? HOME_TRIGGERS : TRIGGERS,
    { surface, blocked }
  );

  if (!decision) return null;

  const { trigger, urgent } = decision;
  const copyKey =
    trigger === "tierNext" ? (pct >= 90 ? "strong" : "soft") : trigger === "uploadBlocked" ? "blocked" : trigger;
  const copyNs = trigger === "endingSoon" || trigger === "winBack" ? "plans.upsell" : "plans.nudge";
  const suggested = info?.plans.find((p) => p.id === decision.suggestedPlanId);
  const planLabel = suggested?.label ?? info?.planLabel ?? "";
  const date = info?.periodEnd ? new Date(info.periodEnd).toLocaleDateString() : "";
  const tone = urgent ? c.danger : trigger === "tierNext" ? c.warning : c.brandNavy;
  const showMeter = (trigger === "tierNext" || trigger === "uploadBlocked") && !hideMeter;
  const icon =
    trigger === "pastDue" ? "card-outline" : trigger === "endingSoon" ? "time-outline" : "folder-outline";
  const cta =
    trigger === "pastDue"
      ? t("plans.nudge.fixPayment")
      : trigger === "endingSoon"
        ? t("plans.upsell.keepPlan")
        : trigger === "tierNext" && suggested
          ? t("plans.upsell.ctaPlan", { plan: suggested.label })
          : t("plans.nudge.cta");

  return (
    <StaggerIn index={index} style={{ marginBottom: space.sm }}>
      <View style={[styles.card, { backgroundColor: c.surfaceElevated, borderColor: urgent ? c.danger : c.border }]}>
        <View style={styles.head}>
          <View style={[styles.icon, { backgroundColor: c.surfaceMuted }]}>
            <Icon name={icon} size={20} color={tone} />
          </View>
          <View style={{ flex: 1, gap: space.xxs }}>
            <AppText variant="bodyMdStrong" style={{ color: c.textHeading }}>
              {t(`${copyNs}.${copyKey}.title`, { plan: planLabel })}
            </AppText>
            <AppText variant="caption" tone="muted">
              {t(`${copyNs}.${copyKey}.body`, { plan: planLabel, date })}
            </AppText>
          </View>
          {decision.dismissible ? (
            <Pressable
              hitSlop={12}
              onPress={() => {
                haptics.tap();
                dismiss();
              }}
              accessibilityRole="button"
              accessibilityLabel={t("plans.nudge.dismiss")}
            >
              <Icon name="close-circle-outline" size={20} color={c.textMuted} />
            </Pressable>
          ) : null}
        </View>
        {showMeter ? (
          <View style={{ gap: space.xs }}>
            <UsageBar pct={pct} height={6} color={tone} />
            <AppText variant="caption" tone="muted">
              {formatStorageGb(used)} / {formatStorageGb(quota)}
            </AppText>
          </View>
        ) : null}
        <Button
          size="sm"
          label={cta}
          onPress={() => {
            haptics.press();
            void accept();
          }}
        />
      </View>
    </StaggerIn>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radii.xl, padding: space.md, gap: space.smd },
  head: { flexDirection: "row", alignItems: "flex-start", gap: space.smd },
  icon: { width: 40, height: 40, borderRadius: radii.md, alignItems: "center", justifyContent: "center" },
});
