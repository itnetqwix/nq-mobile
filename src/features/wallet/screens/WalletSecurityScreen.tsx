import React, { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useQueryClient } from "@tanstack/react-query";
import {
  Banner,
  Button,
  Card,
  GroupedRows,
  IconTile,
  ListRow,
  Skeleton,
  StaggerIn,
  UsageBar,
} from "../../../components/ui";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import { OtpCodeInput } from "../../settings/components/OtpCodeInput";
import { SettingsSwitchRow } from "../../settings/components/SettingsSwitchRow";
import { notify } from "../../../lib/ui/notify";
import { haptics } from "../../../lib/haptics";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import {
  biometricWalletLabel,
  isBiometricWalletEnabled,
  isDeviceBiometricAvailable,
  promptDeviceBiometric,
  requireBiometricForWallet,
  setBiometricWalletEnabled,
} from "../../../lib/security/biometricGate";
import { checkDeviceIntegrity } from "../../../lib/security/deviceIntegrity";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { setWalletPin, verifyWalletPin, requestPinReset, verifyPinResetOtp, confirmPinReset } from "../walletApi";
import { queryKeys } from "../../../lib/queryKeys";
import { useWalletBalance } from "../hooks/useWalletBalance";
import { PinPad } from "../security/PinPad";
import { savePinSession, getPinSessionToken } from "../security/pinSessionStore";
import { useShellHeaderTitle } from "../../../navigation/useShellHeaderTitle";
import { Icon } from "@/components/ui";
import { MoneyBlockedNotice } from "../../verification/components/MoneyBlockedNotice";
import { useTrainerSoftGate } from "../../verification/softGate/TrainerSoftGateContext";
import { KeyboardLiftView } from "../../../components/ui/KeyboardLiftView";

export function WalletSecurityScreen() {
  const { t } = useAppTranslation();
  const { moneyBlocked } = useTrainerSoftGate();
  useShellHeaderTitle(t("wallet.security"));
  if (moneyBlocked) {
    return (
      <View style={{ padding: space.lg }}>
        <MoneyBlockedNotice />
      </View>
    );
  }
  return <WalletPinSettings />;
}

function WalletPinSettings() {
  const { t  } = useAppTranslation();
  const c = useThemeColors();
  const reduceMotion = useReduceMotion();
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: palette.surface },
      content: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
      hero: {
        alignItems: "center",
        gap: space.sm,
        paddingVertical: space.sm,
      },
      heroTitle: { ...typography.titleMd, color: palette.textHeading, textAlign: "center" },
      sub: { ...typography.bodySm, color: palette.textMuted, lineHeight: 20, textAlign: "center" },
      stepWrap: { gap: space.sm },
      stepHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
      stepCount: { ...typography.captionStrong, color: palette.textMuted },
      stepName: { ...typography.subtitle, color: palette.textHeading },
      optionsCard: { borderRadius: radii.xl, overflow: "hidden" },
      card: { gap: space.md, borderRadius: radii.xl },
    })
  );

  const queryClient = useQueryClient();
  const { data: balance, isLoading: balanceLoading, isFetching: balanceFetching } =
    useWalletBalance();
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  /** The step the person moved to; null until then, so the balance decides the first one. */
  const [chosenMode, setMode] = useState<"set" | "confirm" | "verify" | "otp" | "change_verify" | null>(
    null
  );
  const [changeProof, setChangeProof] = useState<{
    currentPin?: string;
    pinSessionToken?: string;
  } | null>(null);
  const [biometricOn, setBiometricOn] = useState(false);
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioLabel, setBioLabel] = useState(() => t("wallet.biometricsDefault"));
  const [busy, setBusy] = useState(false);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [otpTarget, setOtpTarget] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [deviceWarning, setDeviceWarning] = useState<string | null>(null);
  const fail = (message: string) => {
    haptics.error();
    setPinError(message);
  };
  const typed = (setter: (v: string) => void) => (v: string) => {
    setPinError(null);
    setter(v);
  };

  const pinSet = balance?.pinSet === true;
  const balanceReady = !balanceLoading && balance != null;
  const mode = chosenMode ?? (pinSet ? "verify" : "set");
  const inPinCreation =
    !pinSet || mode === "set" || mode === "confirm" || Boolean(changeProof);
  const inOtpStep = mode === "otp";
  const inChangeVerify = mode === "change_verify";

  useEffect(() => {
    void isBiometricWalletEnabled().then(setBiometricOn);
    void biometricWalletLabel().then(setBioLabel);
    void isDeviceBiometricAvailable().then(setBioAvailable);
    void checkDeviceIntegrity().then((r) => {
      if (r.compromised) {
        setDeviceWarning(r.reason ?? t("wallet.deviceSecurityCompromised"));
      }
    });
  }, [t]);

  const handleSetFlow = async () => {
    if (mode === "set") {
      if (pin.length !== 6) {
        fail(t("wallet.pinEnter6"));
        return;
      }
      setMode("confirm");
      setConfirmPin("");
      return;
    }
    if (mode === "confirm") {
      if (confirmPin !== pin) {
        fail(t("wallet.pinMismatch"));
        setPin("");
        setConfirmPin("");
        setMode("set");
        return;
      }
      setBusy(true);
      try {
        const wasChange = Boolean(changeProof);
        if (resetToken) {
          await confirmPinReset(pin, resetToken);
          setResetToken(null);
          notify.success(t("wallet.pinResetSuccess", { defaultValue: "Your wallet PIN was reset." }));
        } else {
          await setWalletPin(pin, {
            currentPin: changeProof?.currentPin,
            pinSessionToken: changeProof?.pinSessionToken,
          });
          setChangeProof(null);
          notify.success(wasChange
              ? t("wallet.pinChangedSuccess", { defaultValue: "Your wallet PIN was updated." })
              : t("wallet.pinSetSuccess"));
        }
        await queryClient.invalidateQueries({ queryKey: queryKeys.wallet.all });
        try {
          const verified = await verifyWalletPin(pin);
          if (verified.pinSessionToken) await savePinSession(verified.pinSessionToken);
        } catch {
          /* PIN is set; session can start from the wallet home eye prompt */
        }
        setPin("");
        setConfirmPin("");
        setMode("verify");
      } catch (e: unknown) {
        fail(getApiErrorMessage(e, t("wallet.pinSetFailed", { defaultValue: "Could not set PIN." })));
      } finally {
        setBusy(false);
      }
    }
  };

  const handleForgot = async () => {
    setBusy(true);
    try {
      const res = await requestPinReset();
      setOtpTarget(res.target ?? t("wallet.registeredEmail", { defaultValue: "your registered email" }));
      setOtpCode("");
      setMode("otp");
      notify.info(res.target
          ? t("wallet.forgotPinOtpSent", {
              defaultValue: "We sent a verification code to {{target}}.",
              target: res.target,
            })
          : t("wallet.forgotPinOtpSentGeneric", {
              defaultValue: "We sent a verification code to your registered email.",
            }));
    } catch (e: unknown) {
      fail(getApiErrorMessage(e, t("wallet.forgotPinFailed", { defaultValue: "Could not start PIN reset." })));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (otpCode.trim().length !== 6) {
      fail(t("wallet.forgotPinEnterOtp", { defaultValue: "Enter the 6-digit code from your email." }));
      return;
    }
    setBusy(true);
    try {
      const res = await verifyPinResetOtp(otpCode);
      if (!res.resetToken) {
        throw new Error("Verification did not complete. Try again.");
      }
      setResetToken(res.resetToken);
      setMode("set");
      setPin("");
      setConfirmPin("");
      notify.info(t("wallet.forgotPinVerified", { defaultValue: "Verified. Choose a new 6-digit PIN." }));
    } catch (e: unknown) {
      fail(getApiErrorMessage(e, t("wallet.forgotPinOtpInvalid", { defaultValue: "Invalid verification code." })));
    } finally {
      setBusy(false);
    }
  };

  const handleChangeVerify = async () => {
    if (pin.length !== 6) {
      fail(t("wallet.pinEnterYour6"));
      return;
    }
    setBusy(true);
    try {
      const res = await verifyWalletPin(pin);
      if (res.pinSessionToken) await savePinSession(res.pinSessionToken);
      setChangeProof({ currentPin: pin, pinSessionToken: res.pinSessionToken });
      setMode("set");
      setPin("");
      setConfirmPin("");
      notify.success(t("wallet.changePinVerified", { defaultValue: "Verified. Choose your new PIN." }));
    } catch (e: unknown) {
      fail(getApiErrorMessage(
          e,
          t("wallet.pinVerifyFailed", { defaultValue: "Current PIN verification failed." })
        ));
    } finally {
      setBusy(false);
    }
  };

  const startChangePin = async () => {
    const token = await getPinSessionToken();
    if (token) {
      setChangeProof({ pinSessionToken: token });
      setMode("set");
      setResetToken(null);
      setPin("");
      setConfirmPin("");
      return;
    }
    setChangeProof(null);
    setMode("change_verify");
    setPin("");
    setConfirmPin("");
  };

  const handleVerify = async () => {
    if (pin.length !== 6) {
      fail(t("wallet.pinEnterYour6"));
      return;
    }
    const okBio = await requireBiometricForWallet(t("wallet.verifyWalletPinPrompt"), {
      failClosed: false,
    });
    if (!okBio) return;
    setBusy(true);
    try {
      const res = await verifyWalletPin(pin);
      if (!res.pinSessionToken) {
        throw new Error("No PIN session returned. Try again.");
      }
      await savePinSession(res.pinSessionToken);
      notify.success(t("wallet.verifiedBody"));
      setPin("");
    } catch (e: unknown) {
      fail(getApiErrorMessage(e, t("wallet.pinVerifyFailed", { defaultValue: "Could not verify PIN." })));
    } finally {
      setBusy(false);
    }
  };

  const activePin = mode === "confirm" ? confirmPin : pin;
  const onPinChange = mode === "confirm" ? setConfirmPin : setPin;

  if (!balanceReady) {
    return (
      <View style={[styles.root, styles.content]} accessibilityLabel={t("common.loading", { defaultValue: "Loading" })}>
        <View style={styles.hero}>
          <Skeleton width={56} height={56} radius={28} />
          <Skeleton width="60%" height={20} />
          <Skeleton width="80%" height={14} />
        </View>
        <Skeleton height={220} radius={radii.lg} />
        <Skeleton height={56} radius={radii.lg} />
      </View>
    );
  }

  return (
    <KeyboardLiftView style={styles.root}>
      <ScrollView style={styles.root} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {deviceWarning ? (
          <Banner
            tone="danger"
            title={t("wallet.deviceSecurity")}
            description={deviceWarning}
            onDismiss={() => setDeviceWarning(null)}
          />
        ) : null}
        <StaggerIn index={0} style={styles.hero}>
          <IconTile name="lock-closed" size="xl" tone="blue" />
          <Text style={styles.heroTitle}>
            {pinSet
              ? t("wallet.pinProtects", { defaultValue: "Your wallet PIN" })
              : t("wallet.createPin", { defaultValue: "Create your wallet PIN" })}
          </Text>
          <Text style={styles.sub}>
            {inOtpStep
              ? t("wallet.forgotPinOtpHint", {
                  defaultValue: "Enter the 6-digit code we sent to {{target}}.",
                  target: otpTarget ?? t("wallet.registeredEmail", { defaultValue: "your registered email" }),
                })
              : inChangeVerify
                ? t("wallet.changePinVerifyHint", {
                    defaultValue: "Enter your current 6-digit PIN to continue.",
                  })
                : inPinCreation && pinSet
                ? t("wallet.changePinHint", {
                    defaultValue: resetToken
                      ? "Forgot PIN: choose a new 6-digit PIN, then confirm it."
                      : "Choose a new 6-digit PIN, then confirm it.",
                  })
                : pinSet
                  ? t("wallet.pinProtectsBody", {
                      defaultValue:
                        "Use this PIN for larger wallet payments, top-ups, and card checkouts.",
                    })
                  : t("wallet.createPinBody", {
                      defaultValue:
                        "A 6-digit PIN protects NetQwix Wallet payments. You'll be asked before booking or paying with wallet balance.",
                    })}
          </Text>
        </StaggerIn>

        {inPinCreation ? (
          <View style={styles.stepWrap}>
            <View style={styles.stepHead}>
              <Text style={styles.stepCount}>
                {mode === "set" ? "Step 1 of 2" : "Step 2 of 2"}
              </Text>
              <Text style={styles.stepName}>{mode === "set" ? "Choose PIN" : "Confirm PIN"}</Text>
            </View>
            <UsageBar pct={mode === "set" ? 50 : 100} color={c.brandAccent} height={6} />
          </View>
        ) : null}

        <Card variant="outlined" padding="md" style={styles.card}>
        {inOtpStep ? (
          <>
            <OtpCodeInput
              value={otpCode}
              onChange={(value) => {
                setPinError(null);
                setOtpCode(value);
              }}
              autoFocus
              accessibilityLabel={t("wallet.verifyCode", { defaultValue: "Verify code" })}
            />
            <Button
              label={t("wallet.verifyCode", { defaultValue: "Verify code" })}
              onPress={() => void handleVerifyOtp()}
              loading={busy}
              fullWidth
            />
            <Button
              label={t("wallet.resendCode", { defaultValue: "Resend code" })}
              variant="secondary"
              onPress={() => void handleForgot()}
              disabled={busy}
              fullWidth
            />
            <Button
              label={t("wallet.cancel", { defaultValue: "Cancel" })}
              variant="secondary"
              onPress={() => {
                setMode("verify");
                setResetToken(null);
                setOtpCode("");
                setOtpTarget(null);
              }}
              disabled={busy}
              fullWidth
            />
          </>
        ) : inChangeVerify ? (
          <>
            <PinPad value={pin} onChange={typed(setPin)} disabled={busy || balanceFetching} />
            <Button
              label={t("wallet.verifyCurrentPin", { defaultValue: "Verify current PIN" })}
              onPress={() => void handleChangeVerify()}
              loading={busy}
              fullWidth
            />
            <Button
              label={t("wallet.cancel", { defaultValue: "Cancel" })}
              variant="secondary"
              onPress={() => {
                setMode("verify");
                setChangeProof(null);
                setPin("");
              }}
              disabled={busy}
              fullWidth
            />
          </>
        ) : inPinCreation ? (
          <>
            <PinPad value={activePin} onChange={typed(onPinChange)} disabled={busy || balanceFetching} />
            <Button
              label={mode === "set" ? t("wallet.continue") : t("wallet.setPin")}
              onPress={handleSetFlow}
              loading={busy}
              fullWidth
            />
            {pinSet ? (
              <Button
                label={t("wallet.cancel", { defaultValue: "Cancel" })}
                variant="secondary"
                onPress={() => {
                  setMode("verify");
                  setResetToken(null);
                  setChangeProof(null);
                  setPin("");
                  setConfirmPin("");
                }}
                disabled={busy}
                fullWidth
              />
            ) : null}
          </>
        ) : (
          <>
            <PinPad value={pin} onChange={typed(setPin)} disabled={busy || balanceFetching} />
            <Button
              label={t("wallet.verifyPinSession")}
              onPress={handleVerify}
              loading={busy}
              fullWidth
            />
          </>
        )}
        {pinError ? (
          <Animated.View
            entering={reduceMotion ? undefined : FadeInDown.duration(160)}
            accessibilityLiveRegion="polite"
          >
            <Banner tone="danger" title={pinError} />
          </Animated.View>
        ) : null}
        </Card>

        <StaggerIn index={2}>
          <Card variant="outlined" padding={0} style={styles.optionsCard}>
            <GroupedRows inset={space.md + 30 + space.sm}>
              {bioAvailable ? (
                <SettingsSwitchRow
                  icon="finger-print-outline"
                  title={
                    biometricOn
                      ? t("wallet.biometricProtectionOn", { label: bioLabel })
                      : t("wallet.enableBiometricForWallet", { label: bioLabel })
                  }
                  value={biometricOn}
                  onValueChange={async (next) => {
                    if (next) {
                      const ok = await promptDeviceBiometric(
                        t("wallet.enableBiometricPrompt", { label: bioLabel }),
                        { failClosed: true }
                      );
                      if (!ok) return;
                    }
                    await setBiometricWalletEnabled(next);
                    setBiometricOn(next);
                  }}
                />
              ) : (
                <ListRow
                  density="compact"
                  icon="finger-print-outline"
                  title={t("wallet.biometricsUnavailable", {
                    defaultValue: "Biometric unlock is not available on this device.",
                  })}
                />
              )}
              {pinSet && !inPinCreation && !inOtpStep && !inChangeVerify ? (
                <ListRow
                  density="compact"
                  icon="lock-closed-outline"
                  title={t("wallet.changePin")}
                  onPress={() => void startChangePin()}
                />
              ) : null}
              {pinSet && !inPinCreation && !inOtpStep && !inChangeVerify ? (
                <ListRow
                  density="compact"
                  icon="help-circle-outline"
                  title={t("wallet.forgotPin", { defaultValue: "Forgot PIN?" })}
                  onPress={() => void handleForgot()}
                />
              ) : null}
            </GroupedRows>
          </Card>
        </StaggerIn>
      </ScrollView>
    </KeyboardLiftView>
  );
}
