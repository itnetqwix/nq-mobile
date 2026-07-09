import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { HomeStackParamList } from "../../../navigation/types";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";

export function PracticeSessionScreen() {
  const { t } = useTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const navigation = useNavigation<NativeStackNavigationProp<HomeStackParamList>>();

  const comingSoonItems = useMemo(
    () => [
      t("practiceSession.drills"),
      t("practiceSession.streaks"),
      t("practiceSession.soloRecording"),
    ],
    [t]
  );

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.heroCard}>
        <Ionicons name="fitness-outline" size={40} color={c.brandNavy} />
        <Text style={styles.heroTitle}>{t("practiceSession.title")}</Text>
        <Text style={styles.heroSub}>{t("practiceSession.subtitle")}</Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t("practiceSession.availableNow")}</Text>
        <Text style={styles.sectionBody}>{t("practiceSession.availableBody")}</Text>
        <Pressable
          style={styles.actionBtn}
          onPress={() => navigation.navigate("ShellSurface", { surfaceId: "clips" })}
        >
          <Ionicons name="videocam-outline" size={20} color={c.brandTextOn} />
          <Text style={styles.actionBtnText}>{t("practiceSession.openClips")}</Text>
        </Pressable>
        <Pressable
          style={[styles.actionBtn, styles.actionBtnSecondary]}
          onPress={() => navigation.navigate("ShellSurface", { surfaceId: "clipSubmissions" })}
        >
          <Ionicons name="cloud-upload-outline" size={20} color={c.brandNavy} />
          <Text style={[styles.actionBtnText, styles.actionBtnTextSecondary]}>
            {t("practiceSession.submitToLibrary")}
          </Text>
        </Pressable>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t("practiceSession.comingSoon")}</Text>
        {comingSoonItems.map((item) => (
          <View key={item} style={styles.bulletRow}>
            <Ionicons name="ellipse-outline" size={14} color={c.textMuted} />
            <Text style={styles.bulletText}>{item}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: c.surface },
      content: { padding: space.md, gap: space.md, paddingBottom: space.xl },

      heroCard: {
        backgroundColor: c.surfaceElevated,
        borderRadius: radii.md,
        padding: space.lg,
        alignItems: "center",
        gap: space.sm,
        borderWidth: 1,
        borderColor: c.border,
      },
      heroTitle: { ...typography.titleMd, color: c.brandNavy },
      heroSub: { ...typography.bodyMd, color: c.textMuted, textAlign: "center" },

      section: {
        backgroundColor: c.surfaceElevated,
        borderRadius: radii.md,
        padding: space.md,
        gap: space.sm,
        borderWidth: 1,
        borderColor: c.border,
      },
      sectionTitle: { ...typography.titleSm, color: c.text },
      sectionBody: { ...typography.bodyMd, color: c.textMuted },
      actionBtn: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        backgroundColor: c.brandNavy,
        paddingVertical: 12,
        borderRadius: radii.md,
        marginTop: space.xs,
      },
      actionBtnSecondary: {
        backgroundColor: c.surfaceMuted,
        borderWidth: 1,
        borderColor: c.border,
      },
      actionBtnText: { color: c.brandTextOn, fontWeight: "700", fontSize: 15 },
      actionBtnTextSecondary: { color: c.brandNavy },
      bulletRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
      bulletText: { ...typography.bodyMd, color: c.textSecondary, flex: 1 },
    })
  );
}
