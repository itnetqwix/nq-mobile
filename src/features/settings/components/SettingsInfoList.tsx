import React from "react";
import { StyleSheet, View } from "react-native";
import { AppText, Card, GroupedRows, IconTile, type IconName } from "../../../components/ui";
import { radii, space, useThemeColors } from "../../../theme";

export type SettingsInfoItem = { icon: IconName; text: string };

/** Read-only checklist card: icon tile + sentence per row, hairlines between. */
export function SettingsInfoList({ items }: { items: SettingsInfoItem[] }) {
  const c = useThemeColors();
  return (
    <Card variant="outlined" padding={0} style={{ borderRadius: radii.xl, overflow: "hidden" }}>
      <GroupedRows inset={space.md + 32 + space.smd}>
        {items.map((item) => (
          <View key={item.icon + item.text} style={styles.row}>
            <IconTile name={item.icon} size="sm" />
            <AppText variant="bodySm" tone="muted" style={styles.text}>
              {item.text}
            </AppText>
          </View>
        ))}
      </GroupedRows>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.smd,
    paddingHorizontal: space.md,
    paddingVertical: space.smd,
  },
  text: { flex: 1 },
});
