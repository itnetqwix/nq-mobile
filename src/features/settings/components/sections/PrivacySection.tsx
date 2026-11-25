import React from "react";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { ListRow, SettingsAccordion } from "../../../../components/ui";
import { openHomeStackScreen } from "../../../../navigation/openShellSurface";
import { ensureAiConsent, revokeAiConsent, useAiConsent } from "../../../ai/aiConsent";
import type { ProfileVisibility } from "../../api/privacyApi";
import type { SettingsPreferences } from "../../hooks/useSettingsPreferences";
import { SettingsSwitchRow } from "../SettingsSwitchRow";
import type { SettingsNavigation, SettingsSectionBase } from "./types";

type Props = SettingsSectionBase & {
  prefs: SettingsPreferences;
  navigation: SettingsNavigation;
  isTrainer: boolean;
};

export function PrivacySection({ prefs, navigation, isTrainer, onLayout, enterIndex }: Props) {
  const { t } = useAppTranslation();
  const { saved } = prefs;
  const aiConsented = useAiConsent();

  const visibilityRows: {
    key: keyof ProfileVisibility;
    icon: React.ComponentProps<typeof SettingsSwitchRow>["icon"];
    title: string;
    subtitle: string;
  }[] = [
    {
      key: "show_last_active",
      icon: "time-outline",
      title: t("settings.showLastActive", { defaultValue: "Show last active" }),
      subtitle: t("settings.showLastActiveHint", {
        defaultValue: "Let people see when you were last online.",
      }),
    },
    {
      key: "show_online_status",
      icon: "radio-button-on-outline",
      title: t("settings.showOnlineStatus", { defaultValue: "Show online status" }),
      subtitle: t("settings.showOnlineStatusHint", {
        defaultValue: "Display the green presence dot to non-friends.",
      }),
    },
    {
      key: "show_in_community_search",
      icon: "search-outline",
      title: t("settings.showInCommunitySearch", { defaultValue: "Show in community search" }),
      subtitle: t("settings.showInCommunitySearchHint", {
        defaultValue: "Let other members find your profile via search.",
      }),
    },
    {
      key: "allow_message_requests_from_non_friends",
      icon: "chatbox-ellipses-outline",
      title: t("settings.allowMessageRequests", {
        defaultValue: "Allow message requests from non-friends",
      }),
      subtitle: t("settings.allowMessageRequestsHint", {
        defaultValue: "Off means only friends can DM you. Booked experts can always reach you.",
      }),
    },
  ];

  return (
    <SettingsAccordion
      onLayout={onLayout}
      enterIndex={enterIndex}
      tone="purple"
      icon="eye-off-outline"
      label={t("settings.privacy")}
      summary={t("settings.privacyHint", { defaultValue: "Who can see you and contact you." })}
    >
      <SettingsSwitchRow
        icon="eye-off-outline"
        title={t("settings.privateAccount")}
        value={prefs.isPrivate}
        busy={prefs.privacyBusy}
        onValueChange={(v) => void prefs.handlePrivacy(v)}
      />
      <SettingsSwitchRow
        icon="checkmark-done-outline"
        title={t("settings.readReceipts", { defaultValue: "Read receipts" })}
        subtitle={t("settings.readReceiptsHint", {
          defaultValue: "Show others a blue tick when you've read their messages.",
        })}
        value={prefs.readReceipts}
        busy={prefs.readReceiptsBusy}
        onValueChange={(v) => void prefs.handleReadReceiptsToggle(v)}
      />
      {visibilityRows.map((row) => (
        <SettingsSwitchRow
          key={row.key}
          icon={row.icon}
          title={row.title}
          subtitle={row.subtitle}
          value={prefs.visibility[row.key]}
          busy={prefs.visibilityBusy === row.key}
          saved={{
            visible: saved.is(`visibility.${row.key}`),
            tone: saved.tone(`visibility.${row.key}`),
          }}
          onValueChange={(v) => void prefs.handleVisibilityToggle(row.key, v)}
        />
      ))}
      <SettingsSwitchRow
        icon="sparkles-outline"
        title={t("settings.aiSharing", { defaultValue: "AI features (OpenAI)" })}
        subtitle={t("settings.aiSharingHint", {
          defaultValue:
            "Allow Zizzy and other AI features to send your messages, voice and related account content to OpenAI.",
        })}
        value={aiConsented}
        onValueChange={(v) => {
          if (v) void ensureAiConsent();
          else revokeAiConsent();
        }}
      />
      <ListRow
        density="compact"
        icon="ban-outline"
        title={t("settings.blockedAccounts", { defaultValue: "Blocked accounts" })}
        subtitle={t("settings.blockedAccountsSubtitle", {
          defaultValue: "Review or unblock people you've blocked.",
        })}
        onPress={() => openHomeStackScreen(navigation, "BlockedUsers")}
      />
      <ListRow
        density="compact"
        icon="cloud-download-outline"
        title={t("settings.exportMyData", { defaultValue: "Export my data" })}
        subtitle={t("settings.exportMyDataSubtitle", {
          defaultValue: "Download an archive of everything we hold (GDPR / DPDP).",
        })}
        onPress={() => openHomeStackScreen(navigation, "DataExport")}
      />
      {isTrainer ? (
        <ListRow
          density="compact"
          icon="shield-checkmark-outline"
          title={t("settings.twoFactor", { defaultValue: "Two-factor authentication" })}
          subtitle={t("settings.twoFactorSubtitle", {
            defaultValue: "Extra OTP step for expert accounts on new devices.",
          })}
          onPress={() => openHomeStackScreen(navigation, "TwoFactor")}
        />
      ) : null}
    </SettingsAccordion>
  );
}
