/**
 * TwoFactorScreen — authenticator-app codes at sign-in, for expert accounts.
 *
 * Sign-in only ever asks for an authenticator (or recovery) code, so that is the only method set
 * up here. Members who switched on email or text codes earlier are told sign-in does not ask for
 * them, and can set up an authenticator or turn two-factor off.
 */

import { ErrorState } from "@/components/ui/ErrorState";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Linking, StyleSheet, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import {
  AppText,
  Button,
  Card,
  FormField,
  GroupedRows,
  Icon,
  ScreenContainer,
  SectionHeader,
  StaggerIn,
} from "../../../components/ui";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { radii, space, useThemeColors } from "../../../theme";
import {
  beginAuthenticatorSetup,
  confirmAuthenticatorSetup,
  disableTwoFactor,
  fetchTrustedDevices,
  fetchTwoFactorStatus,
  revokeTrustedDevice,
  type TrustedDevice,
  type TwoFactorStatus,
} from "../api/privacyApi";
import { OtpCodeInput } from "../components/OtpCodeInput";

const STATUS_KEY = ["settings", "twoFactor", "status"] as const;
const DEVICES_KEY = ["settings", "twoFactor", "devices"] as const;

export function TwoFactorScreen() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const qc = useQueryClient();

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
  const authenticatorOn = status.enabled && status.method === "totp";

  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [code, setCode] = useState("");
  // Turning the authenticator off needs a current code.
  const [needsDisableCode, setNeedsDisableCode] = useState(false);
  const [disableCode, setDisableCode] = useState("");

  const setupMut = useMutation({
    mutationFn: () => beginAuthenticatorSetup(),
    onSuccess: (r) => {
      setCode("");
      setSetup(r);
    },
    onError: (e) => Alert.alert(t("common.error", { defaultValue: "Error" }), getApiErrorMessage(e)),
  });

  const confirmMut = useMutation({
    mutationFn: (codeStr: string) => confirmAuthenticatorSetup(codeStr),
    onSuccess: (r) => {
      setSetup(null);
      setCode("");
      setRecoveryCodes(r.recoveryCodes);
      void qc.invalidateQueries({ queryKey: STATUS_KEY });
    },
    onError: (e) =>
      Alert.alert(
        t("twoFactor.verifyErrorTitle", { defaultValue: "Code didn't match" }),
        getApiErrorMessage(e, t("twoFactor.verifyErrorBody", { defaultValue: "Double-check the code and try again." }))
      ),
  });

  const disableMut = useMutation({
    mutationFn: (codeStr: string) => disableTwoFactor(codeStr || undefined),
    onSuccess: () => {
      setNeedsDisableCode(false);
      setDisableCode("");
      void qc.invalidateQueries({ queryKey: STATUS_KEY });
      void qc.invalidateQueries({ queryKey: DEVICES_KEY });
    },
    onError: (e) => {
      const message = getApiErrorMessage(e);
      if (/authenticator or recovery code/i.test(message)) setNeedsDisableCode(true);
      Alert.alert(t("common.error", { defaultValue: "Error" }), message);
    },
  });

  const revokeMut = useMutation({
    mutationFn: (id: string) => revokeTrustedDevice(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: DEVICES_KEY }),
    onError: (e) => Alert.alert(t("common.error", { defaultValue: "Error" }), getApiErrorMessage(e)),
  });

  const handleSubmitCode = useCallback(() => {
    if (code.trim().length < 6) {
      Alert.alert(
        t("twoFactor.codeShortTitle", { defaultValue: "Enter all 6 digits" }),
        t("twoFactor.codeShortBody", { defaultValue: "The verification code is six digits long." })
      );
      return;
    }
    confirmMut.mutate(code.trim());
  }, [code, t, confirmMut]);

  const openAuthenticator = useCallback(() => {
    if (!setup) return;
    void Linking.openURL(setup.otpauthUrl).catch(() =>
      Alert.alert(
        t("twoFactor.noAuthenticatorTitle", { defaultValue: "No authenticator app found" }),
        t("twoFactor.noAuthenticatorBody", {
          defaultValue: "Install an authenticator app, then add the setup key shown here.",
        })
      )
    );
  }, [setup, t]);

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
          onPress: () => disableMut.mutate(disableCode.trim()),
        },
      ]
    );
  }, [disableCode, disableMut, t]);

  const handleRevokeDevice = useCallback(
    (d: TrustedDevice) => {
      Alert.alert(
        t("twoFactor.revokeConfirmTitle", { defaultValue: "Revoke {{label}}?", label: d.label }),
        t("twoFactor.revokeConfirmBody", {
          defaultValue: "This device is removed from your trusted devices.",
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
      ) : recoveryCodes ? (
        <StaggerIn index={1}>
          <Card variant="outlined" padding="md" style={styles.card}>
            <AppText variant="titleSm" style={{ color: c.textHeading }}>
              {t("twoFactor.recoveryTitle", { defaultValue: "Save your recovery codes" })}
            </AppText>
            <AppText variant="bodySm" tone="muted">
              {t("twoFactor.recoveryBody", {
                defaultValue:
                  "Each code signs you in once if you lose your authenticator. They are shown only now.",
              })}
            </AppText>
            <AppText variant="subtitle" selectable style={{ color: c.text }}>
              {recoveryCodes.join("\n")}
            </AppText>
            <Button
              label={t("twoFactor.copyCodes", { defaultValue: "Copy codes" })}
              variant="secondary"
              onPress={() => void Clipboard.setStringAsync(recoveryCodes.join("\n"))}
              leftIcon="copy-outline"
            />
            <Button
              label={t("twoFactor.recoverySaved", { defaultValue: "I've saved them" })}
              onPress={() => setRecoveryCodes(null)}
            />
          </Card>
        </StaggerIn>
      ) : setup ? (
        <StaggerIn index={1}>
          <Card variant="outlined" padding="md" style={styles.card}>
            <AppText variant="titleSm" style={{ color: c.textHeading }}>
              {t("twoFactor.setupTitle", { defaultValue: "Add NetQwix to your authenticator app" })}
            </AppText>
            <AppText variant="bodySm" tone="muted">
              {t("twoFactor.setupBody", {
                defaultValue:
                  "Open the app from here, or add this setup key to it by hand. Then enter the 6-digit code it shows.",
              })}
            </AppText>
            <Button
              label={t("twoFactor.openAuthenticator", { defaultValue: "Open authenticator app" })}
              variant="secondary"
              onPress={openAuthenticator}
              leftIcon="open-outline"
            />
            <AppText variant="subtitle" selectable style={{ color: c.text }}>
              {setup.secret}
            </AppText>
            <Button
              label={t("twoFactor.copyKey", { defaultValue: "Copy setup key" })}
              variant="ghost"
              onPress={() => void Clipboard.setStringAsync(setup.secret)}
              leftIcon="copy-outline"
            />
            <OtpCodeInput
              value={code}
              onChange={setCode}
              accessibilityLabel={t("twoFactor.codeInputA11y", {
                defaultValue: "6-digit verification code",
              })}
            />
            <Button
              label={t("twoFactor.verify", { defaultValue: "Verify code" })}
              onPress={handleSubmitCode}
              loading={confirmMut.isPending}
            />
            <Button label={t("common.cancel")} variant="ghost" onPress={() => setSetup(null)} />
          </Card>
        </StaggerIn>
      ) : authenticatorOn ? (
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
                  {t("twoFactor.activeAuthenticator", { defaultValue: "Method: authenticator app" })}
                </AppText>
              </View>
            </View>
            {last ? (
              <AppText variant="caption" tone="muted">
                {t("twoFactor.lastVerified", { defaultValue: "Last verified {{when}}", when: last })}
              </AppText>
            ) : null}
            {needsDisableCode ? (
              <FormField
                label={t("auth.twoFactorChallenge.codeLabel")}
                value={disableCode}
                onChangeText={setDisableCode}
                autoCapitalize="characters"
                autoCorrect={false}
              />
            ) : null}
            <Button
              label={t("twoFactor.disable", { defaultValue: "Turn off two-factor" })}
              variant="ghost"
              onPress={handleDisable}
              loading={disableMut.isPending}
            />
          </Card>
        </StaggerIn>
      ) : status.enabled ? (
        <StaggerIn index={1}>
          <Card variant="outlined" padding="md" style={styles.card}>
            <View style={styles.activeRow}>
              <View style={[styles.activeBadge, { backgroundColor: c.surfaceElevated }]}>
                <Icon name="alert-circle-outline" size={22} color={c.warning} />
              </View>
              <AppText variant="titleSm" style={[styles.flex, { color: c.textHeading }]}>
                {t("twoFactor.notAskedTitle", { defaultValue: "Sign-in does not ask for this code" })}
              </AppText>
            </View>
            <AppText variant="bodySm" tone="muted">
              {t("twoFactor.notAskedBody", {
                defaultValue:
                  "Email and text-message codes are switched on for your account, but NetQwix does not ask for them when you sign in, so your password alone still gets in. Set up an authenticator app to protect sign-in, or turn this off.",
              })}
            </AppText>
            <Button
              label={t("twoFactor.setUpAuthenticator", { defaultValue: "Set up authenticator app" })}
              onPress={() => setupMut.mutate()}
              loading={setupMut.isPending}
              leftIcon="shield-checkmark-outline"
            />
            {needsDisableCode ? (
              <FormField
                label={t("auth.twoFactorChallenge.codeLabel")}
                value={disableCode}
                onChangeText={setDisableCode}
                autoCapitalize="characters"
                autoCorrect={false}
              />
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
              {t("twoFactor.authenticatorTitle", { defaultValue: "Protect sign-in with an authenticator app" })}
            </AppText>
            <AppText variant="bodySm" tone="muted">
              {t("twoFactor.authenticatorBody", {
                defaultValue: "Signing in will then need a 6-digit code from the app as well as your password.",
              })}
            </AppText>
            <Button
              label={t("twoFactor.setUpAuthenticator", { defaultValue: "Set up authenticator app" })}
              onPress={() => setupMut.mutate()}
              loading={setupMut.isPending}
              leftIcon="shield-checkmark-outline"
            />
          </Card>
        </StaggerIn>
      )}

      {status.enabled && devices.length > 0 ? (
        <StaggerIn index={2}>
          <SectionHeader
            label={t("twoFactor.trustedDevices", { defaultValue: "Trusted devices" })}
            variant="title"
          />
          <Card variant="outlined" padding={0} style={styles.devicesCard}>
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
  devicesCard: { borderRadius: radii.xl, overflow: "hidden" },
  deviceRow: { flexDirection: "row", alignItems: "center", gap: space.md, padding: space.md },
  deviceTile: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
  },
});
