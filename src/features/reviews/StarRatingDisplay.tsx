import React from "react";
import { View } from "react-native";
import { Icon } from "@/components/ui";
import { useThemeColors } from "../../theme";

type Props = { value: number; size?: number; gap?: number };

/** Read-only stars with fractional fill (4.5 shows a half star). */
export function StarRatingDisplay({ value, size = 14, gap = 2 }: Props) {
  const c = useThemeColors();
  return (
    <View
      style={{ flexDirection: "row", gap }}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${value.toFixed(1)} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((n) => {
        const fill = Math.max(0, Math.min(1, value - (n - 1)));
        return (
          <View key={n} style={{ width: size, height: size }}>
            <Icon name="star-outline" size={size} color={c.neutral300} style={{ position: "absolute" }} />
            {fill > 0 ? (
              <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: size * fill, overflow: "hidden" }}>
                <Icon name="star" size={size} color={c.warning} />
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
