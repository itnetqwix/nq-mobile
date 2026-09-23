import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, typography, useThemeColors, useThemedStyles, type AppColors } from "../../../theme";
import { haptics } from "../../../lib/haptics";
import { Icon } from "@/components/ui";
import { useNetworkOnline } from "../../../lib/networkStatusStore";

function presencePalette(palette: AppColors, online: boolean) {
  if (online) {
    return {
      bg: palette.successSubtle,
      border: palette.success,
      ring: palette.success,
      dot: palette.success,
      title: palette.successText,
      subtitle: palette.successText,
      switchTrack: palette.success,
    };
  }
  return {
    bg: palette.surfaceElevated,
    border: palette.border,
    ring: palette.iconMuted,
    dot: palette.iconMuted,
    title: palette.text,
    subtitle: palette.textMuted,
    switchTrack: palette.iconMuted,
  };
}

type Props = {
  value: boolean;
  onToggle: (next: boolean) => Promise<void>;
  /** Flush inside a parent card (no outer margin / radius). */
  embedded?: boolean;
  /** Small header row: dot + label + switch (~40px). */
  compact?: boolean;
  /** Blocks turning online (going offline stays allowed). */
  disabled?: boolean;
};

export function TrainerOnlineToggle({
  value,
  onToggle,
  embedded,
  compact,
  disabled = false,
}: Props) {
  const { t  } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const deviceOnline = useNetworkOnline();
  const onlineColors = useMemo(() => presencePalette(c, true), [c]);
  const offlineColors = useMemo(() => presencePalette(c, false), [c]);

  const [displayOnline, setDisplayOnline] = useState(value);
  const pulse = useRef(new Animated.Value(1)).current;
  const blend = useRef(new Animated.Value(value ? 1 : 0)).current;

  useEffect(() => {
    setDisplayOnline(value);
    blend.setValue(value ? 1 : 0);
  }, [value, blend]);

  useEffect(() => {
    Animated.timing(blend, {
      toValue: displayOnline ? 1 : 0,
      duration: 280,
      useNativeDriver: false,
    }).start();
  }, [displayOnline, blend]);

  useEffect(() => {
    if (!displayOnline) {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.4, duration: 1000, useNativeDriver: false }),
        Animated.timing(pulse, { toValue: 1, duration: 1000, useNativeDriver: false }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [displayOnline, pulse]);

  const handleChange = useCallback(
    async (next: boolean) => {
      if (next === displayOnline) return;
      if (next && disabled) {
        Alert.alert(
          t("trainerOnline.alertTitle"),
          t("trainerOnline.setupRequired", {
            defaultValue: "Finish setup (including wallet PIN) before going online.",
          })
        );
        return;
      }

      const previous = displayOnline;
      setDisplayOnline(next);

      try {
        haptics.impact();
        await onToggle(next);
        haptics.success();
      } catch (e: unknown) {
        setDisplayOnline(previous);
        haptics.error();
        const message =
          e instanceof Error ? e.message : t("trainerOnline.updateFailed");
        Alert.alert(t("trainerOnline.alertTitle"), message);
      }
    },
    [disabled, displayOnline, onToggle, t]
  );

  const blockOnline = disabled && !displayOnline;

  const bgTint = blend.interpolate({
    inputRange: [0, 1],
    outputRange: [offlineColors.bg, onlineColors.bg],
  });

  const borderTint = blend.interpolate({
    inputRange: [0, 1],
    outputRange: [offlineColors.border, onlineColors.border],
  });

  const titleColor = blend.interpolate({
    inputRange: [0, 1],
    outputRange: [offlineColors.title, onlineColors.title],
  });

  const subtitleColor = blend.interpolate({
    inputRange: [0, 1],
    outputRange: [offlineColors.subtitle, onlineColors.subtitle],
  });

  const ringColor = blend.interpolate({
    inputRange: [0, 1],
    outputRange: [offlineColors.ring, onlineColors.ring],
  });

  const dotColor = blend.interpolate({
    inputRange: [0, 1],
    outputRange: [offlineColors.dot, onlineColors.dot],
  });

  const onlineA11y = t("trainerOnline.onlineA11y");
  const offlineA11y = t("trainerOnline.offlineA11y");

  if (compact) {
    return (
      <View
        style={styles.compactRow}
        accessibilityRole="switch"
        accessibilityState={{ checked: displayOnline, disabled: blockOnline }}
        accessibilityLabel={displayOnline ? onlineA11y : offlineA11y}
      >
        <Animated.View style={[styles.compactDot, { backgroundColor: dotColor }]} />
        <Pressable
          style={styles.compactLabelWrap}
          onPress={() => handleChange(!displayOnline)}
          disabled={blockOnline}
        >
          <Text style={styles.compactLabel} numberOfLines={1}>
            {displayOnline ? t("trainerOnline.online") : t("trainerOnline.offline")}
          </Text>
          {!deviceOnline ? (
            <Text style={styles.compactDeviceHint} numberOfLines={1}>
              {t("trainerOnline.deviceOfflineShort", { defaultValue: "No network" })}
            </Text>
          ) : null}
        </Pressable>
        <Switch
          value={displayOnline}
          onValueChange={handleChange}
          disabled={blockOnline}
          trackColor={{ false: offlineColors.switchTrack, true: onlineColors.switchTrack }}
          thumbColor={c.brandTextOn}
          ios_backgroundColor={displayOnline ? onlineColors.switchTrack : offlineColors.switchTrack}
          style={[styles.compactSwitch, blockOnline ? { opacity: 0.55 } : null]}
        />
      </View>
    );
  }

  return (
    <Animated.View
      style={[
        styles.card,
        embedded && styles.cardEmbedded,
        {
          backgroundColor: bgTint,
          borderColor: borderTint,
        },
      ]}
    >
      <View
        style={styles.pressable}
        accessibilityRole="switch"
        accessibilityState={{ checked: displayOnline, disabled: blockOnline }}
        accessibilityLabel={displayOnline ? onlineA11y : offlineA11y}
      >
        <View style={styles.iconWrap}>
          {displayOnline ? (
            <Animated.View
              style={[
                styles.statusRing,
                {
                  backgroundColor: ringColor,
                  transform: [{ scale: pulse }],
                  opacity: pulse.interpolate({
                    inputRange: [1, 1.4],
                    outputRange: [0.4, 0],
                  }),
                },
              ]}
            />
          ) : null}
          <Animated.View style={[styles.statusDot, { backgroundColor: dotColor }]}>
            <Icon
              name={displayOnline ? "checkmark-circle" : "moon-outline"}
              size={16}
              color={c.brandTextOn}
            />
          </Animated.View>
        </View>

        <Pressable
          style={styles.copy}
          onPress={() => handleChange(!displayOnline)}
          disabled={blockOnline}
        >
          <View style={styles.titleRow}>
            <Animated.Text style={[styles.title, { color: titleColor }]}>
              {displayOnline ? t("trainerOnline.onlineTitle") : t("trainerOnline.offlineTitle")}
            </Animated.Text>
          </View>
          <Animated.Text style={[styles.subtitle, { color: subtitleColor }]} numberOfLines={2}>
            {displayOnline
              ? t("trainerOnline.onlineSubtitle")
              : t("trainerOnline.offlineSubtitle", {
                  defaultValue: "Hidden from Instant Lesson",
                })}
          </Animated.Text>
          {!deviceOnline ? (
            <Text style={[styles.deviceHint, { color: c.textMuted }]} numberOfLines={2}>
              {t("trainerOnline.deviceOfflineHint", {
                defaultValue: "You're offline — status won't sync until you're back",
              })}
            </Text>
          ) : null}
        </Pressable>

        <View
          style={[
            styles.switchWrap,
            { backgroundColor: displayOnline ? onlineColors.switchTrack : offlineColors.switchTrack },
          ]}
        >
          <Switch
            value={displayOnline}
            onValueChange={handleChange}
            disabled={blockOnline}
            trackColor={{
              false: offlineColors.switchTrack,
              true: onlineColors.switchTrack,
            }}
            thumbColor={c.brandTextOn}
            ios_backgroundColor={displayOnline ? onlineColors.switchTrack : offlineColors.switchTrack}
            style={[styles.switch, blockOnline ? { opacity: 0.55 } : null]}
          />
        </View>
      </View>
    </Animated.View>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      card: {
        marginTop: space.md,
        borderRadius: radii.lg,
        borderWidth: 1.5,
        overflow: "hidden",
      },
      cardEmbedded: {
        marginTop: 0,
        borderRadius: 0,
        borderWidth: 0,
      },
      pressable: {
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: 10,
        paddingHorizontal: space.md,
        gap: space.sm,
        minHeight: 52,
      },
      iconWrap: {
        width: 32,
        height: 32,
        alignItems: "center",
        justifyContent: "center",
      },
      statusRing: {
        position: "absolute",
        width: 32,
        height: 32,
        borderRadius: 16,
      },
      statusDot: {
        width: 28,
        height: 28,
        borderRadius: 14,
        alignItems: "center",
        justifyContent: "center",
      },
      copy: {
        flex: 1,
        paddingRight: space.xs,
      },
      titleRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
      },
      title: {
        ...typography.bodySm,
        fontWeight: "700",
      },
      subtitle: {
        ...typography.caption,
        marginTop: 2,
        lineHeight: 15,
        fontWeight: "500",
      },
      deviceHint: {
        ...typography.caption,
        marginTop: 4,
        lineHeight: 14,
        fontWeight: "500",
      },
      syncSpinner: {
        marginLeft: 2,
      },
      switchWrap: {
        borderRadius: 16,
        overflow: "hidden",
        justifyContent: "center",
        alignItems: "center",
      },
      switch: {
        transform: Platform.OS === "ios" ? [{ scaleX: 0.92 }, { scaleY: 0.92 }] : [],
        margin: Platform.OS === "ios" ? -2 : 0,
      },
      compactRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        minHeight: 40,
        paddingHorizontal: 2,
      },
      compactDot: {
        width: 10,
        height: 10,
        borderRadius: 5,
      },
      compactLabelWrap: {
        flexShrink: 1,
        marginRight: 2,
        justifyContent: "center",
      },
      compactLabel: {
        ...typography.caption,
        fontWeight: "700",
        color: palette.text,
        lineHeight: 12,
        textAlignVertical: "center",
      },
      compactDeviceHint: {
        ...typography.caption,
        fontWeight: "500",
        color: palette.textMuted,
        fontSize: 10,
        lineHeight: 12,
        marginTop: 1,
      },
      compactSwitch: {
        transform: Platform.OS === "ios" ? [{ scaleX: 0.82 }, { scaleY: 0.82 }] : [],
        marginLeft: "auto" as const,
      },
    })
  );
}
