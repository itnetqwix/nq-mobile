import React from "react";
import { Switch, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { SettingsAccordion } from "../../../../components/ui";
import { haptics } from "../../../../lib/haptics";
import { useThemeColors } from "../../../../theme";
import type { SettingsPreferences } from "../../hooks/useSettingsPreferences";
import { useSettingsStyles } from "../settingsStyles";
import { SettingsSwitchRow } from "../SettingsSwitchRow";
import type { SettingsSectionBase } from "./types";

type Props = SettingsSectionBase & {
  prefs: SettingsPreferences;
  friendOverrideRows: any[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function FriendSharingSection({
  prefs,
  friendOverrideRows,
  open,
  onOpenChange,
  onLayout,
  enterIndex,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useSettingsStyles();
  const { friendContent, friendContentBusy } = prefs;
  const track = { false: c.neutral200, true: c.brandAccentSubtle };

  return (
    <SettingsAccordion
      onLayout={onLayout}
      enterIndex={enterIndex}
      tone="purple"
      icon="people-outline"
      label={t("friends.privacy.title", { defaultValue: "Friend content sharing" })}
      summary={t("friends.privacy.sectionHint", {
        defaultValue: "Control what friends can view or upload.",
      })}
      collapsible
      open={open}
      onOpenChange={onOpenChange}
    >
      <SettingsSwitchRow
        icon="videocam-outline"
        title={t("friends.privacy.allowViewMyClips", {
          defaultValue: "Allow friends to view my clips",
        })}
        subtitle={t("friends.privacy.allowViewMyClipsHint", {
          defaultValue: "Expert clips stay private unless a booked session unlocks them.",
        })}
        value={friendContent.allow_friends_view_my_clips}
        busy={friendContentBusy === "allow_friends_view_my_clips"}
        onValueChange={(v) => void prefs.handleFriendContentToggle("allow_friends_view_my_clips", v)}
      />
      <SettingsSwitchRow
        icon="cloud-upload-outline"
        title={t("friends.privacy.allowUploadToMe", {
          defaultValue: "Allow friends to upload Videos to my account",
        })}
        subtitle={t("friends.privacy.allowUploadToMeHint", {
          defaultValue: "Uploads land in your locker and count against your storage quota.",
        })}
        value={friendContent.allow_friends_upload_to_me}
        busy={friendContentBusy === "allow_friends_upload_to_me"}
        onValueChange={(v) => void prefs.handleFriendContentToggle("allow_friends_upload_to_me", v)}
      />
      {friendOverrideRows.map((friendRow, index) => {
        const fid = String(friendRow?._id ?? "");
        if (!fid) return null;
        const override = friendContent.per_friend_overrides?.find((row) => row.friend_id === fid);
        const viewOn = override?.allow_view_clips !== false;
        const uploadOn = override?.allow_upload !== false;
        return (
          <View key={fid} style={styles.friendOverrideRow}>
            <View style={styles.friendOverrideHeader}>
              <Text style={styles.friendOverrideName}>
                {friendRow.fullname ?? friendRow.fullName ?? t("friends.friendDefault")}
              </Text>
              <Text style={styles.friendOverrideHint}>
                {index === 0
                  ? t("friends.privacy.perFriendOverrides", { defaultValue: "Per-friend overrides" })
                  : ""}
              </Text>
            </View>
            <View style={styles.friendOverrideControls}>
              <Text style={styles.friendOverrideLabel}>
                {t("friends.privacy.view", { defaultValue: "View" })}
              </Text>
              <Switch
                value={viewOn}
                disabled={friendContentBusy === `friendContent.${fid}.allow_view_clips`}
                onValueChange={(v) => {
                  haptics.select();
                  void prefs.handlePerFriendContentToggle(fid, "allow_view_clips", v);
                }}
                trackColor={track}
                thumbColor={viewOn ? c.brandAccent : c.neutral100}
              />
              <Text style={styles.friendOverrideLabel}>
                {t("friends.privacy.upload", { defaultValue: "Upload" })}
              </Text>
              <Switch
                value={uploadOn}
                disabled={friendContentBusy === `friendContent.${fid}.allow_upload`}
                onValueChange={(v) => {
                  haptics.select();
                  void prefs.handlePerFriendContentToggle(fid, "allow_upload", v);
                }}
                trackColor={track}
                thumbColor={uploadOn ? c.brandAccent : c.neutral100}
              />
            </View>
          </View>
        );
      })}
    </SettingsAccordion>
  );
}
