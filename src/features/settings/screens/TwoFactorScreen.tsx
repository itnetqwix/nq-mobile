/**
 * TwoFactorScreen — extra OTP layer for trainer accounts.
 *
 * Flow:
 *   1. Trainer picks the delivery method (email / SMS).
 *   2. Backend dispatches a one-time code; we surface a 6-digit input.
 *   3. On success 2FA is enabled and (optionally) this device is remembered
 *      so the trainer doesn't have to OTP every launch — only on new
 *      devices or after revoking the trust.
 *   4. Trusted devices are listed below with revoke buttons.
 *
 * The screen is only registered for `AccountType.TRAINER` from settings,
 * but renders harmlessly for trainees if linked directly.
 */

import { ErrorState } from "@/components/ui/ErrorState";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Switch, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import {
  AppText,
  Button,
  Card,
  EmptyState,
  GroupedRows,
  Icon,
  ScreenContainer,
  SectionHeader,
  StaggerIn,
} from "../../../components/ui";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { durations, radii, space, useThemeColors } from "../../../theme";
import {
  disableTwoFactor,
  fetchTrustedDevices,
  fetchTwoFactorStatus,
  requestTwoFactorChallenge,
  revokeTrustedDevice,
  verifyTwoFactorChallenge,
  type TrustedDevice,
  type TwoFactorStatus,
} from "../api/privacyApi";
import { OtpCodeInput } from "../components/OtpCodeInput";
import { settingsSwitchColors } from "../components/settingsSwitch";
import { TwoFactorMethodPicker, type TwoFactorMethod } from "../components/TwoFactorMethodPicker";

const STATUS_KEY = ["settings", "twoFactor", "status"] as const;
const DEVICES_KEY = ["settings", "twoFactor", "devices"] as const;

type Method = TwoFactorMethod;

export function TwoFactorScreen() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const qc = useQueryClient();
  const reduceMotion = useReduceMotion();

  const statusQ = useQuery({
    queryKey: STATUS_KEY,
    queryFn: fetchTwoFactorStatus,
    staleTime: 30_000,
  });

  const devicesQ = useQuery({
    queryKey: DEVICES_KEY,
    queryFn: fetchTrustedDevices,
    enabled: !!statusQ.data?.enabled,
    staleTime: 30_000,
  });

  const status: TwoFactorStatus = statusQ.data ?? { enabled: false };

  const [method, setMethod] = useState<Method>("email");
  const [challengeTarget, setChallengeTarget] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [rememberDevice, setRememberDevice] = useState(true);

  const challengeMut = useMutation({
    mutationFn: (m: Method) => requestTwoFactorChallenge(m),
    onSuccess: (r) => setChallengeTarget(r.target || method),
    onError: (e) =>
      Alert.alert(t("twoFactor.challengeErrorTitle", { defaultValue: "Couldn't send code" }), getApiErrorMessage(e)),
  });

  const verifyMut = useMutation({
    mutationFn: (codeStr: string) => verifyTwoFactorChallenge(codeStr, rememberDevice),
    onSuccess: () => {
      setCode("");
      setChallengeTarget(null);
      void qc.invalidateQueries({ queryKey: STATUS_KEY });
      void qc.invalidateQueries({ queryKey: DEVICES_KEY });
      Alert.alert(
        t("twoFactor.enabledTitle", { defaultValue: "Two-factor enabled" }),
        t("twoFactor.enabledBody", {
          defaultValue: "We'll ask for a code the next time you sign in on a new device.",
        })
      );
    },
    onError: (e) =>
      Alert.alert(
        t("twoFactor.verifyErrorTitle", { defaultValue: "Code didn't match" }),
        getApiErrorMessage(e, t("twoFactor.verifyErrorBody", { defaultValue: "Double-check the code and try again." }))
      ),
  });

  const disableMut = useMutation({
    mutationFn: disableTwoFactor,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: STATUS_KEY });
      void qc.invalidateQueries({ queryKey: DEVICES_KEY });
    },
    onError: (e) => Alert.alert(t("common.error", { defaultValue: "Error" }), getApiErrorMessage(e)),
  });

  const revokeMut = useMutation({
    mutationFn: (id: string) => revokeTrustedDevice(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: DEVICES_KEY }),
    onError: (e) => Alert.alert(t("common.error", { defaultValue: "Error" }), getApiErrorMessage(e)),
  });

  const handleStartEnrolment = useCallback(() => {
    setCode("");
    challengeMut.mutate(method);
  }, [challengeMut, method]);

  const handleSubmitCode = useCallback(() => {
    if (code.trim().length < 6) {
      Alert.alert(
        t("twoFactor.codeShortTitle", { defaultValue: "Enter all 6 digits" }),
        t("twoFactor.codeShortBody", { defaultValue: "The verification code is six digits long." })
      );
      return;
    }
    verifyMut.mutate(code.trim());
  }, [code, t, verifyMut]);

  const handleDisable = useCallback(() => {
    Alert.alert(
      t("twoFactor.disableConfirmTitle", { defaultValue: "Turn off two-factor?" }),
      t("twoFactor.disableConfirmBody", {
        defaultValue:
          "Your account will rely on password / biometric login alone. You can turn it back on at any time.",
      }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("twoFactor.disableConfirm", { defaultValue: "Turn off" }),
          style: "destructive",
          onPress: () => disableMut.mutate(),
        },
      ]
    );
  }, [disableMut, t]);

  const handleRevokeDevice = useCallback(
    (d: TrustedDevice) => {
      Alert.alert(
        t("twoFactor.revokeConfirmTitle", { defaultValue: "Revoke {{label}}?", label: d.label }),
        t("twoFactor.revokeConfirmBody", {
          defaultValue: "Sign-ins from this device will need to enter a code again.",
        }),
        [
          { text: t("common.cancel"), style: "cancel" },
          {
            text: t("twoFactor.revoke", { defaultValue: "Revoke" }),
            style: "destructive",
            onPress: () => revokeMut.mutate(d.id),
          },
        ]
      );
    },
    [revokeMut, t]
  );

  const last = status.lastVerifiedAt ? new Date(status.lastVerifiedAt).toLocaleString() : null;
  const devices = devicesQ.data ?? [];

  return (
    <ScreenContainer scroll padding="md" background={c.surface}>
      {statusQ.isError && !statusQ.data ? (
        <ErrorState onRetry={() => void statusQ.refetch()} />
      ) : statusQ.isLoading ? (
        <ActivityIndicator color={c.brandAccent} style={{ marginVertical: space.lg }} />
      ) : status.enabled ? (
        <StaggerIn index={1}>
          <Card variant="outlined" padding="md" style={styles.card}>
            <View style={styles.activeRow}>
              <View style={[styles.activeBadge, { backgroundColor: c.successSubtle }]}>
                <Icon name="shield-checkmark" size={22} color={c.success} />
              </View>
              <View style={styles.flex}>
                <AppText variant="titleSm" style={{ color: c.textHeading }}>
                  {t("twoFactor.activeTitle", { defaultValue: "Two-factor authentication is active" })}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {t("twoFactor.activeMethod", {
                    defaultValue: "Method: {{method}}",
                    method: status.method?.toUpperCase() ?? "EMAIL",
                  })}
                </AppText>
              </View>
            </View>
            {last ? (
              <AppText variant="caption" tone="muted">
                {t("twoFactor.lastVerified", { defaultValue: "Last verified {{when}}", when: last })}
              </AppText>
            ) : null}
            <Button
              label={t("twoFactor.disable", { defaultValue: "Turn off two-factor" })}
              variant="ghost"
              onPress={handleDisable}
              loading={disableMut.isPending}
            />
          </Card>
        </StaggerIn>
      ) : (
        <StaggerIn index={1}>
          <Card variant="outlined" padding="md" style={styles.card}>
            <AppText variant="subtitle" style={{ color: c.textHeading }}>
              {t("twoFactor.chooseMethod", { defaultValue: "Choose how to receive codes" })}
            </AppText>
            <TwoFactorMethodPicker value={method} onChange={setMethod} />

            {challengeTarget ? (
              <Animated.View
                entering={reduceMotion ? undefined : FadeInDown.duration(durations.slow)}
                style={styles.verifyBlock}
              >
                <AppText variant="bodySm" tone="muted">
                  {t("twoFactor.codeSent", {
                    defaultValue: "We sent a 6-digit code to {{target}}",
                    target: challengeTarget,
                  })}
                </AppText>
                <OtpCodeInput
                  value={code}
                  onChange={setCode}
                  autoFocus
                  accessibilityLabel={t("twoFactor.codeInputA11y", {
                    defaultValue: "6-digit verification code",
                  })}
                />
                <View style={styles.trustRow}>
                  <Switch
                    value={rememberDevice}
                    onValueChange={setRememberDevice}
                    {...settingsSwitchColors(c)}
                    accessibilityLabel={t("twoFactor.trustDeviceA11y", {
                      defaultValue: "Remember this device for 30 days",
                    })}
                  />
                  <AppText variant="bodySm" tone="muted" style={styles.flex}>
                    {t("twoFactor.trustDevice", {
                      defaultValue:
                        "Trust this device for 30 days. New devices will still need a fresh code.",
                    })}
                  </AppText>
                </View>
                <Button
                  label={t("twoFactor.verify", { defaultValue: "Verify code" })}
                  onPress={handleSubmitCode}
                  loading={verifyMut.isPending}
                />
                <Button
                  label={t("twoFactor.resend", { defaultValue: "Resend code" })}
                  variant="ghost"
                  onPress={handleStartEnrolment}
                  loading={challengeMut.isPending}
                />
              </Animated.View>
            ) : (
              <Button
                label={t("twoFactor.sendCode", { defaultValue: "Send me a code" })}
                onPress={handleStartEnrolment}
                loading={challengeMut.isPending}
                leftIcon="paper-plane-outline"
              />
            )}
          </Card>
        </StaggerIn>
      )}

      {status.enabled ? (
        <StaggerIn index={2}>
          <SectionHeader
            label={t("twoFactor.trustedDevices", { defaultValue: "Trusted devices" })}
            variant="title"
          />
          <Card variant="outlined" padding={0} style={styles.devicesCard}>
            {devicesQ.isLoading ? (
              <View style={styles.centered}>
                <ActivityIndicator color={c.brandAccent} />
              </View>
            ) : devices.length === 0 ? (
              <EmptyState
                icon="phone-portrait-outline"
                title={t("twoFactor.noDevicesTitle", { defaultValue: "No trusted devices yet" })}
                description={t("twoFactor.noDevicesBody", {
                  defaultValue:
                    "Devices you tick \"remember\" on during sign-in show up here so you can revoke them anytime.",
                })}
              />
            ) : (
              <GroupedRows inset={space.md + 40 + space.md}>
                {devices.map((d) => (
                  <View key={d.id} style={styles.deviceRow}>
                    <View style={[styles.deviceTile, { backgroundColor: c.brandAccentSubtle }]}>
                      <Icon
                        name={d.current ? "phone-portrait" : "laptop-outline"}
                        size={20}
                        color={c.brandAccent}
                      />
                    </View>
                    <View style={styles.flex}>
                      <AppText variant="subtitle" numberOfLines={1} style={{ color: c.textHeading }}>
                        {d.label}
                      </AppText>
                      {d.current ? (
                        <AppText variant="captionStrong" tone="accent">
                          {t("twoFactor.thisDevice", { defaultValue: "(this device)" })}
                        </AppText>
                      ) : null}
                      <AppText variant="caption" tone="muted" numberOfLines={1}>
                        {[d.location, d.lastSeenAt ? new Date(d.lastSeenAt).toLocaleString() : null]
                          .filter(Boolean)
                          .join(" · ")}
                      </AppText>
                    </View>
                    <Button
                      size="sm"
                      variant="secondary"
                      fullWidth={false}
                      label={t("twoFactor.revoke", { defaultValue: "Revoke" })}
                      disabled={d.current || revokeMut.isPending}
                      onPress={() => handleRevokeDevice(d)}
                      accessibilityLabel={t("twoFactor.revokeA11y", {
                        defaultValue: "Revoke trust for {{label}}",
                        label: d.label,
                      })}
                    />
                  </View>
                ))}
              </GroupedRows>
            )}
          </Card>
        </StaggerIn>
      ) : null}

      <View style={{ height: space.xl }} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  card: { borderRadius: radii.xl, marginBottom: space.md, gap: space.smd },
  activeRow: { flexDirection: "row", alignItems: "center", gap: space.smd },
  activeBadge: {
    width: 44,
    height: 44,
    borderRadius: radii.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  verifyBlock: { gap: space.smd, marginTop: space.xs },
  trustRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  devicesCard: { borderRadius: radii.xl, overflow: "hidden" },
  centered: { padding: space.md, alignItems: "center" },
  deviceRow: { flexDirection: "row", alignItems: "center", gap: space.md, padding: space.md },
  deviceTile: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
  },
});
