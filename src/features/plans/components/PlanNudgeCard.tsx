import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AppText, Button, Icon, StaggerIn, UsageBar } from "../../../components/ui";
import { haptics } from "../../../lib/haptics";
import { formatStorageGb } from "../../../lib/storageLimits";
import { radii, space, useThemeColors } from "../../../theme";
import { usePlanNudge } from "../hooks/usePlanNudge";
import { usePlanSheet, type PlanOpenReason } from "../PlanSheetContext";
import type { PlanNudgeSurface, PlanNudgeVariant } from "../planNudge";

const REASON: Record<PlanNudgeVariant, PlanOpenReason> = {
  soft: "storageFull",
  strong: "storageFull",
  blocked: "uploadBlocked",
  pastDue: "pastDue",
};

type Props = {
  surface: PlanNudgeSurface;
  /** Set right after an upload was rejected for lack of space. */
  blocked?: boolean;
  index?: number;
};

/**
 * Contextual plan prompt. Renders nothing unless the user is close to a real
 * limit (see `planNudgeVariant`), and can be dismissed for a week.
 */
export function PlanNudgeCard({ surface, blocked, index = 0 }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const { openPlans } = usePlanSheet();
  const { variant, pct, used, quota, dismiss } = usePlanNudge(surface, { blocked });

  if (!variant) return null;

  const urgent = variant !== "soft";
  const tone = urgent ? c.danger : c.warning;
  const dismissible = variant === "soft" || variant === "strong";

  return (
    <StaggerIn index={index} style={{ marginBottom: space.sm }}>
      <View style={[styles.card, { backgroundColor: c.surfaceElevated, borderColor: urgent ? c.danger : c.border }]}>
        <View style={styles.head}>
          <View style={[styles.icon, { backgroundColor: c.surfaceMuted }]}>
            <Icon name={variant === "pastDue" ? "card-outline" : "folder-outline"} size={20} color={tone} />
          </View>
          <View style={{ flex: 1, gap: space.xxs }}>
            <AppText variant="bodyMdStrong" style={{ color: c.textHeading }}>
              {t(`plans.nudge.${variant}.title`)}
            </AppText>
            <AppText variant="caption" tone="muted">
              {t(`plans.nudge.${variant}.body`)}
            </AppText>
          </View>
          {dismissible ? (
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
        {variant !== "pastDue" ? (
          <View style={{ gap: space.xs }}>
            <UsageBar pct={pct} height={6} color={tone} />
            <AppText variant="caption" tone="muted">
              {formatStorageGb(used)} / {formatStorageGb(quota)}
            </AppText>
          </View>
        ) : null}
        <Button
          size="sm"
          label={t(variant === "pastDue" ? "plans.nudge.fixPayment" : "plans.nudge.cta")}
          onPress={() => {
            haptics.press();
            openPlans(REASON[variant]);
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
