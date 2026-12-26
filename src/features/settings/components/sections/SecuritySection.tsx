import React from "react";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { ListRow, SettingsAccordion } from "../../../../components/ui";
import { openHomeStackScreen, openShellSurface } from "../../../../navigation/openShellSurface";
import type { SettingsPreferences } from "../../hooks/useSettingsPreferences";
import { SettingsSwitchRow } from "../SettingsSwitchRow";
import type { SettingsNavigation, SettingsSectionBase } from "./types";

type Props = SettingsSectionBase & {
  prefs: SettingsPreferences;
  navigation: SettingsNavigation;
};

export function SecuritySection({ prefs, navigation, onLayout, enterIndex }: Props) {
  const { t } = useAppTranslation();
  const keepLabel = t("settings.keepOtherDevices", {
    defaultValue: "Keep me signed in on other devices",
  });

  return (
    <SettingsAccordion
      onLayout={onLayout}
      enterIndex={enterIndex}
      tone="blue"
      icon="shield-checkmark-outline"
      label={t("settings.security")}
      summary={t("settings.securityHint", { defaultValue: "Devices, app unlock, and wallet" })}
    >
      <ListRow
        density="compact"
        icon="phone-portrait-outline"
        title={t("settings.activeSessions")}
        subtitle={t("settings.activeSessionsSubtitle")}
        onPress={() => openHomeStackScreen(navigation, "ActiveSessions")}
      />
      <SettingsSwitchRow
        icon="phone-landscape-outline"
        title={keepLabel}
        subtitle={t("settings.keepOtherDevicesSubtitle", {
          defaultValue: "Off = signing in here ends sessions on your other phones and browsers",
        })}
        value={prefs.keepOtherDevices}
        onValueChange={(v) => void prefs.handleKeepOtherDevicesToggle(v)}
      />
      <SettingsSwitchRow
        icon="finger-print-outline"
        title={t("settings.appUnlockTitle", { label: prefs.unlockLabel })}
        subtitle={t("settings.appUnlockSubtitle")}
        value={prefs.appUnlockOn}
        onValueChange={(v) => void prefs.handleAppUnlockToggle(v)}
      />
      <ListRow
        density="compact"
        icon="wallet-outline"
        title={t("settings.walletSecurity")}
        onPress={() =>
          openShellSurface(navigation, { surfaceId: "wallet", walletScreen: "WalletSecurity" })
        }
      />
    </SettingsAccordion>
  );
}
