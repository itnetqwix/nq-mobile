/**
 * Account hibernation (Phase 2 item 16).
 *
 *   1. Review what happens, pick email or SMS → backend sends a code.
 *   2. Enter the code → backend sets `hibernated_at` and revokes every session.
 *
 * Signing in with a password does not clear `hibernated_at`, so a user who
 * comes back and is still paused gets a "Resume" state here, which runs the
 * same wake-up code flow as `WakeUpScreen`.
 */

import { useMutation, useQuery } from "@tanstack/react-query";
import React, { useState } from "react";
import { Keyboard } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Banner, Button, FormField, ScreenContainer, ScreenLoadingState } from "../../../components/ui";
import { haptics } from "../../../lib/haptics";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { space } from "../../../theme";
import {
  confirmHibernateOtp,
  getLifecycleState,
  startHibernate,
} from "../../auth/api/accountDeletionApi";
import { requestWakeUpCode, submitWakeUpCode } from "../../auth/api/wakeUpApi";
import { useAuth } from "../../auth/context/AuthContext";
import { useExpectedSessionEnd } from "../hooks/useExpectedSessionEnd";
import {
  ChannelPicker,
  CodeActions,
  CodeField,
  FactList,
  LifecycleHero,
  LifecycleSection,
  type LifecycleChannel,
} from "../components/LifecycleLayout";

const CONTENT = { gap: space.lg } as const;

export function HibernateAccountScreen() {
  const { t } = useAppTranslation();
  const { user } = useAuth();
  const sessionEnd = useExpectedSessionEnd();
  const email = (user?.email as string) || "";
  const phone = (user?.mobile_no as string) || "";

  const [channel, setChannel] = useState<LifecycleChannel>("email");
  const [reason, setReason] = useState("");
  /** Set once a code has been sent; `accountId` only exists when resuming. */
  const [sent, setSent] = useState<{ target?: string; accountId?: string } | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [done, setDone] = useState(false);

  const lifecycle = useQuery({
    queryKey: ["account-lifecycle", "state"],
    queryFn: getLifecycleState,
    staleTime: 30_000,
  });
  const paused = !!lifecycle.data?.hibernated;

  const fail = (err: unknown) => {
    haptics.error();
    setError(getApiErrorMessage(err));
  };

  const send = useMutation({
    mutationFn: async () => {
      if (!paused) return { target: (await startHibernate(channel)).target };
      const res = await requestWakeUpCode(email, channel);
      if (!res?.accountId) throw new Error(t("hibernate.resumeUnavailable"));

      return { target: res.otp?.target, accountId: res.accountId };
    },
    onSuccess: (info) => {
      haptics.success();
      setError(undefined);
      setCode("");
      setSent(info);
    },
    onError: fail,
  });

  const confirm = useMutation({
    mutationFn: () =>
      sent?.accountId
        ? submitWakeUpCode(sent.accountId, code)
        : sessionEnd.run(() => confirmHibernateOtp({ code, reason: reason.trim() || undefined })),
    onSuccess: async () => {
      haptics.success();
      if (!sent?.accountId) {
        setDone(true);

        return;
      }
      setSent(null);
      setCode("");
      await lifecycle.refetch();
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

  if (done) {
    return (
      <ScreenContainer
        contentStyle={{ justifyContent: "center" }}
        footer={<Button size="lg" label={t("accountLifecycle.signOut")} onPress={sessionEnd.finish} />}
      >
        <LifecycleHero icon="moon-outline" title={t("hibernate.doneTitle")} body={t("hibernate.doneBody")} />
      </ScreenContainer>
    );
  }

  if (sent) {
    return (
      <ScreenContainer
        contentStyle={CONTENT}
        footer={
          <Button
            size="lg"
            label={paused ? t("hibernate.resumeConfirm") : t("hibernate.confirm")}
            disabled={code.length < 6}
            loading={confirm.isPending}
            onPress={() => confirm.mutate()}
          />
        }
      >
        <LifecycleHero
          icon="mail-outline"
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
    );
  }

  return (
    <ScreenContainer
      contentStyle={CONTENT}
      footer={
        <Button
          size="lg"
          label={t("accountLifecycle.sendCode")}
          loading={send.isPending}
          onPress={() => {
            Keyboard.dismiss();
            send.mutate();
          }}
        />
      }
    >
      <LifecycleHero
        icon={paused ? "play-circle-outline" : "moon-outline"}
        title={paused ? t("hibernate.pausedTitle") : t("hibernate.heroTitle")}
        body={paused ? t("hibernate.pausedBody") : t("hibernate.heroBody")}
      />

      {paused ? null : (
        <LifecycleSection title={t("hibernate.whatHappens")}>
          <FactList
            facts={[
              { icon: "eye-off-outline", title: t("hibernate.hiddenTitle"), body: t("hibernate.hiddenBody") },
              { icon: "calendar-outline", title: t("hibernate.sessionsTitle"), body: t("hibernate.sessionsBody") },
              { icon: "lock-closed-outline", title: t("hibernate.keptTitle"), body: t("hibernate.keptBody") },
              { icon: "cloud-outline", title: t("hibernate.planTitle"), body: t("hibernate.planBody") },
              { icon: "log-out-outline", title: t("hibernate.signedOutTitle"), body: t("hibernate.signedOutBody") },
            ]}
          />
        </LifecycleSection>
      )}

      <LifecycleSection title={t("accountLifecycle.channelTitle")}>
        <ChannelPicker value={channel} onChange={setChannel} email={email} phone={phone} />
      </LifecycleSection>

      {paused ? null : (
        <FormField label={t("hibernate.reasonLabel")} value={reason} onChangeText={setReason} multiline />
      )}

      {error ? <Banner tone="danger" title={error} /> : null}
    </ScreenContainer>
  );
}
