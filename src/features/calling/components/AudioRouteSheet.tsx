import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Icon, PressableScale, Sheet, type IconName } from "../../../components/ui";
import { radii, space, typography, useThemeColors } from "../../../theme";
import type { AudioRouteKind } from "../useAudioRoute";

type RouteChoice = "speaker" | "earpiece" | "bluetooth" | "auto";

const CHOICES: Array<{ key: RouteChoice; label: string; icon: IconName }> = [
  { key: "speaker", label: "Speaker", icon: "volume-high-outline" },
  { key: "earpiece", label: "Phone earpiece", icon: "call-outline" },
  { key: "bluetooth", label: "Bluetooth", icon: "headset-outline" },
  { key: "auto", label: "Automatic", icon: "sync-outline" },
];

type Props = {
  visible: boolean;
  onClose: () => void;
  current: AudioRouteKind;
  hasBluetooth: boolean;
  onSelect: (route: RouteChoice) => void;
};

/** Compact picker for where call audio plays. */
export function AudioRouteSheet({ visible, onClose, current, hasBluetooth, onSelect }: Props) {
  const c = useThemeColors();
  const choices = CHOICES.filter((ch) => ch.key !== "bluetooth" || hasBluetooth);

  return (
    <Sheet visible={visible} onClose={onClose} title="Audio output" description="Choose where call audio plays.">
      <View style={styles.list}>
        {choices.map((ch) => {
          const active = ch.key === current;
          return (
            <PressableScale
              key={ch.key}
              haptic="select"
              onPress={() => {
                onSelect(ch.key);
                onClose();
              }}
              style={[
                styles.row,
                { borderColor: active ? c.brandNavy : c.border, backgroundColor: active ? c.brandAccentSubtle : c.surface },
              ]}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
            >
              <Icon name={ch.icon} size={20} color={active ? c.brandNavy : c.textSecondary} />
              <Text style={[styles.label, { color: c.text }, active && { fontWeight: "700" }]}>{ch.label}</Text>
              {active ? <Icon name="checkmark" size={18} color={c.brandNavy} /> : null}
            </PressableScale>
          );
        })}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.xs, paddingTop: space.xs },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    minHeight: 48,
    paddingHorizontal: space.md,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  label: { ...typography.bodyMd, flex: 1 },
});
