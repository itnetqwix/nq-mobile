import React, { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  dismissPostLessonConcern,
  isPostLessonConcernDismissed,
} from "./postLessonConcernDismissStore";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../../../navigation/types";
import { useAppTranslation } from "../../../i18n/useAppTranslation";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";

type Props = {
  sessionId: string;
  otherPartyName?: string;
};

export function PostLessonConcernBanner({ sessionId, otherPartyName }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [dismissed, setDismissed] = useState(() => isPostLessonConcernDismissed(sessionId));

  const dismiss = useCallback(() => {
    dismissPostLessonConcern(sessionId);
    setDismissed(true);
  }, [sessionId]);

  const openReport = () => {
    navigation.navigate("Main", {
      screen: "Tabs",
      params: {
        screen: "Home",
        params: {
          screen: "ShellSurface",
          params: { surfaceId: "reportIssue", sessionId },
        },
      },
    } as never);
  };

  if (dismissed) return null;

  return (
    <View style={styles.banner}>
      <View style={styles.textCol}>
        <Text style={styles.title}>{t("sessions.postLessonConcern.title")}</Text>
        <Text style={styles.sub}>
          {otherPartyName
            ? t("sessions.postLessonConcern.bodyWith", { name: otherPartyName })
            : t("sessions.postLessonConcern.body")}
        </Text>
      </View>
      <Pressable style={styles.cta} onPress={openReport}>
        <Text style={styles.ctaText}>{t("sessions.postLessonConcern.report")}</Text>
      </Pressable>
      <Pressable
        onPress={dismiss}
        hitSlop={8}
        accessibilityLabel={t("sessions.postLessonConcern.dismissA11y")}
      >
        <Ionicons name="close" size={20} color={c.textMuted} />
      </Pressable>
    </View>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      banner: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginHorizontal: space.md,
        marginBottom: space.md,
        padding: space.md,
        borderRadius: radii.md,
        backgroundColor: c.warningSubtle,
        borderWidth: 1,
        borderColor: c.warning,
      },
      textCol: { flex: 1 },
      title: { ...typography.bodyMd, fontWeight: "700", color: c.text },
      sub: { ...typography.caption, color: c.textMuted, marginTop: 2 },
      cta: {
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: radii.sm,
        backgroundColor: c.brandNavy,
      },
      ctaText: { ...typography.caption, fontWeight: "700", color: c.brandTextOn },
    })
  );
}
