import React from "react";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { ListRow, SettingsAccordion } from "../../../../components/ui";
import { openHomeStackScreen } from "../../../../navigation/openShellSurface";
import type { SettingsPreferences } from "../../hooks/useSettingsPreferences";
import { SettingsSwitchRow } from "../SettingsSwitchRow";
import type { SettingsNavigation, SettingsSectionBase } from "./types";

type Props = SettingsSectionBase & {
  prefs: SettingsPreferences;
  navigation: SettingsNavigation;
};

export function NotificationsSection({ prefs, navigation, onLayout, enterIndex }: Props) {
  const { t } = useAppTranslation();
  const channels = [
    ["promotional", "email", t("settings.promotionalEmail")],
    ["promotional", "sms", t("settings.promotionalSms")],
    ["transactional", "email", t("settings.transactionalEmail")],
    ["transactional", "sms", t("settings.transactionalSms")],
  ] as const;

  return (
    <SettingsAccordion
      onLayout={onLayout}
      enterIndex={enterIndex}
      tone="orange"
      icon="notifications-outline"
      label={t("settings.notificationsHeader", { defaultValue: "Notifications" })}
    >
      <ListRow
        density="compact"
        icon="notifications-circle-outline"
        title={t("settings.notificationPreferencesTitle", {
          defaultValue: "Notification preferences",
        })}
        subtitle={t("settings.notificationPreferencesHint", {
          defaultValue: "Categories, channels, mute, quiet hours, session reminders",
        })}
        onPress={() => openHomeStackScreen(navigation, "NotificationPreferences")}
      />
      {channels.map(([cat, ch, label]) => (
        <SettingsSwitchRow
          key={`${cat}-${ch}`}
          icon="notifications-outline"
          title={label}
          value={prefs.notif[cat][ch]}
          busy={prefs.notifBusy === `${cat}.${ch}`}
          saved={{
            visible: prefs.saved.is(`notif.${cat}.${ch}`),
            tone: prefs.saved.tone(`notif.${cat}.${ch}`),
          }}
          onValueChange={(v) => void prefs.handleNotifToggle(cat, ch, v)}
        />
      ))}
    </SettingsAccordion>
  );
}
