import React, { useEffect, useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { AppText, Icon } from "../../../components/ui";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import { useThemeColors } from "../../../theme";

type Props = {
  onPress: () => void;
  color?: string;
  unreadCount?: number;
  accessibilityLabel: string;
};

const MAX_BADGE = 9;

/**
 * Bell with an unread count badge for the locker / dashboard header. The badge
 * pops in and the bell gives a short ring when new notifications arrive.
 */
export function NotificationBellButton({
  onPress,
  color,
  unreadCount = 0,
  accessibilityLabel,
}: Props) {
  const c = useThemeColors();
  const reduceMotion = useReduceMotion();
  const iconColor = color ?? c.brandNavy;
  const hasUnread = unreadCount > 0;

  const badgeScale = useSharedValue(hasUnread ? 1 : 0);
  const ring = useSharedValue(0);
  const previous = useRef(unreadCount);

  useEffect(() => {
    const increased = unreadCount > previous.current;
    previous.current = unreadCount;

    if (reduceMotion) {
      badgeScale.value = hasUnread ? 1 : 0;
      return;
    }
    if (!hasUnread) {
      badgeScale.value = withTiming(0, { duration: 120 });
      return;
    }
    badgeScale.value = withSequence(
      withTiming(0.6, { duration: 0 }),
      withSpring(1, { damping: 8, stiffness: 260 })
    );
    if (increased) {
      ring.value = withSequence(
        withTiming(14, { duration: 70 }),
        withTiming(-12, { duration: 100 }),
        withTiming(8, { duration: 90 }),
        withTiming(-4, { duration: 80 }),
        withTiming(0, { duration: 70 })
      );
    }
  }, [unreadCount, hasUnread, reduceMotion, badgeScale, ring]);

  const bellStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${ring.value}deg` }],
  }));
  const badgeStyle = useAnimatedStyle(() => ({
    transform: [{ scale: badgeScale.value }],
    opacity: badgeScale.value,
  }));

  const label = unreadCount > MAX_BADGE ? `${MAX_BADGE}+` : String(unreadCount);

  return (
    <Pressable
      onPress={onPress}
      hitSlop={12}
      style={styles.hit}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
    >
      <Animated.View style={bellStyle}>
        <Icon name="notifications-outline" size={24} color={iconColor} />
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.badge,
          { backgroundColor: c.danger, borderColor: c.surfaceElevated },
          badgeStyle,
        ]}
      >
        <View>
          <AppText variant="nano" style={{ color: c.brandTextOn }}>
            {label}
          </AppText>
        </View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hit: { padding: 4, position: "relative" },
  badge: {
    position: "absolute",
    top: 0,
    right: 0,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 3,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
});
