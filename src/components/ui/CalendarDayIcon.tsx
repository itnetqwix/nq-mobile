import React, { useMemo } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { resolveCalendarDay } from "../../lib/calendar/resolveCalendarDay";
import { Icon } from "./Icon";

type Props = {
  size?: number;
  color?: string;
  /** IANA zone; defaults to device locale. */
  timeZone?: string;
  style?: StyleProp<ViewStyle>;
};

export { resolveCalendarDay };

/**
 * Calendar glyph with today's date — Hugeicons' calendar art ships a static
 * day numeral; we use the clear variant and paint the live day on top.
 */
export function CalendarDayIcon({ size = 20, color = "#000", timeZone, style }: Props) {
  const day = useMemo(() => resolveCalendarDay(timeZone), [timeZone]);
  const dayFontSize = Math.max(7, Math.round(size * 0.36));

  return (
    <View style={[styles.host, { width: size, height: size }, style]}>
      <Icon name="calendar-clear-outline" size={size} color={color} />
      <Text
        allowFontScaling={false}
        style={[
          styles.day,
          {
            fontSize: dayFontSize,
            color,
            top: size * 0.36,
            lineHeight: dayFontSize + 1,
          },
        ]}
      >
        {day}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    alignItems: "center",
    justifyContent: "center",
  },
  day: {
    position: "absolute",
    fontWeight: "800",
    textAlign: "center",
    width: "100%",
  },
});
