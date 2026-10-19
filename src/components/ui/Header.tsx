import React from "react";
import { Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { haptics } from "../../lib/haptics";
import { layout, radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";
import { BackButton } from "./BackButton";
import { Icon, type IconName } from "./Icon";

export type HeaderAction = {
  icon?: IconName;
  label?: string;
  onPress: () => void;
  accessibilityLabel?: string;
  badge?: number;
};

export type HeaderProps = {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  /** Custom left element (overrides back button). */
  left?: React.ReactNode;
  /** Right-aligned action buttons. */
  actions?: HeaderAction[];
  /** Hide bottom hairline, e.g. for hero screens. */
  hideDivider?: boolean;
  /** Use a transparent background — combine with a hero gradient below. */
  transparent?: boolean;
  /** Skip safe-area top padding (e.g. when inside a modal). */
  skipTopInset?: boolean;
  /** Extra content rendered below the title row, e.g. live stats or a hero CTA. */
  heroSlot?: React.ReactNode;
  style?: ViewStyle;
};

/**
 * Shared screen header. Stacks title + subtitle and supports a back button
 * plus up to ~3 right actions. Use whenever a screen needs its own chrome
 * (i.e. anywhere we previously hand-rolled a `View` with `style={{ flexDirection: "row" }}`).
 */
export function Header({
  title,
  subtitle,
  onBack,
  left,
  actions,
  hideDivider,
  transparent,
  skipTopInset,
  heroSlot,
  style,
}: HeaderProps) {
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const topPad = skipTopInset ? 0 : insets.top;
  // Both side blocks share one width so the title stays optically centered.
  const sideWidth = Math.max(layout.minTapTarget, (actions?.length ?? 0) * layout.minTapTarget);
  const styles = useThemedStyles((colors) =>
    StyleSheet.create({
      wrap: {
        flexDirection: "row",
        alignItems: "center",
        minHeight: 52,
        paddingBottom: space.xs,
        gap: space.xs,
      },
      leftBlock: { width: sideWidth, alignItems: "flex-start", justifyContent: "center" },
      actionsBlock: {
        width: sideWidth,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "flex-end",
      },
      titleBlock: { flex: 1, alignItems: "center", justifyContent: "center" },
      title: { textAlign: "center", color: colors.text },
      subtitle: { color: colors.textMuted, marginTop: space.xxs, textAlign: "center" },
      heroSlot: {
        paddingBottom: space.sm,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: colors.border,
      },
    })
  );

  return (
    <View
      style={[
        {
          paddingTop: topPad + (Platform.OS === "android" ? space.xs : space.xxs),
          paddingLeft: space.sm + insets.left,
          paddingRight: space.sm + insets.right,
          backgroundColor: transparent ? "transparent" : c.surface,
          borderBottomWidth: hideDivider || heroSlot ? 0 : StyleSheet.hairlineWidth,
          borderBottomColor: c.border,
        },
        style,
      ]}
    >
      <View style={styles.wrap}>
        <View style={styles.leftBlock}>
          {left ?? (onBack ? <BackButton onPress={onBack} /> : null)}
        </View>

        <View style={styles.titleBlock} accessible accessibilityRole="header" accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}>
          <Text style={[typography.titleSm, styles.title]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={[typography.caption, styles.subtitle]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>

        <View style={styles.actionsBlock}>
          {(actions ?? []).map((a, idx) => (
            <ActionBtn key={idx} action={a} />
          ))}
        </View>
      </View>

      {heroSlot ? (
        <View style={[styles.heroSlot, hideDivider && { borderBottomWidth: 0 }]}>
          {heroSlot}
        </View>
      ) : null}
    </View>
  );
}

function ActionBtn({ action }: { action: HeaderAction }) {
  const c = useThemeColors();
  const { t } = useAppTranslation();
  const styles = useThemedStyles((colors) =>
    StyleSheet.create({
      btn: {
        minWidth: layout.minTapTarget,
        minHeight: layout.minTapTarget,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: space.xs,
        borderRadius: radii.pill,
      },
      badge: {
        position: "absolute",
        top: space.xs,
        right: space.xs,
        minWidth: 16,
        height: 16,
        borderRadius: radii.pill,
        backgroundColor: colors.danger,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: space.xxs,
      },
      badgeText: { ...typography.nano, color: colors.brandTextOn },
    })
  );
  const badge = typeof action.badge === "number" && action.badge > 0 ? action.badge : 0;

  return (
    <Pressable
      onPress={() => {
        haptics.tap();
        action.onPress();
      }}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={
        (action.accessibilityLabel ?? action.label ?? t("common.action", { defaultValue: "Action" })) +
        (badge ? `, ${badge}` : "")
      }
      style={({ pressed }) => [styles.btn, pressed && { opacity: 0.6 }]}
    >
      {action.icon ? <Icon name={action.icon} size={22} color={c.text} /> : null}
      {action.label ? (
        <Text style={[typography.label, { color: c.text, marginLeft: action.icon ? space.xs : 0 }]}>
          {action.label}
        </Text>
      ) : null}
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge > 99 ? "99+" : badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}
