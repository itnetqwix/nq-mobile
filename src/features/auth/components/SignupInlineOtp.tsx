import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { Button, FormField } from "../../../components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { radii, space, typography, useThemeColors } from "../../../theme";
import { checkSignupContact, sendSignupOtp, verifySignupOtp, type SignupPendingInvite } from "../api/signupOtpApi";
import { Icon } from "@/components/ui";

const RESEND_SECONDS = 60;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTACT_CHECK_DEBOUNCE_MS = 450;

type Props = {
  channel: "email" | "sms";
  email?: string;
  mobile?: string;
  disabled?: boolean;
  verified: boolean;
  onVerified: () => void;
  onResetVerified?: () => void;
  onPendingInvite?: (invite: SignupPendingInvite | null) => void;
};

type ContactGate = "idle" | "checking" | "available" | "unavailable";

export function SignupInlineOtp({
  channel,
  email,
  mobile,
  disabled,
  verified,
  onVerified,
  onPendingInvite,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [contactGate, setContactGate] = useState<ContactGate>("idle");
  const [contactMessage, setContactMessage] = useState<string | null>(null);
  const [inviteNotice, setInviteNotice] = useState<string | null>(null);

  // Held in a ref: the parent passes a new function each render, and depending on it would
  // wipe the code that was just sent and re-check the address.
  const onPendingInviteRef = useRef(onPendingInvite);
  onPendingInviteRef.current = onPendingInvite;

  const destination = channel === "email" ? email?.trim() : mobile?.trim();
  const formatValid =
    channel === "email"
      ? Boolean(destination && EMAIL_RE.test(destination))
      : Boolean(destination && destination.startsWith("+") && destination.replace(/\D/g, "").length >= 11);

  const canSendOtp =
    !disabled &&
    !verified &&
    formatValid &&
    contactGate === "available";

  useEffect(() => {
    setSent(false);
    setCode("");
    setError(null);
    setCooldown(0);
    setContactGate("idle");
    setContactMessage(null);
    setInviteNotice(null);
    if (channel === "email") onPendingInviteRef.current?.(null);
  }, [destination, channel]);

  useEffect(() => {
    if (disabled || verified || !destination) {
      setContactGate("idle");
      setContactMessage(null);
      setInviteNotice(null);
      return;
    }
    if (!formatValid) {
      setContactGate("idle");
      setContactMessage(
        channel === "email" ? t("auth.enterValidEmailForOtp") : t("auth.enterValidPhoneForOtp")
      );
      return;
    }

    let cancelled = false;
    setContactGate("checking");
    setContactMessage(null);

    const timer = setTimeout(() => {
      void (async () => {
        try {
          const result = await checkSignupContact(channel, {
            email: channel === "email" ? destination : undefined,
            mobile_no: channel === "sms" ? destination : undefined,
          });
          if (cancelled) return;
          if (result.available) {
            setContactGate("available");
            setContactMessage(null);
            if (channel === "email") {
              const pending = result.pendingInvite?.hasInvite ? result.pendingInvite : null;
              const notice =
                pending?.message?.trim() ||
                (pending ? t("auth.signupPendingInviteNotice") : null);
              setInviteNotice(notice);
              onPendingInviteRef.current?.(pending);
            }
          } else {
            setContactGate("unavailable");
            setInviteNotice(null);
            if (channel === "email") onPendingInviteRef.current?.(null);
            setContactMessage(
              result.message ||
                (channel === "email"
                  ? t("auth.emailAlreadyRegistered")
                  : t("auth.phoneAlreadyRegistered"))
            );
          }
        } catch (e) {
          if (cancelled) return;
          setContactGate("unavailable");
          setInviteNotice(null);
          if (channel === "email") onPendingInviteRef.current?.(null);
          setContactMessage(getApiErrorMessage(e));
        }
      })();
    }, CONTACT_CHECK_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    channel,
    destination,
    disabled,
    formatValid,
    verified,
    t,
  ]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const tick = setInterval(() => setCooldown((n) => Math.max(0, n - 1)), 1000);
    return () => clearInterval(tick);
  }, [cooldown]);

  const sendCode = useCallback(async () => {
    if (!destination || !canSendOtp) return;
    setError(null);
    setLoading(true);
    try {
      await sendSignupOtp(channel, {
        email: channel === "email" ? destination : undefined,
        mobile_no: channel === "sms" ? destination : undefined,
      });
      setSent(true);
      setCooldown(RESEND_SECONDS);
    } catch (e) {
      setError(getApiErrorMessage(e, t("auth.otpSendFailed")));
    } finally {
      setLoading(false);
    }
  }, [canSendOtp, channel, destination, t]);

  const verify = useCallback(
    async (rawCode = code) => {
      const digits = rawCode.replace(/\D/g, "").slice(0, 6);
      if (!destination || digits.length < 6) {
        setError(t("auth.enterSixDigitCode"));
        return;
      }
      setError(null);
      setLoading(true);
      try {
        await verifySignupOtp(
          channel,
          {
            email: channel === "email" ? destination : undefined,
            mobile_no: channel === "sms" ? destination : undefined,
          },
          digits
        );
        onVerified();
      } catch (e) {
        setError(getApiErrorMessage(e, t("auth.otpVerifyFailed")));
      } finally {
        setLoading(false);
      }
    },
    [channel, code, destination, onVerified, t]
  );

  if (verified) {
    return (
      <View style={[styles.verifiedRow, { backgroundColor: c.brandSubtle, borderColor: c.success }]}>
        <Icon name="checkmark-circle" size={20} color={c.success} />
        <Text style={[styles.verifiedText, { color: c.success }]}>
          {channel === "email" ? t("auth.emailVerified") : t("auth.phoneVerified")}
        </Text>
      </View>
    );
  }

  if (disabled) {
    return (
      <Text style={[styles.hint, { color: c.textMuted }]}>
        {channel === "sms" ? t("auth.verifyEmailBeforePhone") : t("auth.enterValidEmailForOtp")}
      </Text>
    );
  }

  const showSendButton = !sent && canSendOtp;
  const showStatusLine =
    !sent &&
    (contactGate === "checking" ||
      contactMessage ||
      (formatValid && contactGate === "available"));

  const channelLabel = channel === "email" ? t("auth.email") : t("auth.phone");

  return (
    <View style={[styles.wrap, { borderColor: c.border, backgroundColor: c.surfaceElevated }]}>
      {/* Header: channel label + destination */}
      <View style={styles.headerRow}>
        <Icon
          name={channel === "email" ? "mail-outline" : "phone-portrait-outline"}
          size={16}
          color={c.brandNavy}
        />
        <Text style={[styles.channelLabel, { color: c.brandNavy }]}>{channelLabel}</Text>
        {destination ? (
          <Text style={[styles.destination, { color: c.textMuted }]} numberOfLines={1}>
            {destination}
          </Text>
        ) : null}
      </View>

      {error ? <Text style={[styles.error, { color: c.danger }]}>{error}</Text> : null}

      {showStatusLine ? (
        <View style={styles.statusRow}>
          {contactGate === "checking" ? (
            <>
              <ActivityIndicator size="small" color={c.brandNavy} />
              <Text style={[styles.hint, { color: c.textMuted, marginBottom: 0 }]}>
                {channel === "email" ? t("auth.checkingEmail") : t("auth.checkingPhone")}
              </Text>
            </>
          ) : contactMessage ? (
            <Text
              style={[
                styles.hint,
                {
                  color: contactGate === "unavailable" ? c.danger : c.textMuted,
                  marginBottom: 0,
                },
              ]}
            >
              {contactMessage}
            </Text>
          ) : null}
        </View>
      ) : null}

      {inviteNotice && contactGate !== "unavailable" ? (
        <Text
          style={[
            styles.hint,
            {
              color: c.brandNavy,
              backgroundColor: c.brandSubtle,
              borderRadius: radii.md,
              overflow: "hidden",
              paddingHorizontal: space.sm,
              paddingVertical: space.xs,
            },
          ]}
        >
          {inviteNotice}
        </Text>
      ) : null}

      {showSendButton ? (
        <Button
          label={channel === "email" ? t("auth.sendEmailOtp") : t("auth.sendSmsOtp")}
          variant="secondary"
          size="sm"
          loading={loading}
          onPress={() => void sendCode()}
          leftIcon={channel === "email" ? "mail-outline" : "phone-portrait-outline"}
        />
      ) : null}

      {sent ? (
        <View style={styles.verifyBlock}>
          <Text style={[styles.sentHint, { color: c.textMuted }]}>
            {channel === "email"
              ? t("auth.otpSentToEmail", { defaultValue: `Code sent to ${destination}` })
              : t("auth.otpSentToPhone", { defaultValue: `Code sent to ${destination}` })}
          </Text>
          <FormField
            label={t("auth.verificationCode")}
            placeholder={t("auth.sixDigitCode")}
            keyboardType="number-pad"
            maxLength={6}
            value={code}
            onChangeText={(text) => {
              const next = text.replace(/\D/g, "").slice(0, 6);
              setCode(next);
              if (next.length === 6) void verify(next);
            }}
            autoComplete={channel === "sms" ? "sms-otp" : "one-time-code"}
            textContentType="oneTimeCode"
          />
          <View style={styles.btnRow}>
            <Button
              label={t("auth.verify")}
              size="sm"
              loading={loading}
              disabled={code.length < 6}
              onPress={() => void verify()}
              style={{ flex: 1 }}
            />
            <Button
              label={cooldown > 0 ? t("auth.resendCooldown", { seconds: cooldown }) : t("auth.resend")}
              variant="ghost"
              size="sm"
              disabled={cooldown > 0 || loading || !canSendOtp}
              onPress={() => void sendCode()}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: space.xs,
    marginBottom: space.sm,
    borderWidth: 1,
    borderRadius: 12,
    padding: space.sm,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: space.sm,
  },
  channelLabel: { ...typography.labelStrong },
  destination: { flex: 1, fontSize: 13 },
  sentHint: { fontSize: 12, marginBottom: space.xs },
  hint: { ...typography.caption, marginTop: space.xs, marginBottom: space.sm },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    marginBottom: space.sm,
  },
  error: { ...typography.caption, marginBottom: space.xs },
  verifyBlock: { gap: space.sm },
  btnRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  verifiedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    padding: space.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    marginTop: space.xs,
    marginBottom: space.sm,
  },
  verifiedText: { ...typography.label },
});
