import React from "react";
import { ActivityIndicator, StyleSheet, Switch, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { InlineSavedIndicator, ListRow, type IconName } from "../../../components/ui";
import { haptics } from "../../../lib/haptics";
import { durations, space, useThemeColors } from "../../../theme";
import { settingsSwitchColors } from "./settingsSwitch";

export type SettingsSwitchRowProps = {
  icon: IconName;
  title: string;
  subtitle?: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
  /** Shows a spinner in place of the switch while a save is in flight. */
  busy?: boolean;
  /** Drives the inline "Saved ✓" confirmation next to the switch. */
  saved?: { visible: boolean; tone: "success" | "error" };
  disabled?: boolean;
  accessibilityLabel?: string;
};

/**
 * One toggle row for settings lists: icon, title/subtitle, then a switch that
 * swaps to a spinner while saving and briefly shows a "Saved" tick afterwards.
 */
export function SettingsSwitchRow({
  icon,
  title,
  subtitle,
  value,
  onValueChange,
  busy,
  saved,
  disabled,
  accessibilityLabel,
}: SettingsSwitchRowProps) {
  const c = useThemeColors();

  return (
    <ListRow
      density="compact"
      icon={icon}
      title={title}
      subtitle={subtitle}
      // The description is what the person is agreeing to, so never cut it.
      subtitleLines={0}
      haptic="none"
      rightAdornment={
        busy ? (
          <Animated.View entering={FadeIn.duration(durations.fast)} style={styles.busy}>
            <ActivityIndicator size="small" color={c.brandAccent} />
          </Animated.View>
        ) : (
          <View style={styles.right}>
            {saved ? <InlineSavedIndicator visible={saved.visible} tone={saved.tone} /> : null}
            <Switch
              value={value}
              disabled={disabled}
              onValueChange={(next) => {
                haptics.select();
                onValueChange(next);
              }}
              {...settingsSwitchColors(c)}
              accessibilityLabel={accessibilityLabel ?? title}
            />
          </View>
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  right: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: space.sm },
  /** Same footprint as the switch so swapping to the spinner does not shift the row. */
  busy: { width: 51, height: 31, alignItems: "center", justifyContent: "center" },
});
