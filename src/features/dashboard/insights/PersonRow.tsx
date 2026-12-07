import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Avatar } from "../../../components/ui/Avatar";
import { radii, space, typography, useThemeColors } from "../../../theme";

export function PersonRow({
  name,
  avatar,
  detail,
  button,
  done,
  onPress,
}: {
  name: string;
  avatar: string | null;
  detail: string;
  button: string;
  /** Already sent: the button is disabled. */
  done?: boolean;
  onPress: () => void;
}) {
  const c = useThemeColors();
  return (
    <View style={styles.row}>
      <Avatar uri={avatar} name={name} size="sm" />
      <View style={{ flex: 1 }}>
        <Text style={[typography.label, { color: c.textHeading }]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={[typography.caption, { color: c.textMuted }]}>{detail}</Text>
      </View>
      <Pressable
        onPress={onPress}
        disabled={done}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={`${button} ${name}`}
        accessibilityState={{ disabled: !!done }}
        style={({ pressed }) => [styles.button, { borderColor: c.inputBorder }, (pressed || done) && { opacity: 0.5 }]}
      >
        <Text style={[typography.label, { color: c.brandAccent }]}>{button}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.smd, minHeight: 44 },
  button: {
    minHeight: 36,
    paddingHorizontal: space.smd,
    borderRadius: radii.xl,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
