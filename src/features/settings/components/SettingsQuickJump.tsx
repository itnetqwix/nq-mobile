import React from "react";
import { StyleSheet, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import {
  AppText,
  IconTile,
  PressableScale,
  StaggerIn,
  type IconName,
  type SettingsTone,
} from "../../../components/ui";
import { space, useThemeColors } from "../../../theme";
import type { SettingsSectionId } from "../lib/groupSettingsSearch";

type Tile = { section: SettingsSectionId; icon: IconName; tone: SettingsTone; label: string };

type Props = {
  onJump: (section: SettingsSectionId) => void;
};

/** Four coloured shortcuts under the profile card that scroll to the matching section. */
export function SettingsQuickJump({ onJump }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const tiles: Tile[] = [
    { section: "security", icon: "shield-checkmark-outline", tone: "blue", label: t("settings.security") },
    { section: "privacy", icon: "eye-off-outline", tone: "purple", label: t("settings.privacy") },
    {
      section: "notifications",
      icon: "notifications-outline",
      tone: "orange",
      label: t("settings.notificationsHeader", { defaultValue: "Notifications" }),
    },
    { section: "appearance", icon: "color-palette-outline", tone: "green", label: t("settings.appearance") },
  ];

  return (
    <StaggerIn index={2} style={styles.row}>
      {tiles.map((tile) => {
        return (
          <PressableScale
            key={tile.section}
            onPress={() => onJump(tile.section)}
            pressedScale={0.95}
            accessibilityRole="button"
            accessibilityLabel={tile.label}
            style={styles.tile}
          >
            <IconTile name={tile.icon} size="lg" tone={tile.tone} />
            <AppText variant="micro" numberOfLines={1} style={{ color: c.textSecondary }}>
              {tile.label}
            </AppText>
          </PressableScale>
        );
      })}
    </StaggerIn>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: space.sm },
  tile: { flex: 1, alignItems: "center", gap: space.xs, minHeight: 44 },
});
