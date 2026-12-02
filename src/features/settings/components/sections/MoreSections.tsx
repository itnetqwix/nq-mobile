import React from "react";
import { ActivityIndicator } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { ListRow, SettingsAccordion, type IconName } from "../../../../components/ui";
import { openHomeStackScreen } from "../../../../navigation/openShellSurface";
import { useThemeColors } from "../../../../theme";
import type { SettingsNavigation, SettingsSectionBase } from "./types";

export function ExpertSection({
  onLayout,
  enterIndex,
  onOpenSchedule,
  onOpenPromoCodes,
  onOpenBilling,
}: SettingsSectionBase & {
  onOpenSchedule: () => void;
  onOpenPromoCodes: () => void;
  onOpenBilling: () => void;
}) {
  const { t } = useAppTranslation();
  return (
    <SettingsAccordion
      onLayout={onLayout}
      enterIndex={enterIndex}
      tone="blue"
      icon="ribbon-outline"
      label={t("settings.expertTools", { defaultValue: "Expert settings" })}
    >
      <ListRow
        density="compact"
        icon="calendar-outline"
        title={t("settings.mySchedule")}
        onPress={onOpenSchedule}
      />
      <ListRow
        density="compact"
        icon="pricetag-outline"
        title={t("settings.coachPromoCodes")}
        subtitle={t("settings.coachPromoCodesSubtitle")}
        onPress={onOpenPromoCodes}
      />
      <ListRow
        density="compact"
        icon="card-outline"
        title={t("settings.trainerProfileBilling")}
        onPress={onOpenBilling}
      />
    </SettingsAccordion>
  );
}

export function StorageSection({
  planLabel,
  navigation,
  onLayout,
  enterIndex,
}: SettingsSectionBase & { planLabel: string; navigation: SettingsNavigation }) {
  const { t } = useAppTranslation();
  return (
    <SettingsAccordion
      onLayout={onLayout}
      enterIndex={enterIndex}
      tone="blue"
      icon="cloud-outline"
      label={t("settings.storage")}
      summary={planLabel}
    >
      <ListRow
        density="compact"
        icon="cloud-outline"
        title={t("settings.storagePlan")}
        subtitle={t("settings.storagePlanSubtitle")}
        onPress={() => openHomeStackScreen(navigation, "StoragePlan")}
      />
    </SettingsAccordion>
  );
}

export function RegionalSection({
  timeZone,
  busy,
  onOpenTimeZone,
  onLayout,
  enterIndex,
}: SettingsSectionBase & { timeZone: string; busy: boolean; onOpenTimeZone: () => void }) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  return (
    <SettingsAccordion
      onLayout={onLayout}
      enterIndex={enterIndex}
      tone="blue"
      icon="globe-outline"
      label={t("settings.regionalTitle")}
      summary={timeZone}
    >
      <ListRow
        density="compact"
        icon="globe-outline"
        title={t("settings.timezone")}
        subtitle={timeZone}
        onPress={onOpenTimeZone}
        rightAdornment={busy ? <ActivityIndicator size="small" color={c.brandAccent} /> : undefined}
      />
    </SettingsAccordion>
  );
}

export type SettingsLinkRow = {
  icon: IconName;
  label: string;
  subtitle?: string;
  onPress: () => void;
};

export function HelpSection({
  rows,
  onLayout,
  enterIndex,
}: SettingsSectionBase & { rows: SettingsLinkRow[] }) {
  const { t } = useAppTranslation();
  return (
    <SettingsAccordion
      onLayout={onLayout}
      enterIndex={enterIndex}
      tone="blue"
      icon="help-circle-outline"
      label={t("settings.helpSection", { defaultValue: "Help & support" })}
      summary={t("settings.helpHint", {
        defaultValue: "Answers, chat with us, report a problem",
      })}
    >
      {rows.map((row) => (
        <ListRow
          key={row.label}
          density="compact"
          icon={row.icon}
          title={row.label}
          subtitle={row.subtitle}
          onPress={row.onPress}
        />
      ))}
    </SettingsAccordion>
  );
}

export function LegalSection({
  rows,
  onLayout,
  enterIndex,
}: SettingsSectionBase & { rows: SettingsLinkRow[] }) {
  const { t } = useAppTranslation();
  return (
    <SettingsAccordion
      onLayout={onLayout}
      enterIndex={enterIndex}
      tone="neutral"
      icon="document-text-outline"
      label={t("settings.legalSection", { defaultValue: "About & legal" })}
    >
      {rows.map((row) => (
        <ListRow
          key={row.label}
          density="compact"
          icon={row.icon}
          title={row.label}
          onPress={row.onPress}
        />
      ))}
    </SettingsAccordion>
  );
}

export function SessionSection({
  onSignOut,
  onSignOutAll,
  enterIndex,
}: SettingsSectionBase & { onSignOut: () => void; onSignOutAll: () => void }) {
  const { t } = useAppTranslation();
  return (
    <SettingsAccordion
      enterIndex={enterIndex}
      tone="neutral"
      icon="log-out-outline"
      label={t("settings.sessionSection", { defaultValue: "Session" })}
    >
      <ListRow
        density="compact"
        icon="log-out-outline"
        title={t("settings.signOut")}
        destructive
        onPress={onSignOut}
        hideChevron
      />
      <ListRow
        density="compact"
        icon="globe-outline"
        title={t("auth.signOutAll")}
        subtitle={t("settings.signOutAllSubtitle")}
        destructive
        onPress={onSignOutAll}
        hideChevron
      />
    </SettingsAccordion>
  );
}

export function DangerSection({
  onHibernate,
  onDelete,
  onLayout,
  enterIndex,
}: SettingsSectionBase & { onHibernate: () => void; onDelete: () => void }) {
  const { t } = useAppTranslation();
  return (
    <SettingsAccordion
      onLayout={onLayout}
      enterIndex={enterIndex}
      tone="neutral"
      icon="warning-outline"
      label={t("settings.dangerZone", { defaultValue: "Pause or delete account" })}
      collapsible
    >
      <ListRow
        density="compact"
        icon="moon-outline"
        title={t("settings.hibernateAccount", { defaultValue: "Pause my account" })}
        subtitle={t("settings.hibernateSubtitle", {
          defaultValue:
            "Hide your profile, pause messages and bookings. Come back anytime with a one-time code.",
        })}
        onPress={onHibernate}
      />
      <ListRow
        density="compact"
        icon="trash-outline"
        title={t("settings.deleteAccount")}
        subtitle={t("settings.deleteAccountSubtitle")}
        destructive
        onPress={onDelete}
      />
    </SettingsAccordion>
  );
}
