import React from "react";
import { StyleSheet, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AppText, Card, Icon, IconTile, PressableScale, StaggerIn } from "../../../components/ui";
import { space, useThemeColors } from "../../../theme";

/** One-tap "Invite friends" card near the top of Settings (growth action, not a buried link). */
export function SettingsInviteBanner({ onPress }: { onPress: () => void }) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  return (
    <StaggerIn index={3}>
      <PressableScale
        onPress={onPress}
        pressedScale={0.985}
        accessibilityRole="button"
        accessibilityLabel={t("settings.inviteFriends")}
      >
        <Card variant="outlined" padding="md" style={styles.card}>
          <IconTile name="person-add-outline" size="md" tone="blue" />
          <View style={styles.text}>
            <AppText variant="subtitle" style={{ color: c.textHeading }}>
              {t("settings.inviteFriends")}
            </AppText>
            <AppText variant="caption" tone="muted">
              {t("settings.inviteFriendsHint", { defaultValue: "Train together and grow your network." })}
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
