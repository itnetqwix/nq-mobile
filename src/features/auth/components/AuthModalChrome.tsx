import { useRoute } from "@react-navigation/native";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { space, typography, useThemeColors } from "../../../theme";
import { AmbientGlow } from "../../../components/splash/AmbientGlow";
import type { AuthScreenParams } from "../types/authIntent";

type Props = {
  children: React.ReactNode;
};

export function AuthModalChrome({ children }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const route = useRoute();
  const params = (route.params ?? {}) as AuthScreenParams;

  const contextMessage = params.messageKey
    ? t(params.messageKey)
    : params.intent === "book"
      ? t("guest.signInToBook")
      : params.intent === "favorite"
        ? t("guest.signInToContinue")
        : params.intent === "chat"
          ? t("guest.chatsBody")
          : undefined;

  return (
    <SafeAreaView
      edges={["top", "bottom"]}
      style={[styles.root, { backgroundColor: c.background }]}
    >
      <AmbientGlow color={c.brandAccent} intensity={0.16} />
      {contextMessage ? (
        <View style={[styles.contextBanner, { backgroundColor: c.brandAccentSubtle }]}>
          <Text style={[styles.contextText, { color: c.brandNavy }]}>{contextMessage}</Text>
        </View>
      ) : null}
      <View style={styles.body}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { flex: 1 },
  contextBanner: {
    marginHorizontal: space.md,
    marginBottom: space.sm,
    padding: space.md,
    borderRadius: 12,
  },
  contextText: { ...typography.bodySm, lineHeight: 20 },
});
