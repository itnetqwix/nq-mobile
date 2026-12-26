import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useCallback, useMemo, useState } from "react";
import { PlatformPayButton, PlatformPay } from "@stripe/stripe-react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useZizzyStore } from "../../ai/zizzyStore";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NetQwixLoader } from "../../../components/brand/NetQwixLoader";
import {
  Banner,
  Button,
  Card,
  ConfirmSheet,
  IconTile,
  KeyboardAwareScrollScreen,
  StaggerIn,
} from "../../../components/ui";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import { WalletAmountField } from "../components/WalletAmountField";
import { WalletPresetChips } from "../components/WalletPresetChips";
import { haptics } from "../../../lib/haptics";
import { notify } from "../../../lib/ui/notify";
import { AccountType } from "../../../constants/accountType";
import { useAuth } from "../../auth/context/AuthContext";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { useWalletTopUpFlow } from "../hooks/useWalletTopUpFlow";
import { WalletPinSetupBanner } from "../components/WalletPinSetupBanner";
import { useWalletBalance } from "../hooks/useWalletBalance";
import type { WalletStackParamList } from "../navigation/WalletNavigator";
import { useShellHeaderTitle } from "../../../navigation/useShellHeaderTitle";
import { queryKeys } from "../../../lib/queryKeys";
import { requireOnlineForMoney } from "../../../lib/network/requireOnlineForMoney";
import { useSubmitGuard } from "../../../lib/timing";
import { fetchWalletConfig } from "../walletApi";
import { STRIPE_APPLE_MERCHANT_IDENTIFIER } from "../../../config/env";
import { Icon } from "@/components/ui";

const PRESETS = [25, 50, 100, 200];

type Props = NativeStackScreenProps<WalletStackParamList, "WalletTopUp">;

export function WalletTopUpScreen({ navigation, route }: Props) {
  const reduceMotion = useReduceMotion();
  const { t  } = useAppTranslation();
  useShellHeaderTitle(t("wallet.addFunds"));
  // The floating assistant would sit on top of the pay buttons.
  useFocusEffect(
    useCallback(() => {
      useZizzyStore.getState().setCovered("topup", true);
      return () => useZizzyStore.getState().setCovered("topup", false);
    }, [])
  );
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { accountType } = useAuth();
  const isTrainee = accountType === AccountType.TRAINEE;

  const suggested = route.params?.suggestedAmount;
  const [amount, setAmount] = useState(
    suggested != null && suggested > 0 ? String(Math.ceil(suggested)) : "25"
  );
  const [amountError, setAmountError] = useState<string | undefined>();
  const [paySuccess, setPaySuccess] = useState(false);
  const [pinPromptVisible, setPinPromptVisible] = useState(false);

  const { data: balance, refetch: refetchBalance } = useWalletBalance(isTrainee);
  const { data: config, isLoading: configLoading } = useQuery({
    queryKey: queryKeys.wallet.config,
    queryFn: () => fetchWalletConfig(),
    staleTime: 300_000,
  });

  const { phase, runTopUp, runNativePayTopUp, nativePaySupported, bonusPreview } = useWalletTopUpFlow();
  const { submitting: submitGuardBusy, guard: guardSubmit } = useSubmitGuard();
  const busy = phase === "presenting" || phase === "confirming" || submitGuardBusy;

  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: palette.surface },
      scroll: { padding: space.lg, paddingBottom: space.xl * 2 },
      heroTitle: { ...typography.titleSm, color: palette.textHeading },
      heroSub: { ...typography.bodySm, color: palette.textMuted, marginTop: 4, lineHeight: 18 },
      label: { ...typography.subtitle, color: palette.textHeading, marginBottom: space.sm },
      fieldGap: { marginTop: space.md },
      hint: { ...typography.caption, color: palette.textMuted, marginTop: space.sm },
      error: { ...typography.caption, color: palette.danger, marginTop: space.xs },
      bonusBadge: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: space.xs,
        marginTop: space.sm,
        paddingVertical: space.xs,
        paddingHorizontal: space.sm,
        backgroundColor: palette.brandSubtle,
        borderRadius: radii.sm,
        alignSelf: "flex-start" as const,
      },
      bonusBadgeText: { ...typography.captionStrong, color: palette.brandNavy },
      methods: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginTop: space.lg,
        padding: space.md,
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.xl,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
      },
      methodsText: { ...typography.caption, color: palette.textMuted, flex: 1 },
      overlay: {
        ...StyleSheet.absoluteFill,
        backgroundColor: `${palette.background}E8`,
        alignItems: "center",
        justifyContent: "center",
        zIndex: 10,
      },
    })
  );

  const minDollars = (config?.minTopUpMinor ?? 100) / 100;
  const maxDollars = (config?.maxTopUpMinor ?? 50000) / 100;
  const topUpEnabled = config?.enabled !== false;
  const pinSet = balance?.pinSet === true;

  const validateAmount = useCallback(
    (dollars: number): string | undefined => {
      if (!Number.isFinite(dollars)) return t("wallet.validAmount");
      if (dollars < minDollars) {
        return t("wallet.minAmount", { amount: minDollars.toFixed(2) });
      }
      if (dollars > maxDollars) {
        return t("wallet.maxAmount", { amount: maxDollars.toFixed(2) });
      }
      return undefined;
    },
    [t, minDollars, maxDollars]
  );

  const handleNativePay = async () => {
    if (!pinSet) {
      setPinPromptVisible(true);
      return;
    }
    if (!requireOnlineForMoney({
      title: t("errors.moneyOfflineTitle"),
      body: t("errors.moneyOfflineBody"),
    })) {
      return;
    }
    const dollars = parseFloat(amount);
    const err = validateAmount(dollars);
    if (err) {
      setAmountError(err);
      return;
    }
    setAmountError(undefined);

    const result = await runNativePayTopUp(dollars);
    if (result.ok) {
      setPaySuccess(true);
      haptics.success();
      await new Promise((resolve) => setTimeout(resolve, 450));
      await queryClient.invalidateQueries({ queryKey: queryKeys.wallet.all });
      await refetchBalance();
      notify.success(t("wallet.fundsAddedBody", { amount: result.amountDollars.toFixed(2) }));
      navigation.goBack();
      return;
    }
    if (result.code === "canceled") return;
    if (result.code === "timeout") {
      await queryClient.invalidateQueries({ queryKey: queryKeys.wallet.all });
      notify.info(result.message);
      navigation.goBack();
      return;
    }
    notify.error(result.message);
  };

  const handleSubmit = async () => {
    if (!pinSet) {
      setPinPromptVisible(true);
      return;
    }
    if (
      !requireOnlineForMoney({
        title: t("errors.moneyOfflineTitle"),
        body: t("errors.moneyOfflineBody"),
      })
    ) {
      return;
    }
    await guardSubmit(async () => {
      const dollars = parseFloat(amount);
      const err = validateAmount(dollars);
      if (err) {
        setAmountError(err);
        return;
      }
      setAmountError(undefined);

      const result = await runTopUp(dollars);
      if (result.ok) {
        setPaySuccess(true);
        haptics.success();
        await new Promise((resolve) => setTimeout(resolve, 450));
        await queryClient.invalidateQueries({ queryKey: queryKeys.wallet.all });
        await refetchBalance();
        notify.success(t("wallet.fundsAddedBody", { amount: result.amountDollars.toFixed(2) }));
        navigation.goBack();
        return;
      }

      if (result.code === "canceled") return;

      if (result.code === "timeout") {
        await queryClient.invalidateQueries({ queryKey: queryKeys.wallet.all });
        notify.info(result.message);
        navigation.goBack();
        return;
      }

      notify.error(result.message);
    });
  };

  const shortfallHint = useMemo(() => {
    if (suggested == null || suggested <= 0) return null;
    return t("wallet.shortfallHint", { amount: Math.ceil(suggested) });
  }, [suggested, t]);

  if (!isTrainee) {
    return (
      <View style={[styles.root, { padding: space.lg, justifyContent: "center" }]}>
        <Card variant="outlined" padding="lg">
          <Text style={styles.heroTitle}>{t("wallet.trainerWallet")}</Text>
          <Text style={styles.heroSub}>{t("wallet.trainerWalletSub")}</Text>
          <Button label={t("wallet.goBack")} onPress={() => navigation.goBack()} fullWidth style={{ marginTop: space.lg }} />
        </Card>
      </View>
    );
  }

  if (!topUpEnabled && !configLoading) {
    return (
      <View style={[styles.root, { padding: space.lg, justifyContent: "center" }]}>
        <Card variant="outlined" padding="lg">
          <Text style={styles.heroTitle}>{t("wallet.topUpUnavailable")}</Text>
          <Text style={styles.heroSub}>{t("wallet.topUpUnavailableSub")}</Text>
          <Button label={t("wallet.goBack")} onPress={() => navigation.goBack()} fullWidth style={{ marginTop: space.lg }} />
        </Card>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <KeyboardAwareScrollScreen
        style={styles.root}
        contentContainerStyle={styles.scroll}
        keyboardVerticalOffset={insets.top + 56}
        closedBottomInset={space.xl}
        footer={
          <>
            <Button
              label={
                paySuccess
                  ? t("wallet.fundsAdded")
                  : phase === "presenting"
                    ? t("wallet.openingPayment")
                    : phase === "confirming"
                      ? t("wallet.confirming")
                      : t("wallet.continueToPayment")
              }
              onPress={handleSubmit}
              fullWidth
              disabled={busy || paySuccess || !pinSet}
              loading={busy && !paySuccess}
              success={paySuccess}
              size="lg"
              testID="wallet-topup-submit"
            />
            {nativePaySupported && !busy && pinSet ? (
              <PlatformPayButton
                type={PlatformPay.ButtonType.TopUp}
                onPress={handleNativePay}
                appearance={PlatformPay.ButtonStyle.Black}
                style={{
                  width: "100%",
                  height: Platform.OS === "ios" ? 44 : 48,
                  borderRadius: 12,
                  marginTop: space.sm,
                }}
              />
            ) : null}
          </>
        }
      >
        {!pinSet ? (
          <WalletPinSetupBanner
            onSetupPin={() => navigation.navigate("WalletSecurity")}
          />
        ) : (
          <>
        {!!shortfallHint && (
          <StaggerIn index={0} style={{ marginBottom: space.md }}>
            <Banner tone="info" title={shortfallHint} />
          </StaggerIn>
        )}

        <StaggerIn index={1}>
          <Text style={styles.label}>{t("wallet.amountUsd")}</Text>
          <WalletPresetChips
            presets={PRESETS.filter((p) => p >= minDollars && p <= maxDollars)}
            value={amount}
            onChange={(v) => {
              setAmount(v);
              setAmountError(undefined);
            }}
            currency="USD"
          />
          <View style={styles.fieldGap}>
            <WalletAmountField
              currencySymbol="$"
              value={amount}
              onChangeText={(v) => {
                setAmount(v.replace(/[^0-9.]/g, ""));
                setAmountError(undefined);
              }}
              placeholder={`${minDollars.toFixed(0)} – ${maxDollars.toFixed(0)}`}
              error={amountError}
            />
          </View>
          {!amountError ? (
            <Text style={styles.hint}>
              {t("wallet.minMaxHint", {
                min: minDollars.toFixed(2),
                max: maxDollars.toFixed(2),
              })}
              {balance != null
                ? t("wallet.currentBalanceHint", {
                    balance: (balance.balances?.available ?? 0).toFixed(2),
                  })
                : ""}
            </Text>
          ) : null}
        </StaggerIn>

        {bonusPreview ? (
          <Animated.View
            entering={reduceMotion ? undefined : FadeInDown.springify().damping(14)}
            style={styles.bonusBadge}
          >
            <Icon name="gift-outline" size={14} color={c.brandNavy} />
            <Text style={styles.bonusBadgeText}>{bonusPreview.label}</Text>
          </Animated.View>
        ) : null}

        <StaggerIn index={2} style={styles.methods}>
          <IconTile name="lock-closed-outline" size="sm" tone="neutral" />
          <Text style={styles.methodsText}>
            {t("wallet.securedByStripe", {
              applePay:
                Platform.OS === "ios" && STRIPE_APPLE_MERCHANT_IDENTIFIER
                  ? t("wallet.applePaySuffix")
                  : "",
              googlePay: Platform.OS === "android" ? t("wallet.googlePaySuffix") : "",
            })}
          </Text>
        </StaggerIn>
          </>
        )}
      </KeyboardAwareScrollScreen>

      {busy && (
        <View style={styles.overlay} pointerEvents="auto">
          <NetQwixLoader
            message={
              phase === "confirming" ? t("wallet.updatingBalance") : t("wallet.openingCheckout")
            }
            variant="inline"
            size="lg"
          />
        </View>
      )}

      <ConfirmSheet
        visible={pinPromptVisible}
        title={t("wallet.pinAlertTitle")}
        description={t("wallet.topUpPinSetupBody", {
          defaultValue: "Set your wallet PIN in Wallet security before adding funds.",
        })}
        confirmLabel={t("wallet.security", { defaultValue: "Wallet security" })}
        cancelLabel={t("common.cancel", { defaultValue: "Cancel" })}
        onConfirm={() => {
          setPinPromptVisible(false);
          navigation.navigate("WalletSecurity");
        }}
        onCancel={() => setPinPromptVisible(false)}
      />
    </View>
  );
}
