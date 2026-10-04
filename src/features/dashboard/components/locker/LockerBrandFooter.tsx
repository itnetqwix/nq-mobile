import React, { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, typography, useThemedStyles } from "../../../../theme";
import { Icon } from "@/components/ui";
import { FeedbackSheet } from "../../../feedback/FeedbackSheet";

/**
 * Branded footer for locker surfaces — fills the tab-bar clearance.
 * ponytail: continuous scale pulse removed (felt like jiggle under clips).
 */
export function LockerBrandFooter() {
  const { t } = useAppTranslation();
  const styles = useStyles();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const closeFeedback = useCallback(() => setFeedbackOpen(false), []);

  return (
    <View style={styles.wrap}>
      <View style={styles.iconBadge}>
        <Icon name="shield-checkmark" size={16} color={styles.iconColor.color} />
      </View>
      <Text style={styles.title}>
        {t("locker.brandFooterTitle", { defaultValue: "Your NetQwix Locker" })}
      </Text>
      <Text style={styles.sub}>
        {t("locker.brandFooterSub", {
          defaultValue: "Clips, game plans & session assets — synced across devices.",
        })}
      </Text>

      <Pressable
        onPress={() => setFeedbackOpen(true)}
        style={({ pressed }) => [styles.feedbackCard, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={t("feedback.title")}
      >
        <Icon name="chatbubble-ellipses-outline" size={18} color={styles.iconColor.color} />
        <View style={styles.feedbackText}>
          <Text style={styles.feedbackTitle}>{t("feedback.title")}</Text>
          <Text style={styles.feedbackSub} numberOfLines={2}>
            {t("feedback.subtitle")}
          </Text>
        </View>
        <Icon name="chevron-forward" size={16} color={styles.chevron.color} />
      </Pressable>

      <FeedbackSheet visible={feedbackOpen} onClose={closeFeedback} isSignedIn source="locker" />
    </View>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      wrap: {
        alignItems: "center",
        paddingTop: space.xs,
        paddingBottom: space.xs,
      },
      iconBadge: {
        width: 32,
        height: 32,
        borderRadius: 16,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.brandSubtle,
        borderWidth: 1,
        borderColor: palette.brandAccentSubtle,
        marginBottom: 6,
      },
      iconColor: { color: palette.brandNavy },
      chevron: { color: palette.textMuted },
      title: {
        ...typography.titleSm,
        color: palette.text,
        fontWeight: "700",
        textAlign: "center",
      },
      sub: {
        ...typography.caption,
        color: palette.textMuted,
        textAlign: "center",
        marginTop: 4,
        paddingHorizontal: space.lg,
        lineHeight: 18,
      },
      feedbackCard: {
        alignSelf: "stretch",
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        minHeight: 44,
        marginTop: space.md,
        marginHorizontal: space.md,
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        borderRadius: radii.md,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.surface,
      },
      pressed: { opacity: 0.7 },
      feedbackText: { flex: 1 },
      feedbackTitle: {
        ...typography.caption,
        color: palette.text,
        fontWeight: "700",
      },
      feedbackSub: {
        ...typography.caption,
        color: palette.textMuted,
        marginTop: 2,
      },
    })
  );
}
