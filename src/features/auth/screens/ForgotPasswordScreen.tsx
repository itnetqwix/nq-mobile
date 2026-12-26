import { useMutation } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { NetqwixLogo } from "../../../components/brand/NetqwixLogo";
import { Button, FormField, Icon, ScreenContainer, Stack } from "../../../components/ui";
import { haptics } from "../../../lib/haptics";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { postForgotPassword } from "../api/authApi";
import type { AuthScreenProps } from "../../../navigation/types";

export function ForgotPasswordScreen({ navigation }: AuthScreenProps<"ForgotPassword">) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const mutation = useMutation({
    mutationFn: () => postForgotPassword(email.trim()),
    onSuccess: () => {
      haptics.success();
      setSent(true);
      setCooldown(30);
    },
    onError: (err) => {
      haptics.error();
      Alert.alert(t("auth.requestFailed"), getApiErrorMessage(err));
    },
  });

  if (sent) {
    return (
      <ScreenContainer scroll applyTopInset padding="lg" background={c.background}>
        <View style={styles.brand}>
          <NetqwixLogo variant="wordmark" fullWidth maxWidth={400} height={120} />
        </View>
        <FadeInView index={1}>
          <View style={styles.sentWrap}>
            <View style={[styles.sentBadge, { backgroundColor: c.brandSubtle }]}>
              <Icon name="mail-outline" size={36} color={c.brandAccent} />
            </View>
            <Text style={[typography.titleLg, { color: c.text, textAlign: "center" }]}>
              {t("auth.checkEmailTitle")}
            </Text>
            <Text style={[typography.bodyMd, { color: c.textMuted, textAlign: "center" }]}>
              {t("auth.resetEmailSentBody")}
            </Text>
            <Text style={[typography.label, { color: c.text }]}>{email.trim()}</Text>
          </View>
        </FadeInView>
        <Stack gap="sm">
          <Button
            testID="forgot-sent-back"
            label={t("auth.backToSignIn", { defaultValue: "Back to sign in" })}
            size="lg"
            onPress={() => navigation.navigate("Login")}
          />
          <Button
            variant="ghost"
            label={
              cooldown > 0
                ? t("auth.resendIn", { defaultValue: "Resend in {{s}}s", s: cooldown })
                : t("auth.resendEmail", { defaultValue: "Resend email" })
            }
            loading={mutation.isPending}
            disabled={cooldown > 0}
            onPress={() => mutation.mutate()}
          />
          <Button
            variant="link"
            label={t("auth.useDifferentEmail", { defaultValue: "Use a different email" })}
            onPress={() => setSent(false)}
          />
        </Stack>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scroll dismissKeyboardOnTap applyTopInset padding="lg" background={c.background}>
      <View style={styles.brand}>
        <NetqwixLogo variant="wordmark" fullWidth maxWidth={400} height={120} />
      </View>
      <Text style={[typography.titleLg, { color: c.text, marginTop: space.md }]}>
        {t("auth.resetPassword")}
      </Text>
      <Text style={[typography.bodyMd, { color: c.textMuted, marginBottom: space.lg }]}>
        {t("auth.resetPasswordSubtitle")}
      </Text>

      <Stack gap="md">
        <FormField
          testID="forgot-email"
          label={t("auth.email")}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="username"
          autoComplete="email"
          returnKeyType="send"
          onSubmitEditing={() => {
            if (email.trim() && !mutation.isPending) mutation.mutate();
          }}
          clearable
          value={email}
          onChangeText={setEmail}
          required
        />
        <Button
          testID="forgot-submit"
          label={t("auth.sendResetLink")}
          loading={mutation.isPending}
          disabled={!email.trim()}
          onPress={() => mutation.mutate()}
          size="lg"
        />
        {/* The auth stack hides its header, so this is the way back. */}
        <Button
          testID="forgot-back"
          variant="link"
          label={t("auth.backToSignIn", { defaultValue: "Back to sign in" })}
          onPress={() => navigation.navigate("Login")}
        />
      </Stack>
    </ScreenContainer>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      brand: {
        alignItems: "center",
        width: "100%",
        backgroundColor: palette.drawerHeader,
        borderRadius: 12,
        paddingVertical: space.sm,
        marginTop: space.lg,
      },
      sentWrap: {
        alignItems: "center",
        gap: space.sm,
        marginVertical: space.xl,
      },
      sentBadge: {
        width: 80,
        height: 80,
        borderRadius: 40,
        alignItems: "center",
        justifyContent: "center",
        marginBottom: space.sm,
      },
    })
  );
}
