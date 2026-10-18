import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useQueryClient } from "@tanstack/react-query";
import { Button, Card, Skeleton } from "../../../components/ui";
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

export function WalletSecurityScreen() {
  const { t  } = useAppTranslation();
  const c = useThemeColors();
  useShellHeaderTitle(t("wallet.security"));
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: palette.surface },
      content: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
      hero: {
        alignItems: "center",
        gap: space.sm,
        paddingVertical: space.sm,
      },
      heroIcon: {
        width: 56,
        height: 56,
        borderRadius: 28,
        backgroundColor: palette.brandAccentSubtle,
        alignItems: "center",
        justifyContent: "center",
      },
      heroTitle: { ...typography.titleMd, color: palette.text, textAlign: "center" },
      sub: { ...typography.bodySm, color: palette.textMuted, lineHeight: 20, textAlign: "center" },
      stepRow: {
        flexDirection: "row",
        justifyContent: "center",
        gap: space.sm,
        marginBottom: space.xs,
      },
      stepPill: {
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: radii.pill,
        borderWidth: 1,
      },
      stepPillActive: {
        backgroundColor: palette.brandAccentSubtle,
        borderColor: palette.brandNavy,
      },
      stepPillIdle: {
        backgroundColor: palette.surfaceMuted,
        borderColor: palette.border,
      },
      stepText: { ...typography.caption, fontWeight: "700" },
      card: { gap: space.md },
      errorRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.xs,
        padding: space.sm,
        borderRadius: radii.md,
        backgroundColor: palette.dangerSubtle,
      },
      errorText: { ...typography.bodySm, color: palette.danger, flex: 1 },
      deviceWarning: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space.sm,
        padding: space.md,
        borderRadius: radii.md,
        backgroundColor: palette.dangerSubtle,
        borderWidth: 1,
        borderColor: palette.danger,
      },
      deviceWarningText: { ...typography.bodySm, color: palette.dangerText, flex: 1 },
      deviceWarningTitle: { ...typography.bodyMd, color: palette.dangerText, fontWeight: "700" },
    })
  );

  const queryClient = useQueryClient();
  const { data: balance, isLoading: balanceLoading, isFetching: balanceFetching } =
    useWalletBalance();
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [mode, setMode] = useState<"set" | "confirm" | "verify" | "otp" | "change_verify">("set");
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

  useEffect(() => {
    if (!balanceReady) return;
    setMode((current) => {
      if (
        current === "set" ||
        current === "confirm" ||
        current === "change_verify" ||
        current === "otp"
      ) {
        return current;
      }
      return pinSet ? "verify" : "set";
    });
  }, [pinSet, balanceReady]);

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
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      {deviceWarning ? (
        <View style={styles.deviceWarning}>
          <Icon name="warning" size={20} color={c.dangerText} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.deviceWarningTitle}>{t("wallet.deviceSecurity")}</Text>
            <Text style={styles.deviceWarningText}>{deviceWarning}</Text>
          </View>
          <Pressable
            onPress={() => setDeviceWarning(null)}
            accessibilityRole="button"
            accessibilityLabel={t("common.dismiss", { defaultValue: "Dismiss" })}
          >
            <Icon name="close" size={18} color={c.dangerText} />
          </Pressable>
        </View>
      ) : null}
      <View style={styles.hero}>
        <View style={styles.heroIcon}>
          <Icon name="lock-closed" size={28} color={c.brandNavy} />
        </View>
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
                    ? "Forgot PIN — choose a new 6-digit PIN, then confirm it."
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
      </View>

      {inPinCreation ? (
        <View style={styles.stepRow}>
          <View
            style={[
              styles.stepPill,
              mode === "set" ? styles.stepPillActive : styles.stepPillIdle,
            ]}
          >
            <Text style={[styles.stepText, { color: mode === "set" ? c.brandNavy : c.textMuted }]}>
              1 · Choose
            </Text>
          </View>
          <View
            style={[
              styles.stepPill,
              mode === "confirm" ? styles.stepPillActive : styles.stepPillIdle,
            ]}
          >
            <Text
              style={[styles.stepText, { color: mode === "confirm" ? c.brandNavy : c.textMuted }]}
            >
              2 · Confirm
            </Text>
          </View>
        </View>
      ) : null}

      <Card variant="outlined" padding="md" style={styles.card}>
      {inOtpStep ? (
        <>
          <TextInput
            value={otpCode}
            onChangeText={(value) => {
              setPinError(null);
              setOtpCode(value.replace(/\D/g, "").slice(0, 6));
            }}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="000000"
            editable={!busy && !balanceFetching}
            style={{
              borderWidth: 1,
              borderColor: c.border,
              borderRadius: radii.md,
              backgroundColor: c.surfaceMuted,
              paddingVertical: 12,
              textAlign: "center",
              fontSize: 20,
              fontWeight: "700",
              letterSpacing: 6,
              color: c.text,
            }}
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
          <Button
            label={t("wallet.changePin")}
            variant="secondary"
            onPress={() => void startChangePin()}
            fullWidth
          />
          <Button
            label={t("wallet.forgotPin", { defaultValue: "Forgot PIN?" })}
            variant="secondary"
            onPress={() => void handleForgot()}
            disabled={busy}
            fullWidth
          />
        </>
      )}
      {pinError ? (
        <View style={styles.errorRow} accessibilityLiveRegion="polite">
          <Icon name="alert-circle-outline" size={16} color={c.danger} />
          <Text style={styles.errorText}>{pinError}</Text>
        </View>
      ) : null}
      </Card>

      <Card variant="outlined" padding="md">
        {bioAvailable ? (
          <Button
            label={
              biometricOn
                ? t("wallet.biometricProtectionOn", { label: bioLabel })
                : t("wallet.enableBiometricForWallet", { label: bioLabel })
            }
            variant="secondary"
            onPress={async () => {
              const next = !biometricOn;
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
            fullWidth
          />
        ) : (
          <Text style={styles.sub}>
            {t("wallet.biometricsUnavailable", {
              defaultValue: "Biometric unlock is not available on this device.",
            })}
          </Text>
        )}
      </Card>
    </ScrollView>
  );
}
