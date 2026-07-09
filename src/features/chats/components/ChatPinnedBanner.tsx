import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { radii, space, typography, useThemeColors } from "../../../theme";
import {
  getPinnedMessageCollapsed,
  setPinnedMessageCollapsed,
} from "../lib/chatPinnedUiPrefs";

type Props = {
  conversationId: string;
  title: string;
  preview: string;
  onPress: () => void;
};

export function ChatPinnedBanner({ conversationId, title, preview, onPress }: Props) {
  const c = useThemeColors();
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    void getPinnedMessageCollapsed(conversationId).then(setCollapsed);
  }, [conversationId]);

  if (collapsed) {
    return (
      <Pressable
        style={[styles.collapsed, { backgroundColor: c.brandSubtle, borderColor: c.border }]}
        onPress={onPress}
      >
        <Ionicons name="pin" size={14} color={c.brandNavy} />
        <Text style={[styles.collapsedText, { color: c.brandNavy }]} numberOfLines={1}>
          {title}
        </Text>
      </Pressable>
    );
  }

  return (
    <View style={[styles.banner, { backgroundColor: c.surfaceElevated, borderColor: c.border }]}>
      <Pressable style={styles.body} onPress={onPress}>
        <Ionicons name="pin" size={16} color={c.brandNavy} />
        <View style={styles.textCol}>
          <Text style={[styles.title, { color: c.text }]}>{title}</Text>
          <Text style={[styles.preview, { color: c.textMuted }]} numberOfLines={2}>
            {preview}
          </Text>
        </View>
      </Pressable>
      <Pressable
        hitSlop={8}
        onPress={() => {
          setCollapsed(true);
          void setPinnedMessageCollapsed(conversationId, true);
        }}
      >
        <Ionicons name="chevron-up" size={18} color={c.textMuted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    marginHorizontal: space.md,
    marginTop: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  body: { flex: 1, flexDirection: "row", alignItems: "center", gap: space.sm },
  textCol: { flex: 1, minWidth: 0 },
  title: { ...typography.caption, fontWeight: "700" },
  preview: { ...typography.caption, marginTop: 2 },
  collapsed: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginHorizontal: space.md,
    marginTop: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: 8,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  collapsedText: { ...typography.caption, fontWeight: "600", flex: 1 },
});
