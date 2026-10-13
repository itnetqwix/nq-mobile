import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring } from "react-native-reanimated";
import { Icon } from "@/components/ui";
import { haptics } from "../../lib/haptics";
import { useReduceMotion } from "../../lib/a11y/useReduceMotion";
import { useThemeColors } from "../../theme";

type Props = {
  value: number;
  onChange: (n: number) => void;
  size?: number;
  /** Spoken name of what is being rated, e.g. "Overall". */
  label: string;
};

/** Tappable 1–5 stars. Large hit targets, spring feedback, screen-reader `adjustable`. */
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
  const reduceMotion = useReduceMotion();
  const scale = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Pressable
      onPress={() => {
        if (!reduceMotion) scale.value = withSequence(withSpring(1.3, { damping: 8 }), withSpring(1));
        onPress();
      }}
      hitSlop={4}
      accessible={false}
      importantForAccessibility="no"
      style={{ padding: 2 }}
    >
      <Animated.View style={anim}>
        <Icon name={filled ? "star" : "star-outline"} size={size} color={filled ? c.warning : c.neutral300} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 2 },
});
