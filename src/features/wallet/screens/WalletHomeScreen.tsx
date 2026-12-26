import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { TourTarget } from "../../onboarding/tour";
import React from "react";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  Card,
  GroupedRows,
  ListRow,
  MorphRefreshHeader,
  PressableScale,
  StaggerIn,
} from "../../../components/ui";
import { useMorphRefreshBundle } from "../../../lib/refresh/useMorphRefreshBundle";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AccountType } from "../../../constants/accountType";
import { useAuth } from "../../auth/context/AuthContext";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { useWalletBalance } from "../hooks/useWalletBalance";
import { walletBalanceDisplayParts } from "../walletBalanceDisplayLogic";
import { useQuery } from "@tanstack/react-query";
import { fetchPointsBalance } from "../../points/api/pointsApi";
import { usePointsFeatures } from "../../points/hooks/usePointsFeatures";
import { queryKeys } from "../../../lib/queryKeys";
import { useFloatingTabBarBottomInset } from "../../../navigation/useFloatingTabBarBottomInset";
import type { WalletStackParamList } from "../navigation/WalletNavigator";
import { TrainerWalletHome } from "../components/TrainerWalletHome";
import { WalletPaymentExplainer } from "../components/WalletPaymentExplainer";
import { WalletRecentActivity } from "../components/WalletRecentActivity";
import { WalletPinSetupBanner } from "../components/WalletPinSetupBanner";
import { WalletBalanceCard } from "../components/WalletBalanceCard";
import { useShellHeaderTitle } from "../../../navigation/useShellHeaderTitle";
import { useCurrencyFormatter } from "../../../lib/intl";
import { Icon } from "@/components/ui";
import { PlanSummaryCard } from "../../plans/components/PlanSummaryCard";

type Props = NativeStackScreenProps<WalletStackParamList, "WalletHome">;

function useWalletHomeStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: c.surface },
      scroll: { padding: space.md, paddingBottom: space.xl },
      stack: { gap: space.lg },
      sectionTitle: { ...typography.titleSm, color: c.textHeading, marginBottom: space.sm },
      pointsCard: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        padding: space.md,
        backgroundColor: c.surfaceElevated,
        borderRadius: radii.md,
        borderWidth: 1,
        borderColor: c.border,
      },
      groupCard: { overflow: "hidden" },
      benefitIcon: {
        width: 40,
        height: 40,
        borderRadius: radii.md,
        backgroundColor: c.brandSubtle,
        alignItems: "center",
        justifyContent: "center",
      },
      benefitTitle: { ...typography.bodyMdStrong, color: c.text },
      benefitText: { ...typography.bodySm, color: c.textMuted, marginTop: space.xxs },
    })
  );
}

function TraineeWalletHome({ navigation }: Props) {
  const { t  } = useAppTranslation();
  const c = useThemeColors();
  const styles = useWalletHomeStyles();
  const bottomPad = useFloatingTabBarBottomInset(space.md);
  const { data: balance, isLoading, isError, isRefetching, refetch } = useWalletBalance();
  const pointsFeatures = usePointsFeatures();
  const pointsQuery = useQuery({
    enabled: pointsFeatures.master && pointsFeatures.hub,
    queryKey: queryKeys.points.balance,
    queryFn: fetchPointsBalance,
  });
  const available = balance?.balances?.available ?? 0;
  const balanceParts = walletBalanceDisplayParts(balance?.balances);
  const fmt = useCurrencyFormatter();

  const morph = useMorphRefreshBundle(refetch, isRefetching);

  return (
    <>
      <MorphRefreshHeader {...morph.headerProps} />
      <ScrollView
        contentContainerStyle={[styles.scroll, styles.stack, { paddingBottom: bottomPad }]}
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
      <TourTarget id="wallet.balance">
        <WalletBalanceCard
          label={t("wallet.availableBalance")}
          amount={available}
          formatAmount={(value) => fmt(value, { currency: balance?.currency })}
          pinSet={Boolean(balance?.pinSet)}
          loading={isLoading && !balance}
          error={isError && !balance}
          onRetry={() => void refetch()}
          footnote={
            balanceParts.showPendingTopUp
              ? t("wallet.pendingTopUp", {
                  amount: fmt(balanceParts.pendingTopUp, { currency: balance?.currency }),
                })
              : undefined
          }
          actions={[
            {
              key: "add",
              label: t("wallet.addFunds"),
              icon: "add-circle",
              primary: true,
              testID: "wallet-add-funds",
              onPress: () => navigation.navigate("WalletTopUp", undefined),
            },
            {
              key: "activity",
              label: t("wallet.activity"),
              icon: "time-outline",
              onPress: () => navigation.navigate("WalletActivity"),
            },
            {
              key: "cards",
              label: t("wallet.cards.title"),
              icon: "card-outline",
              onPress: () => navigation.navigate("WalletPaymentMethods"),
            },
          ]}
        />
      </TourTarget>

      {!balance?.pinSet ? (
        <WalletPinSetupBanner
          inCheckout={false}
          onSetupPin={() => navigation.navigate("WalletSecurity")}
        />
      ) : null}

      <StaggerIn index={1}>
        <WalletRecentActivity />
      </StaggerIn>

      {pointsFeatures.master && pointsFeatures.hub ? (
        <StaggerIn index={2}>
          <PressableScale
            style={styles.pointsCard}
            pressedScale={0.985}
            onPress={() => navigation.navigate("PointsActivity")}
            accessibilityRole="button"
            accessibilityLabel={t("points.walletTitle")}
          >
            <View style={styles.benefitIcon}>
              <Icon name="star" size={22} color={c.iconPrimary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.benefitTitle}>{t("points.walletTitle")}</Text>
              <Text style={styles.benefitText}>
                {t("points.walletBalance", {
                  balance: pointsQuery.data?.balance ?? 0,
                  rate: pointsQuery.data?.pointsPerDollar ?? 20,
                })}
              </Text>
            </View>
            <Icon name="chevron-forward" size={18} color={c.textMuted} />
          </PressableScale>
        </StaggerIn>
      ) : null}

      <PlanSummaryCard index={3} />

      <StaggerIn index={3}>
        <Text style={styles.sectionTitle}>{t("wallet.manage", { defaultValue: "Manage" })}</Text>
        <Card variant="outlined" padding={0} style={styles.groupCard}>
          <GroupedRows inset={space.md + 36 + space.md}>
            <ListRow
              icon="card-outline"
              title={t("wallet.cards.title")}
              subtitle={t("wallet.cards.menuSub", { defaultValue: "Saved cards for top-ups and checkout" })}
              onPress={() => navigation.navigate("WalletPaymentMethods")}
            />
            <ListRow
              icon="refresh-outline"
              title={t("wallet.autoTopUp.menuLabel")}
              subtitle={t("wallet.autoTopUp.menuSub")}
              onPress={() => navigation.navigate("WalletAutoTopUp")}
            />
            <ListRow
              icon="lock-closed-outline"
              title={t("wallet.security")}
              subtitle={balance?.pinSet ? t("wallet.pinSet") : t("wallet.pinSetupRequired")}
              onPress={() => navigation.navigate("WalletSecurity")}
            />
          </GroupedRows>
        </Card>
      </StaggerIn>

      <StaggerIn index={4}>
        <Text style={styles.sectionTitle}>{t("wallet.help", { defaultValue: "How it works" })}</Text>
        <WalletPaymentExplainer />
      </StaggerIn>
    </ScrollView>
    </>
  );
}

export function WalletHomeScreen(props: Props) {
  const { t  } = useAppTranslation();
  useShellHeaderTitle(t("wallet.title"));
  const { accountType } = useAuth();
  const insets = useSafeAreaInsets();
  const isTrainer = accountType === AccountType.TRAINER;
  const styles = useWalletHomeStyles();

  return (
    <View style={[styles.root, { paddingBottom: insets.bottom }]}>
      {isTrainer ? <TrainerWalletHome navigation={props.navigation} /> : <TraineeWalletHome {...props} />}
    </View>
  );
}
