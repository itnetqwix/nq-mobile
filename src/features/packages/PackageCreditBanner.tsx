import React from "react";
import { StyleSheet, Text } from "react-native";
import { Button, Card } from "@/components/ui";
import { space, typography, useThemeColors } from "../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import type { PackageCredit } from "./packagesApi";

type Props = {
  credit: PackageCredit;
  loading?: boolean;
  onUse: () => void;
};

/** Booking wizard shortcut: pay with a prepaid lesson instead of wallet/card. */
export function PackageCreditBanner({ credit, loading, onUse }: Props) {
  const c = useThemeColors();
  const { t } = useAppTranslation();
  return (
    <Card variant="outlined" style={styles.card}>
      <Text style={[styles.title, { color: c.text }]}>
        {t("packages.bannerTitle", {
          remaining: credit.lessons_remaining,
          total: credit.lessons_total,
        })}
      </Text>
      <Text style={[styles.body, { color: c.textMuted }]}>{t("packages.bannerBody")}</Text>
      <Button label={t("packages.bookWithPackage")} loading={loading} onPress={onUse} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: space.md, gap: space.sm },
  title: { ...typography.subtitle },
  body: { ...typography.caption },
});
