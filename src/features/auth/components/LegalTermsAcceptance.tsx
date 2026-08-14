import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { space, useThemedStyles } from "../../../theme";

type Props = {
  /** Kept so existing call sites compile; signup always accepts terms by continuing. */
  value?: boolean;
  onValueChange?: (next: boolean) => void;
  onOpenLegal?: (slug: "terms" | "privacy") => void;
};

export function LegalTermsAcceptance({ onOpenLegal }: Props) {
  const { t } = useAppTranslation();
  const styles = useStyles();

  return (
    <View style={styles.row}>
      <Text style={styles.text}>
        {t("auth.legalTermsNotice", {
          defaultValue: "By creating an account, you agree to our",
        })}{" "}
        <Text style={styles.link} onPress={() => onOpenLegal?.("terms")}>
          {t("auth.termsConditions")}
        </Text>{" "}
        {t("auth.legalTermsAnd")}{" "}
        <Text style={styles.link} onPress={() => onOpenLegal?.("privacy")}>
          {t("auth.privacyPolicy")}
        </Text>
        .
      </Text>
    </View>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      row: {
        marginVertical: space.sm,
      },
      text: {
        fontSize: 13,
        color: c.textMuted,
        lineHeight: 18,
      },
      link: {
        color: c.brandAccent,
        fontWeight: "600",
        textDecorationLine: "underline",
      },
    })
  );
}
