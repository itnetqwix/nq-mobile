import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, type IconName } from "./Icon";
import { useReduceMotion } from "../../lib/a11y/useReduceMotion";
import { notify, subscribeFeedback, type FeedbackToast } from "../../lib/ui/notify";
import { radii, space, themedShadow, typography, useTheme, useThemedStyles } from "../../theme";

const ICONS: Record<FeedbackToast["tone"], IconName> = {
  success: "checkmark-circle",
  error: "alert-circle",
  info: "information-circle",
};

/** Bottom pill that renders `notify.*` calls. Mount once near the app root. */
export function FeedbackToastHost() {
  const [toast, setToast] = useState<FeedbackToast | null>(null);
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const { scheme } = useTheme();
  const styles = useThemedStyles((c) =>
    StyleSheet.create({
      wrap: { position: "absolute", left: space.md, right: space.md, alignItems: "center", zIndex: 10_000 },
      pill: {
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        maxWidth: 520,
        width: "100%",
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderRadius: radii.lg,
        backgroundColor: c.text,
        ...themedShadow("lg", scheme === "dark"),
      },
      message: { ...typography.bodySm, color: c.surface, flex: 1, fontWeight: "600" },
      action: { ...typography.bodySm, color: c.brandAccent, fontWeight: "800" },
      success: { color: c.success },
      error: { color: c.danger },
      info: { color: c.info },
    })
  );

  useEffect(() => subscribeFeedback(setToast), []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(notify.dismiss, toast.durationMs);
    return () => clearTimeout(id);
  }, [toast]);

  if (!toast) return null;
  const toneColor = styles[toast.tone].color as string;

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: insets.bottom + 88 }]}>
      <Animated.View
        key={toast.id}
        entering={reduceMotion ? undefined : FadeInDown.springify().damping(18)}
        exiting={reduceMotion ? undefined : FadeOutDown.duration(160)}
        style={styles.pill}
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
      >
        <Icon name={ICONS[toast.tone]} size={20} color={toneColor} />
        <Text style={styles.message} numberOfLines={3}>
          {toast.message}
        </Text>
        {toast.action ? (
          <Pressable
            hitSlop={12}
            accessibilityRole="button"
            onPress={() => {
              toast.action?.onPress();
              notify.dismiss();
            }}
          >
            <Text style={styles.action}>{toast.action.label}</Text>
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}
