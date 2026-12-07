import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { TourTarget } from "../../onboarding/tour";
import { useQuery } from "@tanstack/react-query";
import React from "react";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { RefreshControl, ScrollView, StyleSheet, Text } from "react-native";
import { Card, GroupedRows, ListRow, MorphRefreshHeader, StaggerIn } from "../../../components/ui";
import { useMorphRefreshBundle } from "../../../lib/refresh/useMorphRefreshBundle";
import { queryKeys } from "../../../lib/queryKeys";
import { useFloatingTabBarBottomInset } from "../../../navigation/useFloatingTabBarBottomInset";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { fetchPointsBalance } from "../../points/api/pointsApi";
import { usePointsFeatures } from "../../points/hooks/usePointsFeatures";
import { useWalletBalance } from "../hooks/useWalletBalance";
import type { WalletStackParamList } from "../navigation/WalletNavigator";
import { TrainerPaymentExplainer } from "./TrainerPaymentExplainer";
import { TrainerEarningsPanel } from "./TrainerEarningsPanel";

type Props = {
  navigation: NativeStackNavigationProp<WalletStackParamList, "WalletHome">;
};

export function TrainerWalletHome({ navigation }: Props) {
  const { t  } = useAppTranslation();
  const c = useThemeColors();
  const bottomPad = useFloatingTabBarBottomInset(space.md);
  const pointsFeatures = usePointsFeatures();
  const pointsQuery = useQuery({
    enabled: pointsFeatures.master && pointsFeatures.hub,
    queryKey: queryKeys.points.balance,
    queryFn: fetchPointsBalance,
  });
  const styles = useThemedStyles((colors) =>
    StyleSheet.create({
      scroll: { padding: space.md },
      sectionTitle: {
        ...typography.subtitle,
        color: colors.textHeading,
        marginTop: space.md,
        marginBottom: space.sm,
      },
      menuSection: {
        backgroundColor: colors.surfaceElevated,
        borderRadius: radii.xl,
        overflow: "hidden",
      },
    })
  );
  const { isRefetching, refetch } = useWalletBalance();
  const morph = useMorphRefreshBundle(refetch, isRefetching);

  return (
    <>
      <MorphRefreshHeader {...morph.headerProps} />
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: bottomPad }]}
        onScroll={morph.onMorphScroll}
        scrollEventThrottle={morph.scrollEventThrottle}
        refreshControl={
          <RefreshControl
            refreshing={morph.refreshing}
            onRefresh={morph.onRefreshControl}
            tintColor={c.iconPrimary}
          />
        }
      >
        <Text style={[styles.sectionTitle, { marginTop: 0 }]}>
          {t("wallet.earningsSection", { defaultValue: "Earnings" })}
        </Text>
        <TourTarget id="wallet.balance">
          <TrainerEarningsPanel />
        </TourTarget>

        <StaggerIn index={3}>
          <Text style={styles.sectionTitle}>
            {t("wallet.manageSection", { defaultValue: "Manage" })}
          </Text>
          <Card variant="outlined" padding={0} style={styles.menuSection}>
            <GroupedRows inset={space.md + 36 + space.md}>
              <ListRow
                icon="trending-up-outline"
                title={t("wallet.earningsTrends", { defaultValue: "Earnings & trends" })}
                subtitle={t("wallet.earningsTrendsSub", {
                  defaultValue: "Charts and available balance",
                })}
                onPress={() => navigation.navigate("TrainerEarnings")}
              />
              <ListRow
                icon="card-outline"
                title={t("wallet.payoutDestination", { defaultValue: "Payout destination" })}
                subtitle={t("wallet.payoutDestinationSub", {
                  defaultValue: "Connect bank or debit card for where earnings go",
                })}
                onPress={() => navigation.navigate("StripeConnect")}
              />
              <ListRow
                icon="receipt-outline"
                title={t("wallet.trainerPaymentHistory", { defaultValue: "Payment history" })}
                subtitle={t("wallet.trainerPaymentHistorySub", {
                  defaultValue: "Session charges, refunds, and withdrawals",
                })}
                onPress={() => navigation.navigate("WalletTransactions")}
              />
              <ListRow
                icon="time-outline"
                title={t("wallet.trainerWalletActivity", { defaultValue: "Wallet activity" })}
                subtitle={t("wallet.trainerWalletActivitySub", {
                  defaultValue: "Top-ups, payouts, and wallet credits",
                })}
                onPress={() => navigation.navigate("WalletActivity")}
              />
              {pointsFeatures.master && pointsFeatures.hub ? (
                <ListRow
                  icon="star"
                  title={t("points.walletTitle")}
                  subtitle={t("points.walletBalance", {
                    balance: pointsQuery.data?.balance ?? 0,
                    rate: pointsQuery.data?.pointsPerDollar ?? 20,
                  })}
                  onPress={() => navigation.navigate("PointsActivity")}
                />
              ) : null}
            </GroupedRows>
          </Card>
        </StaggerIn>

        <TrainerPaymentExplainer />
      </ScrollView>
    </>
  );
}
