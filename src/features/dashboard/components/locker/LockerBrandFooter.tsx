import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { space, typography, useThemedStyles } from "../../../../theme";

/**
 * Branded footer for locker surfaces — fills the tab-bar clearance.
 * ponytail: continuous scale pulse removed (felt like jiggle under clips).
 */
export function LockerBrandFooter() {
  const { t } = useAppTranslation();
  const styles = useStyles();

  return (
    <View style={styles.wrap} accessibilityRole="text">
      <View style={styles.iconBadge}>
        <Ionicons name="shield-checkmark" size={16} color={styles.iconColor.color} />
      </View>
      <Text style={styles.title}>
        {t("locker.brandFooterTitle", { defaultValue: "Your NetQwix Locker" })}
      </Text>
      <Text style={styles.sub}>
        {t("locker.brandFooterSub", {
          defaultValue: "Clips, game plans & session assets — synced across devices.",
        })}
      </Text>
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
    })
  );
}
