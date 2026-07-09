import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "../../../../i18n/useAppTranslation";
import { haptics } from "../../../../lib/haptics";
import { radii, space, typography, useTheme, themedShadow, useThemeColors, useThemedStyles } from "../../../../theme";

type Props = {
  onPress: () => void;
};

/**
 * Marketplace-style hero shown to guests. "First lesson on us" is the
 * highest-converting CTA we have for unsigned users, so it gets the most
 * visible card above the trainer feed.
 */
export function FreeIntroLessonHero({ onPress }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const { scheme } = useTheme();
  const styles = useStyles(scheme === "dark");

  return (
    <Pressable
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.root,
        { backgroundColor: c.brandNavy },
        pressed && { opacity: 0.92, transform: [{ scale: 0.995 }] },
      ]}
      accessibilityRole="button"
      accessibilityLabel={t("guest.hero.freeIntroCta")}
    >
      <View style={styles.eyebrowPill}>
        <Ionicons name="sparkles" size={12} color={c.brandTextOn} />
        <Text style={styles.eyebrow}>{t("guest.hero.freeIntroEyebrow")}</Text>
      </View>
      <Text style={styles.title}>{t("guest.hero.freeIntroTitle")}</Text>
      <Text style={styles.body}>{t("guest.hero.freeIntroBody")}</Text>
      <View style={styles.ctaRow}>
        <View style={[styles.cta, { backgroundColor: c.surfaceOnMediaStrong }]}>
          <Text style={[styles.ctaText, { color: c.brandNavy }]}>
            {t("guest.hero.freeIntroCta")}
          </Text>
          <Ionicons name="arrow-forward" size={16} color={c.brandNavy} />
        </View>
      </View>
      <View style={styles.decorOne} />
      <View style={styles.decorTwo} />
    </Pressable>
  );
}

function useStyles(isDark: boolean) {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      root: {
        borderRadius: radii.lg,
        padding: space.lg,
        overflow: "hidden",
        position: "relative",
        marginBottom: space.md,
        ...themedShadow("md", isDark),
      },
      eyebrowPill: {
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 999,
        marginBottom: space.sm,
        backgroundColor: palette.surfaceOnMedia,
      },
      eyebrow: {
        color: palette.brandTextOn,
        fontWeight: "800",
        fontSize: 11,
        letterSpacing: 1,
      },
      title: {
        ...typography.titleLg,
        color: palette.brandTextOn,
        fontWeight: "800",
        marginBottom: 6,
      },
      body: {
        color: palette.surfaceOnMedia,
        lineHeight: 21,
        fontSize: 14,
        maxWidth: 320,
      },
      ctaRow: { flexDirection: "row", marginTop: space.md },
      cta: {
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingHorizontal: 16,
        paddingVertical: 11,
        borderRadius: 999,
      },
      ctaText: { fontWeight: "800", fontSize: 14 },
      decorOne: {
        position: "absolute",
        width: 180,
        height: 180,
        borderRadius: 90,
        backgroundColor: palette.surfaceOnMedia,
        opacity: 0.35,
        right: -50,
        top: -60,
      },
      decorTwo: {
        position: "absolute",
        width: 100,
        height: 100,
        borderRadius: 50,
        backgroundColor: palette.surfaceOnMedia,
        opacity: 0.28,
        right: 30,
        bottom: -30,
      },
    })
  );
}
