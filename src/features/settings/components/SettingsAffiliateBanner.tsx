import React from "react";
import { StyleSheet, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AppText, Card, Icon, IconTile, PressableScale, StaggerIn } from "../../../components/ui";
import { fetchPartnerMe } from "../../referral/api/affiliateMemberApi";
import { queryKeys } from "../../../lib/queryKeys";
import { space, useThemeColors } from "../../../theme";

/** "Be an Affiliate Member!" entry in Settings; the label follows the application state. */
export function SettingsAffiliateBanner({ onPress }: { onPress: () => void }) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const q = useQuery({ queryKey: queryKeys.referral.partnerMe, queryFn: fetchPartnerMe, staleTime: 60_000 });
  const state = q.data?.state;
  // Hidden until we know, and for accounts that cannot join or have ended.
  if (!state || state === "ended" || (state === "none" && q.data?.blocked_reason === "account_type")) return null;
  const title =
    state === "applied"
      ? t("settings.affiliateApplied", { defaultValue: "Affiliate application" })
      : state === "active" || state === "paused"
        ? t("settings.affiliateActive", { defaultValue: "Affiliate member" })
        : t("settings.affiliateMember", { defaultValue: "Be an Affiliate Member!" });
  const hint =
    state === "applied"
      ? t("settings.affiliateAppliedHint", { defaultValue: "Under review. We will let you know." })
      : state === "active" || state === "paused"
        ? t("settings.affiliateActiveHint", { defaultValue: "Your link, sign-ups and earnings." })
        : state === "rejected"
          ? t("settings.affiliateRejectedHint", { defaultValue: "See the result of your application." })
          : t("settings.affiliateHint", { defaultValue: "Share NetQwix and earn rewards." });
  return (
    <StaggerIn index={4}>
      <PressableScale onPress={onPress} pressedScale={0.985} accessibilityRole="button" accessibilityLabel={title}>
        <Card variant="outlined" padding="md" style={styles.card}>
          <IconTile name="cash-outline" size="md" tone="blue" />
          <View style={styles.text}>
            <AppText variant="subtitle" style={{ color: c.textHeading }}>
              {title}
            </AppText>
            <AppText variant="caption" tone="muted">
              {hint}
            </AppText>
          </View>
          <Icon name="chevron-forward" size={18} color={c.textMuted} />
        </Card>
      </PressableScale>
    </StaggerIn>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: space.smd },
  text: { flex: 1, gap: space.xxs },
});
