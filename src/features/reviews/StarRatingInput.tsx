import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon } from "@/components/ui";
import { haptics } from "../../lib/haptics";
import { useThemeColors } from "../../theme";

type Props = {
  value: number;
  onChange: (n: number) => void;
  size?: number;
  /** Spoken name of what is being rated, e.g. "Overall". */
  label: string;
};

/** Tappable 1–5 stars. Large hit targets, haptic + pressed-state feedback, screen-reader `adjustable`. */
export function StarRatingInput({ value, onChange, size = 40, label }: Props) {
  const stars = [1, 2, 3, 4, 5];
  const set = (n: number) => {
    const next = Math.min(5, Math.max(1, n));
    if (next !== value) {
      haptics.select();
      onChange(next);
    }
  };
  return (
    <View
      style={styles.row}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 5, now: Math.round(value) }}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === "increment") set(Math.ceil(value) + 1);
        if (e.nativeEvent.actionName === "decrement") set(Math.ceil(value) - 1);
      }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
    >
      {stars.map((n) => (
        <Star key={n} filled={n <= Math.round(value)} size={size} onPress={() => set(n)} />
      ))}
    </View>
  );
}

function Star({ filled, size, onPress }: { filled: boolean; size: number; onPress: () => void }) {
  const c = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={4}
      accessible={false}
      importantForAccessibility="no"
      style={({ pressed }) => ({ padding: 2, opacity: pressed ? 0.6 : 1 })}
    >
      <Icon name={filled ? "star" : "star-outline"} size={size} color={filled ? c.warning : c.neutral300} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 2 },
});
