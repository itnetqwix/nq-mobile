import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { space, typography, useThemedStyles } from "../../../../theme";

type Props = {
  label: string;
  count?: number;
  action?: React.ReactNode;
  /** `region` = locker zone. `part` = category / date / person. */
  variant?: "region" | "part";
};

/** Section mark — short navy tick + title. No full-width rule. */
export function LockerRegionLabel({
  label,
  count,
  action,
  variant = "region",
}: Props) {
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      row: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: space.sm,
        marginTop: variant === "region" ? space.sm : 2,
        marginBottom: variant === "region" ? space.sm : 8,
      },
      lead: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        minWidth: 0,
      },
      tick: {
        width: variant === "region" ? 14 : 10,
        height: 2,
        borderRadius: 1,
        backgroundColor: palette.brandNavy,
      },
      region: {
        ...typography.titleSm,
        color: palette.text,
        flex: 1,
      },
      part: {
        ...typography.subtitle,
        color: palette.text,
        flex: 1,
      },
      count: {
        ...typography.caption,
        color: palette.textMuted,
        fontVariant: ["tabular-nums"],
      },
      trailing: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.xs,
        flexShrink: 0,
      },
    })
  );

  return (
    <View style={styles.row}>
      <View style={styles.lead}>
        <View style={styles.tick} />
        <Text style={variant === "region" ? styles.region : styles.part} numberOfLines={1}>
          {label}
        </Text>
      </View>
      <View style={styles.trailing}>
        {count != null ? <Text style={styles.count}>{count}</Text> : null}
        {action}
      </View>
    </View>
  );
}
