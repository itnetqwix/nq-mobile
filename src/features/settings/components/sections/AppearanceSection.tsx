import React from "react";
import { View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { SegmentedControl, SettingsAccordion } from "../../../../components/ui";
import { haptics } from "../../../../lib/haptics";
import { space } from "../../../../theme";
import { useTheme, type ThemeMode } from "../../../../theme/ThemeContext";
import type { SettingsPreferences } from "../../hooks/useSettingsPreferences";
import { SettingsSwitchRow } from "../SettingsSwitchRow";
import type { SettingsSectionBase } from "./types";

type Props = SettingsSectionBase & { prefs: SettingsPreferences };

export function AppearanceSection({ prefs, onLayout, enterIndex }: Props) {
  const { t } = useAppTranslation();
  const { mode, setMode } = useTheme();
  const summary =
    mode === "system"
      ? t("settings.themeMatchSystem")
      : mode === "light"
        ? t("settings.themeLight")
        : t("settings.themeDark");

  return (
    <SettingsAccordion
      onLayout={onLayout}
      enterIndex={enterIndex}
      tone="green"
      icon="color-palette-outline"
      label={t("settings.appearance")}
      summary={summary}
      dividerInset={space.md}
    >
      <View style={{ padding: space.md }}>
        <SegmentedControl<ThemeMode>
          options={[
            { key: "system", label: t("settings.themeSystemShort", { defaultValue: "System" }) },
            { key: "light", label: t("settings.themeLightShort", { defaultValue: "Light" }) },
            { key: "dark", label: t("settings.themeDarkShort", { defaultValue: "Dark" }) },
          ]}
          value={mode}
          onChange={(next) => {
            haptics.select();
            setMode(next);
          }}
        />
      </View>
      <SettingsSwitchRow
        icon="phone-portrait-outline"
        title={t("settings.hapticFeedback")}
        subtitle={t("settings.hapticFeedbackSubtitle")}
        value={prefs.hapticsOn}
        onValueChange={(v) => {
          prefs.handleHapticsToggle(v);
          if (v) haptics.tap();
        }}
      />
      <SettingsSwitchRow
        icon="sparkles-outline"
        title={t("settings.zizzyHelper")}
        subtitle={t("settings.zizzyHelperSubtitle")}
        value={prefs.zizzyOn}
        onValueChange={(v) => {
          prefs.handleZizzyToggle(v);
          haptics.tap();
        }}
      />
    </SettingsAccordion>
  );
}
