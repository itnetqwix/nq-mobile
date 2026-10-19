import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Avatar, Icon } from "../../../components/ui";
import { getS3ImageUrl } from "../../../lib/imageUtils";
import { FadeInView, PopBadge } from "../../../lib/motion/FadeInView";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";

export type ConversationRowProps = {
  index: number;
  name: string;
  avatarUri?: string | null;
  isGroup: boolean;
  online: boolean;
  /** Already formatted: type labels, "You:" / sender prefix applied. */
  preview: string;
  time: string;
  unread: number;
  /** Accessible summary, e.g. "Sam, 3 unread messages, Thursday: see you at 5". */
  a11yLabel: string;
  onPress: () => void;
  onLongPress: () => void;
  onlineLabel: string;
};

const AVATAR = 52;

/**
 * One inbox row. Unread rows are visibly heavier (bold name + preview, accented time) so the
 * list can be scanned for what needs attention; the count badge alone was easy to miss.
 */
function ConversationRowImpl({
  index,
  name,
  avatarUri,
  isGroup,
  online,
  preview,
  time,
  unread,
  a11yLabel,
  onPress,
  onLongPress,
  onlineLabel,
}: ConversationRowProps) {
  const c = useThemeColors();
  const styles = useThemedStyles((p) =>
    StyleSheet.create({
      row: {
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: space.md,
        paddingVertical: 12,
        gap: space.md,
        minHeight: 72,
      },
      rowPressed: { backgroundColor: p.surfaceMuted },
      rowUnread: { backgroundColor: `${p.brandNavy}08` },
      avatarWrap: { position: "relative" },
      groupFallback: {
        width: AVATAR,
        height: AVATAR,
        borderRadius: AVATAR / 2,
        backgroundColor: p.brandNavy,
        alignItems: "center",
        justifyContent: "center",
      },
      onlineDot: {
        position: "absolute",
        bottom: 0,
        right: 0,
        width: 14,
        height: 14,
        borderRadius: 7,
        backgroundColor: p.chatPresence,
        borderWidth: 2,
        borderColor: p.surface,
      },
      content: { flex: 1, minWidth: 0 },
      top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
      name: { ...typography.subtitle, color: p.text, flex: 1, marginRight: space.sm },
      nameUnread: { fontWeight: "700" },
      time: { ...typography.caption, color: p.textMuted },
      timeUnread: { color: p.brandNavy, fontWeight: "700" },
      bottom: { flexDirection: "row", alignItems: "center", marginTop: 3, gap: space.sm },
      previewWrap: { flex: 1, minWidth: 0 },
      online: { ...typography.caption, fontWeight: "600", color: p.chatPresence, marginBottom: 1 },
      preview: { ...typography.bodySm, color: p.textMuted },
      previewUnread: { color: p.text, fontWeight: "600" },
      badge: {
        backgroundColor: p.brandNavy,
        borderRadius: radii.pill,
        minWidth: 22,
        height: 22,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 6,
      },
      badgeText: { ...typography.caption, color: p.brandTextOn, fontWeight: "700" },
    })
  );

  const hasAvatar = !!getS3ImageUrl(avatarUri ?? undefined);
  const hasUnread = unread > 0;

  return (
    <FadeInView index={index}>
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={350}
        accessibilityRole="button"
        accessibilityLabel={a11yLabel}
        accessibilityHint="Opens the conversation. Long press for more options."
        style={({ pressed }) => [styles.row, hasUnread && styles.rowUnread, pressed && styles.rowPressed]}
      >
        <View style={styles.avatarWrap}>
          {isGroup && !hasAvatar ? (
            <View style={styles.groupFallback}>
              <Icon name="people" size={24} color={c.brandTextOn} />
            </View>
          ) : (
            <Avatar
              uri={avatarUri ?? undefined}
              name={name}
              style={{ width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2 }}
            />
          )}
          {online && !isGroup ? <View style={styles.onlineDot} /> : null}
        </View>
        <View style={styles.content}>
          <View style={styles.top}>
            <Text style={[styles.name, hasUnread && styles.nameUnread]} numberOfLines={1}>
              {name}
            </Text>
            {!!time && <Text style={[styles.time, hasUnread && styles.timeUnread]}>{time}</Text>}
          </View>
          <View style={styles.bottom}>
            <View style={styles.previewWrap}>
              {online && !isGroup ? <Text style={styles.online}>{onlineLabel}</Text> : null}
              <Text style={[styles.preview, hasUnread && styles.previewUnread]} numberOfLines={1}>
                {preview}
              </Text>
            </View>
            <PopBadge active={hasUnread} style={styles.badge}>
              <Text style={styles.badgeText}>{unread > 99 ? "99+" : unread}</Text>
            </PopBadge>
          </View>
        </View>
      </Pressable>
    </FadeInView>
  );
}

export const ConversationRow = React.memo(ConversationRowImpl);
