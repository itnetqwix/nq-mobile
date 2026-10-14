import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "@/components/ui";
import { radii, space, typography, useThemedStyles, useThemeColors } from "../../../theme";
import { formatTime } from "../lib/chatFormat";
import type { GamePlanChatMeta } from "../../sessions/lib/gamePlanChatMeta";

type Props = {
  meta: GamePlanChatMeta;
  createdAt: string;
  busy?: boolean;
  onOpen: (sessionId: string, title?: string) => void;
  onLongPress?: () => void;
};

/**
 * Centered system card posted by the server when a lesson's game plan PDF is ready.
 * Both the coach and the enthusiast see it in the same thread.
 */
export const GamePlanMessageCard = React.memo(function GamePlanMessageCard({
  meta,
  createdAt,
  busy,
  onOpen,
  onLongPress,
}: Props) {
  const c = useThemeColors();
  const styles = useStyles();
  const title = meta.title?.trim() || "Game plan";
  const heading = meta.updated ? "Game plan updated" : "Game plan ready";
  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => onOpen(meta.sessionId, title)}
        onLongPress={onLongPress}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={`${heading}: ${title}. Open game plan`}
        style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}
      >
        <View style={styles.iconWrap}>
          <Icon name="document-text-outline" size={22} color={c.brandNavy} />
        </View>
        <View style={styles.body}>
          <Text style={styles.heading}>{heading}</Text>
          <Text style={styles.title} numberOfLines={2}>
            {title}
          </Text>
          <View style={styles.ctaRow}>
            {busy ? (
              <ActivityIndicator size="small" color={c.brandNavy} />
            ) : (
              <Text style={styles.cta}>Open game plan</Text>
            )}
            <Text style={styles.time}>{formatTime(createdAt)}</Text>
          </View>
        </View>
      </Pressable>
    </View>
  );
});

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      row: { alignItems: "center", paddingHorizontal: space.md, marginVertical: space.sm },
      card: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        width: "100%",
        maxWidth: 420,
        padding: space.md,
        borderRadius: radii.lg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
        backgroundColor: palette.brandAccentSubtle,
      },
      iconWrap: {
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.surfaceElevated,
      },
      body: { flex: 1, gap: 2 },
      heading: { ...typography.caption, color: palette.textMuted, fontWeight: "700" },
      title: { ...typography.bodyMd, color: palette.text, fontWeight: "700" },
      ctaRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4, minHeight: 20 },
      cta: { ...typography.caption, color: palette.brandNavy, fontWeight: "800" },
      time: { ...typography.caption, color: palette.textMuted },
    })
  );
}
