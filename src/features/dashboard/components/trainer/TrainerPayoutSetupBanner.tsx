import React, { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { queryKeys } from "../../../../lib/queryKeys";
import { getApiErrorMessage } from "../../../../lib/http/getApiErrorMessage";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../../theme";
import {
  dismissPayoutSetupBanner,
  fetchWalletBalance,
} from "../../../wallet/walletApi";

type Props = {
  onSetup: () => void;
  onOpenWallet?: () => void;
};

export function TrainerPayoutSetupBanner({ onSetup, onOpenWallet }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const queryClient = useQueryClient();
  const [hiding, setHiding] = useState(false);

  const q = useQuery({
    queryKey: [...queryKeys.wallet.all, "payout-setup-banner"],
    queryFn: fetchWalletBalance,
    staleTime: 60_000,
  });

  const visible = Boolean(q.data?.payoutSetupBannerVisible) && !hiding;

  const onDismiss = useCallback(async () => {
    setHiding(true);
    try {
      await dismissPayoutSetupBanner();
      await queryClient.invalidateQueries({ queryKey: queryKeys.wallet.all });
    } catch (e) {
      setHiding(false);
      console.warn(
        "[TrainerPayoutSetupBanner]",
        getApiErrorMessage(e, "Could not dismiss banner.")
      );
    }
  }, [queryClient]);

  if (!visible) return null;

  return (
    <View style={styles.banner}>
      <Ionicons name="card-outline" size={22} color={c.brandNavy} />
      <View style={styles.textCol}>
        <Text style={styles.title}>
          {t("trainerDashboard.payoutSetupTitle", {
            defaultValue: "Set up your settlement account",
          })}
        </Text>
        <Text style={styles.sub}>
          {t("trainerDashboard.payoutSetupBody", {
            defaultValue:
              "Connect a bank or debit card via Stripe so lesson earnings can settle there. Teaching does not require this — wallet works. Apple Pay / PayPal / Amazon Pay are for enthusiasts paying in, not expert settlement.",
          })}
        </Text>
        <View style={styles.actions}>
          <Pressable
            onPress={onSetup}
            accessibilityRole="button"
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryLabel}>
              {t("trainerDashboard.payoutSetupCta", {
                defaultValue: "Set up bank or debit",
              })}
            </Text>
          </Pressable>
          {onOpenWallet ? (
            <Pressable onPress={onOpenWallet} accessibilityRole="button">
              <Text style={styles.link}>
                {t("trainerDashboard.payoutSetupWallet", {
                  defaultValue: "Wallet & timing",
                })}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      <Pressable
        onPress={() => void onDismiss()}
        accessibilityRole="button"
        accessibilityLabel={t("common.dismiss", { defaultValue: "Dismiss" })}
        hitSlop={8}
      >
        <Ionicons name="close" size={18} color={c.textMuted} />
      </Pressable>
    </View>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      banner: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space.md,
        padding: space.md,
        borderRadius: radii.lg,
        backgroundColor: `${palette.brandNavy}12`,
        borderWidth: 1,
        borderColor: `${palette.brandNavy}40`,
      },
      textCol: { flex: 1, minWidth: 0, gap: 4 },
      title: { ...typography.bodySm, fontWeight: "700", color: palette.text },
      sub: { ...typography.caption, color: palette.textSecondary, lineHeight: 18 },
      actions: {
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: space.sm,
        marginTop: 6,
      },
      primaryBtn: {
        backgroundColor: palette.brandNavy,
        borderRadius: radii.md,
        paddingHorizontal: 12,
        paddingVertical: 8,
      },
      primaryLabel: {
        ...typography.caption,
        fontWeight: "700",
        color: "#fff",
      },
      link: {
        ...typography.caption,
        fontWeight: "700",
        color: palette.brandNavy,
      },
    })
  );
}
