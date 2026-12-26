/**
 * Account deletion (Phase 2 item 15).
 *
 *   1. Review the timeline, give a reason, re-enter password → backend sends a
 *      6-digit code.
 *   2. Enter the code → backend marks the account `pending_deletion_at` and
 *      opens a 15-day restore window. We sign out locally.
 *
 * Reopening this screen inside the window shows "Keep my account"
 * (`cancelPendingDeletion()`).
 */

import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useMutation, useQuery } from "@tanstack/react-query";
import React, { useState } from "react";
import { Keyboard, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import {
  Banner,
  Button,
  Card,
  Chip,
  ConfirmSheet,
  FormField,
  ListRow,
  PasswordVisibilityToggle,
  ScreenContainer,
  ScreenLoadingState,
} from "../../../components/ui";
import { haptics } from "../../../lib/haptics";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { openShellSurface } from "../../../navigation/openShellSurface";
import type { HomeStackParamList } from "../../../navigation/types";
import { space } from "../../../theme";
import {
  cancelPendingDeletion,
  confirmAccountDeletionOtp,
  getLifecycleState,
  startAccountDeletion,
  type DeletionOtpStartResult,
} from "../../auth/api/accountDeletionApi";
import { useAuth } from "../../auth/context/AuthContext";
import { useExpectedSessionEnd } from "../hooks/useExpectedSessionEnd";
import {
  ChannelPicker,
  CodeActions,
  CodeField,
  FactList,
  LifecycleHero,
  LifecycleSection,
  Timeline,
  type LifecycleChannel,
} from "../components/LifecycleLayout";

const REASON_OPTIONS = [
  { id: "found_alternative", labelKey: "deleteAccount.reasonFoundAlternative" },
  { id: "too_expensive", labelKey: "deleteAccount.reasonTooExpensive" },
  { id: "privacy", labelKey: "deleteAccount.reasonPrivacy" },
  { id: "bug", labelKey: "deleteAccount.reasonBug" },
  { id: "support", labelKey: "deleteAccount.reasonSupport" },
  { id: "other", labelKey: "deleteAccount.reasonOther" },
] as const;

const CONTENT = { gap: space.lg } as const;

export function DeleteAccountScreen() {
  const { t } = useAppTranslation();
  const { user } = useAuth();
  const sessionEnd = useExpectedSessionEnd();
  const navigation = useNavigation<NativeStackNavigationProp<HomeStackParamList>>();
  const email = (user?.email as string) || "";
  const phone = (user?.mobile_no as string) || "";

  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [reasonId, setReasonId] = useState<string | null>(null);
  const [otherReason, setOtherReason] = useState("");
  const [channel, setChannel] = useState<LifecycleChannel>("email");
  const [sent, setSent] = useState<DeletionOtpStartResult | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [doneDays, setDoneDays] = useState<number | null>(null);

  const lifecycle = useQuery({
    queryKey: ["account-lifecycle", "state"],
    queryFn: getLifecycleState,
    staleTime: 30_000,
  });

  const needsPassword = lifecycle.data?.requiresPassword !== false;

  const reasonText = () => {
    if (reasonId === "other" && otherReason.trim()) return otherReason.trim();
    const option = REASON_OPTIONS.find((r) => r.id === reasonId);

    return option ? t(option.labelKey) : undefined;
  };

  const fail = (err: unknown) => {
    haptics.error();
    setConfirmOpen(false);
    setError(getApiErrorMessage(err));
  };

  const send = useMutation({
    mutationFn: () =>
      startAccountDeletion({
        password,
        reason: reasonText(),
        feedback_category: reasonId ?? undefined,
        channel,
      }),
    onSuccess: (info) => {
      haptics.success();
      setError(undefined);
      setCode("");
      setSent(info);
    },
    onError: fail,
  });

  const confirm = useMutation({
    mutationFn: () => sessionEnd.run(() => confirmAccountDeletionOtp({ code, reason: reasonText() })),
    onSuccess: (info) => {
      haptics.success();
      setConfirmOpen(false);
      setDoneDays(info.restoreWindowDays);
    },
    onError: fail,
  });

  const keep = useMutation({
    mutationFn: cancelPendingDeletion,
    onSuccess: () => {
      haptics.success();
      setError(undefined);
      void lifecycle.refetch();
    },
    onError: fail,
  });

  if (lifecycle.isLoading) {
    return (
      <ScreenContainer scroll={false}>
        <ScreenLoadingState variant="skeleton" />
      </ScreenContainer>
    );
  }

  if (doneDays != null) {
    return (
      <ScreenContainer
        contentStyle={{ justifyContent: "center" }}
        footer={<Button size="lg" label={t("accountLifecycle.signOut")} onPress={sessionEnd.finish} />}
      >
        <LifecycleHero
          icon="time-outline"
          tone="red"
          title={t("deleteAccount.successTitle")}
          body={t("deleteAccount.successBody", { days: doneDays })}
        />
      </ScreenContainer>
    );
  }

  if (lifecycle.data?.pendingDeletion) {
    const deadline = lifecycle.data.restoreDeadline;

    return (
      <ScreenContainer
        contentStyle={{ ...CONTENT, justifyContent: "center" }}
        footer={
          <Button
            size="lg"
            label={t("deleteAccount.cancelDeletion")}
            loading={keep.isPending}
            onPress={() => keep.mutate()}
          />
        }
      >
        <LifecycleHero
          icon="time-outline"
          tone="red"
          title={t("deleteAccount.pendingTitle")}
          body={
            deadline
              ? t("deleteAccount.pendingBody", {
                  date: new Date(deadline).toLocaleDateString(undefined, {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  }),
                })
              : t("deleteAccount.pendingBodyNoDate")
          }
        />
        {error ? <Banner tone="danger" title={error} /> : null}
      </ScreenContainer>
    );
  }

  if (sent) {
    return (
      <>
        <ScreenContainer
          contentStyle={CONTENT}
          footer={
            <Button
              size="lg"
              variant="danger"
              label={t("deleteAccount.confirmDelete")}
              disabled={code.length < 6}
              onPress={() => setConfirmOpen(true)}
            />
          }
        >
          <LifecycleHero
            icon={channel === "sms" ? "chatbubble-outline" : "mail-outline"}
            tone="red"
            title={t("accountLifecycle.codeTitle")}
            body={t("accountLifecycle.codeSentTo", {
              target: sent.target || (channel === "sms" ? phone : email),
            })}
          />
          <CodeField
            value={code}
            onChange={(v) => {
              setCode(v);
              setError(undefined);
            }}
            error={error}
          />
          <CodeActions
            onResend={() => send.mutate()}
            resending={send.isPending}
            onBack={() => {
              setSent(null);
              setError(undefined);
            }}
          />
        </ScreenContainer>
        <ConfirmSheet
          visible={confirmOpen}
          destructive
          busy={confirm.isPending}
          title={t("deleteAccount.finalConfirmTitle")}
          description={t("deleteAccount.finalConfirmBody")}
          confirmLabel={t("deleteAccount.confirmDelete")}
          cancelLabel={t("deleteAccount.keepAccount")}
          onConfirm={() => confirm.mutate()}
          onCancel={() => setConfirmOpen(false)}
        />
      </>
    );
  }

  return (
    <ScreenContainer
      contentStyle={CONTENT}
      footer={
        <Button
          size="lg"
          variant="danger"
          label={t("accountLifecycle.sendCode")}
          disabled={needsPassword && !password}
          loading={send.isPending}
          onPress={() => {
            // The code field autofocuses; with the password keyboard still up it opened none.
            Keyboard.dismiss();
            send.mutate();
          }}
        />
      }
    >
      <LifecycleHero
        icon="trash-outline"
        tone="red"
        title={t("deleteAccount.heroTitle")}
        body={t("deleteAccount.heroBody")}
      />

      <Card variant="outlined" padding={0}>
        <ListRow
          icon="moon-outline"
          title={t("deleteAccount.pauseInsteadTitle")}
          subtitle={t("deleteAccount.pauseInsteadBody")}
          onPress={() => openShellSurface(navigation, { surfaceId: "hibernateAccount" })}
        />
      </Card>

      <LifecycleSection title={t("deleteAccount.timelineTitle")}>
        <Timeline
          steps={[
            { when: t("deleteAccount.stepNowTitle"), body: t("deleteAccount.stepNowBody") },
            { when: t("deleteAccount.stepWindowTitle"), body: t("deleteAccount.stepWindowBody") },
            { when: t("deleteAccount.stepAfterTitle"), body: t("deleteAccount.stepAfterBody") },
          ]}
        />
      </LifecycleSection>

      <LifecycleSection title={t("deleteAccount.beforeTitle")}>
        <FactList
          facts={[
            { icon: "wallet-outline", title: t("deleteAccount.walletTitle"), body: t("deleteAccount.walletBody") },
            { icon: "calendar-outline", title: t("deleteAccount.sessionsTitle"), body: t("deleteAccount.sessionsBody") },
          ]}
        />
      </LifecycleSection>

      <LifecycleSection title={t("deleteAccount.reasonTitle")}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
          {REASON_OPTIONS.map((option) => (
            <Chip
              key={option.id}
              label={t(option.labelKey)}
              selected={reasonId === option.id}
              onPress={() => setReasonId(reasonId === option.id ? null : option.id)}
            />
          ))}
        </View>
        {reasonId === "other" ? (
          <FormField
            label={t("deleteAccount.otherReasonLabel")}
            value={otherReason}
            onChangeText={setOtherReason}
            multiline
          />
        ) : null}
      </LifecycleSection>

      <LifecycleSection title={t("accountLifecycle.channelTitle")}>
        <ChannelPicker value={channel} onChange={setChannel} email={email} phone={phone} />
      </LifecycleSection>

      {needsPassword ? (
        <LifecycleSection title={t("deleteAccount.confirmPasswordTitle")}>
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
              setError(undefined);
            }}
            error={error}
            hint={t("deleteAccount.confirmPasswordBody")}
            trailing={
              <PasswordVisibilityToggle visible={showPassword} onToggle={() => setShowPassword((v) => !v)} />
            }
          />
        </LifecycleSection>
      ) : error ? (
        <Banner tone="danger" title={error} />
      ) : null}
    </ScreenContainer>
  );
}
