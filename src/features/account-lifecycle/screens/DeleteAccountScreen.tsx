/**
 * Account deletion (Phase 2 item 15).
 *
 * Two-step flow:
 *   1. Re-enter password + (optional) reason → backend sends a 6-digit code
 *      to the user's email / phone.
 *   2. Enter the code → backend marks the account `pending_deletion_at`
 *      and opens a 15-day support-restore window. We sign out locally.
 *
 * The legacy one-tap delete is hidden behind `cancelPendingDeletion()` —
 * which the UI offers if the user reopens this screen while still inside
 * the 15-day window.
 */

import { useMutation, useQuery } from "@tanstack/react-query";
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import {
  Button,
  Card,
  ConfirmSheet,
  FormField,
  PasswordVisibilityToggle,
  ScreenContainer,
  SectionHeader,
} from "../../../components/ui";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { useAuth } from "../../auth/context/AuthContext";
import {
  cancelPendingDeletion,
  confirmAccountDeletionOtp,
  getLifecycleState,
  startAccountDeletion,
  type DeletionOtpStartResult,
} from "../../auth/api/accountDeletionApi";
import { haptics } from "../../../lib/haptics";
import { Icon } from "@/components/ui";

const LIFECYCLE_KEY = ["account-lifecycle", "state"] as const;

const REASON_OPTIONS = [
  { id: "found_alternative", labelKey: "deleteAccount.reasonFoundAlternative" },
  { id: "too_expensive", labelKey: "deleteAccount.reasonTooExpensive" },
  { id: "privacy", labelKey: "deleteAccount.reasonPrivacy" },
  { id: "bug", labelKey: "deleteAccount.reasonBug" },
  { id: "support", labelKey: "deleteAccount.reasonSupport" },
  { id: "other", labelKey: "deleteAccount.reasonOther" },
] as const;

export function DeleteAccountScreen() {
  const { t  } = useAppTranslation();
  const c = useThemeColors();
  const { signOut } = useAuth();

  const styles = useThemedStyles((p) =>
    StyleSheet.create({
      heading: { ...typography.titleMd, color: p.text },
      paragraph: {
        ...typography.bodyMd,
        color: p.textSecondary,
        marginTop: space.xs,
      },
      warningCard: {
        flexDirection: "row",
        gap: space.sm,
        padding: space.md,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: p.danger,
        backgroundColor: p.dangerSubtle,
      },
      warningText: { ...typography.bodySm, color: p.dangerText, flex: 1 },
      reasonRow: {
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 8,
      },
      reasonPill: {
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: p.border,
        backgroundColor: p.surface,
      },
      reasonPillActive: {
        borderColor: p.brandAccent,
        backgroundColor: p.brandAccentSubtle,
      },
      reasonPillText: { ...typography.bodySm, color: p.textSecondary },
      reasonPillTextActive: { color: p.brandAccent, fontWeight: "700" },
      maskedTarget: { color: p.brandAccent, fontWeight: "700" },
      stepHelper: {
        ...typography.bodySm,
        color: p.textSecondary,
        marginBottom: space.xs,
      },
      restoreCard: {
        padding: space.md,
        gap: space.sm,
      },
    })
  );

  const [stage, setStage] = useState<"intro" | "otp">("intro");
  const [password, setPassword] = useState("");
  const [reasonId, setReasonId] = useState<string | null>(null);
  const [otherReason, setOtherReason] = useState("");
  const [channel, setChannel] = useState<"email" | "sms">("email");
  const [otp, setOtp] = useState<DeletionOtpStartResult | null>(null);
  const [code, setCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | undefined>();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [done, setDone] = useState<{ days: number } | null>(null);

  const lifecycle = useQuery({
    queryKey: LIFECYCLE_KEY,
    queryFn: getLifecycleState,
    staleTime: 30_000,
  });

  const startMutation = useMutation({
    mutationFn: async () => {
      if (!password) {
        throw new Error("password");
      }
      const reasonText =
        reasonId === "other"
          ? otherReason.trim() || t("deleteAccount.reasonOther")
          : t(REASON_OPTIONS.find((r) => r.id === reasonId)?.labelKey ?? "deleteAccount.reasonOther");

      return startAccountDeletion({
        password,
        reason: reasonText,
        feedback_category: reasonId ?? undefined,
        channel,
      });
    },
    onSuccess: (info) => {
      setFormError(undefined);
      setOtp(info);
      setStage("otp");
      haptics.success?.();
    },
    onError: (err) => {
      haptics.error();
      setFormError(
        (err as Error).message === "password"
          ? t("deleteAccount.passwordRequiredBody")
          : getApiErrorMessage(err)
      );
    },
  });

  const confirmMutation = useMutation({
    mutationFn: async () => {
      if (!code.trim()) throw new Error("code");
      const reasonText =
        reasonId === "other"
          ? otherReason.trim() || t("deleteAccount.reasonOther")
          : t(REASON_OPTIONS.find((r) => r.id === reasonId)?.labelKey ?? "deleteAccount.reasonOther");

      return confirmAccountDeletionOtp({ code: code.trim(), reason: reasonText });
    },
    onSuccess: async (info) => {
      haptics.success?.();
      setConfirmOpen(false);
      setDone({ days: info.restoreWindowDays ?? 15 });
    },
    onError: (err) => {
      haptics.error();
      setConfirmOpen(false);
      setFormError(getApiErrorMessage(err));
    },
  });

  const cancelMutation = useMutation({
    mutationFn: cancelPendingDeletion,
    onSuccess: () => {
      haptics.success?.();
      lifecycle.refetch();
    },
    onError: (err) => {
      haptics.error();
      setFormError(getApiErrorMessage(err));
    },
  });

  const restoreDeadlineDate = useMemo(() => {
    const raw = lifecycle.data?.restoreDeadline;

    return raw ? new Date(raw) : null;
  }, [lifecycle.data?.restoreDeadline]);

  if (done) {
    return (
      <ScreenContainer>
        <View style={{ flex: 1, justifyContent: "center", padding: space.lg, gap: space.md }}>
          <View style={{ alignItems: "center", gap: space.sm }}>
            <Icon name="checkmark-circle" size={56} color={c.brandAccent} />
            <Text style={[styles.heading, { textAlign: "center" }]}>
              {t("deleteAccount.successTitle")}
            </Text>
            <Text style={[styles.paragraph, { textAlign: "center" }]}>
              {t("deleteAccount.successBody", { days: done.days })}
            </Text>
          </View>
          <Button label={t("common.ok")} size="lg" onPress={() => void signOut()} />
        </View>
      </ScreenContainer>
    );
  }

  if (lifecycle.data?.pendingDeletion) {
    // Already deleted — offer to cancel the restore window.
    return (
      <ScreenContainer>
        <ScrollView contentContainerStyle={{ paddingHorizontal: space.md, paddingTop: space.md, gap: space.md }}>
          <SectionHeader label={t("deleteAccount.pendingTitle")} />
          <Card style={styles.restoreCard}>
            <Text style={styles.heading}>
              {t("deleteAccount.pendingHeading")}
            </Text>
            <Text style={[typography.titleSm, { color: c.brandAccent }]}>
              {restoreDeadlineDate ? restoreDeadlineDate.toLocaleString() : "—"}
            </Text>
            <Text style={styles.paragraph}>
              {t("deleteAccount.pendingBody")}
            </Text>
            <Button
              variant="primary"
              onPress={() => cancelMutation.mutate()}
              loading={cancelMutation.isPending}
              label={t("deleteAccount.cancelDeletion")}
            />
          </Card>
        </ScrollView>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: space.md, paddingTop: space.md, gap: space.md, paddingBottom: space.xl }}
        keyboardShouldPersistTaps="handled"
      >
        <SectionHeader label={t("deleteAccount.title")} />

        <View style={styles.warningCard}>
          <Icon name="alert-circle" size={20} color={c.dangerText} />
          <Text style={styles.warningText}>
            {t("deleteAccount.warningBody")}
          </Text>
        </View>

        {stage === "intro" ? (
          <>
            <Card style={{ padding: space.md, gap: space.sm }}>
              <Text style={styles.heading}>
                {t("deleteAccount.confirmPasswordTitle")}
              </Text>
              <Text style={styles.paragraph}>
                {t("deleteAccount.confirmPasswordBody")}
              </Text>
              <FormField
                label={t("auth.password")}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="password"
                autoComplete="current-password"
                returnKeyType="done"
                value={password}
                onChangeText={(v) => {
                  setPassword(v);
                  if (formError) setFormError(undefined);
                }}
                error={formError}
                required
                trailing={
                  <PasswordVisibilityToggle
                    visible={showPassword}
                    onToggle={() => setShowPassword((v) => !v)}
                  />
                }
              />
            </Card>

            <Card style={{ padding: space.md, gap: space.sm }}>
              <Text style={styles.heading}>
                {t("deleteAccount.reasonTitle")}
              </Text>
              <View style={styles.reasonRow}>
                {REASON_OPTIONS.map((opt) => {
                  const active = reasonId === opt.id;

                  return (
                    <Pressable
                      key={opt.id}
                      style={[styles.reasonPill, active && styles.reasonPillActive]}
                      onPress={() => setReasonId(active ? null : opt.id)}
                    >
                      <Text
                        style={[
                          styles.reasonPillText,
                          active && styles.reasonPillTextActive,
                        ]}
                      >
                        {t(opt.labelKey)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {reasonId === "other" ? (
                <FormField
                  label={t("deleteAccount.otherReasonLabel")}
                  value={otherReason}
                  onChangeText={setOtherReason}
                  multiline
                />
              ) : null}
            </Card>

            <Card style={{ padding: space.md, gap: space.sm }}>
              <Text style={styles.heading}>
                {t("deleteAccount.channelTitle")}
              </Text>
              <View style={styles.reasonRow}>
                {(["email", "sms"] as const).map((ch) => {
                  const active = channel === ch;

                  return (
                    <Pressable
                      key={ch}
                      style={[styles.reasonPill, active && styles.reasonPillActive]}
                      onPress={() => setChannel(ch)}
                    >
                      <Text
                        style={[
                          styles.reasonPillText,
                          active && styles.reasonPillTextActive,
                        ]}
                      >
                        {ch === "email" ? t("deleteAccount.channelEmail") : t("deleteAccount.channelSms")}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Card>

            <Button
              variant="danger"
              onPress={() => startMutation.mutate()}
              loading={startMutation.isPending}
              label={t("deleteAccount.sendCode")}
            />
          </>
        ) : (
          <>
            <Card style={{ padding: space.md, gap: space.sm }}>
              <Text style={styles.heading}>
                {t("deleteAccount.enterCodeTitle")}
              </Text>
              {otp?.target ? (
                <Text style={styles.stepHelper}>
                  {t("deleteAccount.codeSentTo")}{" "}
                  <Text style={styles.maskedTarget}>{otp.target}</Text>
                </Text>
              ) : null}
              <FormField
                label={t("deleteAccount.codeLabel")}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="sms-otp"
                maxLength={6}
                value={code}
                onChangeText={(v) => {
                  setCode(v);
                  if (formError) setFormError(undefined);
                }}
                error={formError}
                required
              />
              <Button
                variant="danger"
                onPress={() => setConfirmOpen(true)}
                disabled={!code.trim()}
                label={t("deleteAccount.confirmDelete")}
              />
              <Button
                variant="ghost"
                onPress={() => setStage("intro")}
                label={t("common.back")}
              />
            </Card>
          </>
        )}
      </ScrollView>
      <ConfirmSheet
        visible={confirmOpen}
        destructive
        busy={confirmMutation.isPending}
        title={t("deleteAccount.finalConfirmTitle", { defaultValue: "Delete your account?" })}
        description={t("deleteAccount.finalConfirmBody", {
          defaultValue:
            "Your profile will be hidden and your sessions closed. You can restore it by contacting support within 15 days.",
        })}
        confirmLabel={t("deleteAccount.confirmDelete")}
        cancelLabel={t("common.cancel", { defaultValue: "Keep my account" })}
        onConfirm={() => confirmMutation.mutate()}
        onCancel={() => setConfirmOpen(false)}
      />
    </ScreenContainer>
  );
}
