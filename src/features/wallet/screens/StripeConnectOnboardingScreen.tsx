import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Button, Card, ScreenContainer } from "../../../components/ui";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import type { WalletStackParamList } from "../navigation/WalletNavigator";
import { useShellHeaderTitle } from "../../../navigation/useShellHeaderTitle";

type Props = NativeStackScreenProps<WalletStackParamList, "StripeConnect">;

/**
 * KYC / Stripe Identity process removed. Coaches earn into the NetQwix wallet.
 */
export function StripeConnectOnboardingScreen({ navigation }: Props) {
  const { t } = useAppTranslation();
  useShellHeaderTitle(t("wallet.stripeConnectTitle", { defaultValue: "Payout setup" }));
  const c = useThemeColors();
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      scroll: { padding: space.lg, gap: space.lg },
      title: { ...typography.titleMd, color: palette.text, fontWeight: "700" },
      body: { ...typography.body, color: palette.textSecondary, lineHeight: 22, marginTop: space.sm },
      ok: {
        ...typography.bodySm,
        color: palette.success,
        fontWeight: "600",
        marginTop: space.md,
      },
    })
  );

  return (
    <ScreenContainer scroll contentStyle={styles.scroll} background={c.background}>
      <FadeInView index={0}>
        <Card variant="outlined" padding="lg">
          <Text style={styles.title}>
            {t("wallet.kycRemovedTitle", { defaultValue: "No Stripe KYC required" })}
          </Text>
          <Text style={styles.body}>
            {t("wallet.kycRemovedBody", {
              defaultValue:
                "Session earnings stay in your NetQwix wallet. You can coach after profile confirmation without Stripe Identity verification. Withdraw from wallet under platform limits.",
            })}
          </Text>
          <Text style={styles.ok}>
            {t("wallet.kycRemovedReady", { defaultValue: "Ready without KYC." })}
          </Text>
          <View style={{ marginTop: space.lg }}>
            <Button
              label={t("common.done", { defaultValue: "Done" })}
              onPress={() => navigation.goBack()}
            />
          </View>
        </Card>
      </FadeInView>
    </ScreenContainer>
  );
}
