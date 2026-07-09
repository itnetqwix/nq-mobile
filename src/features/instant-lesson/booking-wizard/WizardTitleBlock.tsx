import React from "react";
import { StyleSheet, Text } from "react-native";
import { useAppTranslation } from "../../../i18n/useAppTranslation";
import { space, typography, useThemedStyles } from "../../../theme";

type Props = {
  trainerName: string;
};

export function WizardTitleBlock({ trainerName }: Props) {
  const { t } = useAppTranslation();
  const styles = useStyles();

  return (
    <>
      <Text style={styles.screenTitle}>{t("instantLesson.bookTitle")}</Text>
      <Text style={styles.trainerLine}>
        {t("instantLesson.bookWith")}{" "}
        <Text style={styles.trainerName}>{trainerName}</Text>
      </Text>
    </>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      screenTitle: {
        ...typography.titleLg,
        color: c.brandNavy,
        textAlign: "center",
      },
      trainerLine: {
        ...typography.subtitle,
        color: c.textMuted,
        textAlign: "center",
        marginBottom: space.md,
      },
      trainerName: { fontWeight: "700", color: c.text },
    })
  );
}
