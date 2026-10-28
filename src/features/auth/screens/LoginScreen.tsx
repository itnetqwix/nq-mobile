import { useMutation } from "@tanstack/react-query";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import Animated from "react-native-reanimated";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { useShake } from "../../../lib/motion/useShake";
import { useLoader } from "../../../components/brand/LoaderProvider";
import { Banner, Button, FormField, PasswordVisibilityToggle, Stack } from "../../../components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { useAuth } from "../context/AuthContext";
import { AuthModalChrome } from "../components/AuthModalChrome";
import { AuthScreenLayout } from "../components/AuthScreenLayout";
import { SocialAuthButtons } from "../components/SocialAuthButtons";
import { HomeBannerStrip } from "../../content/components/HomeBannerStrip";
import type { AuthScreenProps } from "../../../navigation/types";
import { promptEnableAppUnlock } from "../security/appUnlock";
import { peekLastAuthMethod, setLastAuthMethod } from "../lib/lastAuthMethod";
import { getRememberMe } from "../session/rememberMe";
import { Icon } from "@/components/ui";
import { formatLockWait, useLoginLockout } from "../hooks/useLoginLockout";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginScreen({ navigation }: AuthScreenProps<"Login">) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useLoginStyles();
  const { signIn, completeSessionFromTokens } = useAuth();
  const { showLoader, hideLoader } = useLoader();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [emailError, setEmailError] = useState<string | undefined>();
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const passwordRef = useRef<TextInput>(null);
  const lockout = useLoginLockout();

  const { style: shakeStyle, shake } = useShake();
  const lastMethod = peekLastAuthMethod();

  useEffect(() => {
    void getRememberMe().then(setRememberMe);
  }, []);

  const validate = () => {
    let ok = true;
    if (!EMAIL_RE.test(email.trim())) {
      setEmailError(t("auth.emailInvalid"));
      ok = false;
    } else setEmailError(undefined);
    if (!password) {
      setPasswordError(t("auth.passwordRequired"));
      ok = false;
    } else setPasswordError(undefined);
    if (!ok) shake();
    return ok;
  };

  const mutation = useMutation({
    mutationFn: async () => {
      if (!validate()) throw new Error("validation");
      showLoader(t("auth.signingIn"));
      await signIn(email.trim(), password, rememberMe);
      await setLastAuthMethod("password");
      // Hide loader before the app-unlock prompt so the dashboard is
      // immediately interactive after sign-in (not blocked by the overlay).
      hideLoader();
      await promptEnableAppUnlock();
    },
    onSuccess: () => {
      const parent = navigation.getParent();
      if (parent?.canGoBack()) {
        parent.goBack();
      }
    },
    onError: (err) => {
      if ((err as Error).message === "validation") return;
      const enriched = err as Error & {
        accountState?: string | null;
        wakeUpRequired?: boolean;
        pendingDeletion?: boolean;
      };
      if (enriched.wakeUpRequired || enriched.accountState === "hibernated") {
        navigation.navigate("WakeUp", { contact: email.trim() });

        return;
      }
      shake();
      // Lockout state is shown inline (banner + disabled button), not in an alert.
      if (lockout.handleError(err)) return;
      Alert.alert(
        t("auth.signInFailed"),
        getApiErrorMessage(err, t("auth.signInFailedBody"))
      );
    },
    onSettled: () => hideLoader(),
  });

  const onSocialTokens = useMemo(
    () => async (tokens: { access_token: string; account_type: string }) => {
      showLoader(t("auth.signingIn"));
      try {
        await completeSessionFromTokens(tokens);
        await promptEnableAppUnlock();
      } finally {
        hideLoader();
      }
    },
    [completeSessionFromTokens, showLoader, hideLoader, t]
  );

  return (
    <AuthModalChrome>
    <AuthScreenLayout
      title={t("auth.welcomeBack")}
      subtitle={t("auth.signInSubtitle")}
      footer={
        <>
          <Pressable
            onPress={() => navigation.navigate("ForgotPassword")}
            style={styles.linkWrap}
            accessibilityRole="link"
          >
            <Text style={styles.link}>{t("auth.forgotPassword")}</Text>
          </Pressable>
          {/* Create Account CTA */}
          <View style={styles.createAccountRow}>
            <Text style={styles.guestText}>{t("auth.dontHaveAccount", { defaultValue: "Don't have an account?" })}</Text>
            <Pressable
              onPress={() => navigation.navigate("SignUp")}
              accessibilityRole="button"
            >
              <Text style={styles.guestLink}>{t("auth.createAccount")}</Text>
            </Pressable>
          </View>
        </>
      }
    >
      <Animated.View style={shakeStyle}>
      <Stack gap="sm">
        <HomeBannerStrip
          onDeepLink={(url) => {
            try {
              if (url.includes("wake-up")) {
                navigation.navigate("WakeUp" as never);
              }
            } catch {
              /* ignore — banners often link out */
            }
          }}
        />
        <FadeInView index={3}>
        <FormField
          label={t("auth.email")}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="username"
          autoComplete="email"
          returnKeyType="next"
          blurOnSubmit={false}
          onSubmitEditing={() => passwordRef.current?.focus()}
          clearable
          value={email}
          onChangeText={(text) => {
            setEmail(text);
            if (emailError) setEmailError(undefined);
          }}
          error={emailError}
          required
        />
        </FadeInView>
        <FadeInView index={4}>
        <FormField
          ref={passwordRef}
          label={t("auth.password")}
          secureTextEntry={!showPassword}
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="password"
          autoComplete="current-password"
          returnKeyType="go"
          onSubmitEditing={() => {
            if (email.trim() && password && !mutation.isPending) mutation.mutate();
          }}
          value={password}
          onChangeText={(text) => {
            setPassword(text);
            if (passwordError) setPasswordError(undefined);
          }}
          error={passwordError}
          required
          trailing={
            <PasswordVisibilityToggle
              visible={showPassword}
              onToggle={() => setShowPassword((v) => !v)}
            />
          }
        />
        </FadeInView>
        <View style={styles.rememberRow}>
          <Switch
            value={rememberMe}
            onValueChange={setRememberMe}
            trackColor={{ false: c.neutral200, true: c.brandAccentSubtle }}
            thumbColor={rememberMe ? c.brandAccent : c.neutral100}
            accessibilityLabel={t("auth.rememberMe")}
          />
          <Pressable
            style={styles.rememberCopy}
            onPress={() => setRememberMe((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={t("auth.rememberMe")}
            accessibilityHint={t("auth.rememberMeHint")}
          >
            <Text style={styles.rememberLabel}>{t("auth.rememberMe")}</Text>
          </Pressable>
        </View>
        {lockout.locked ? (
          <Banner
            tone="danger"
            title={t("auth.lockedTitle")}
            description={t("auth.lockedBody", { wait: formatLockWait(lockout.remaining) })}
          />
        ) : lockout.attemptsLeft !== null && lockout.attemptsLeft <= 2 ? (
          <Banner
            tone="warning"
            title={t("auth.attemptsLeft", { count: lockout.attemptsLeft })}
          />
        ) : null}
        <FadeInView index={6}>
        <Button
          label={
            lockout.locked
              ? t("auth.lockedCta", { wait: formatLockWait(lockout.remaining) })
              : t("auth.signIn")
          }
          loading={mutation.isPending}
          onPress={() => mutation.mutate()}
          disabled={!email.trim() || !password || lockout.locked}
          size="lg"
        />
        </FadeInView>
        <Pressable
          onPress={() =>
            navigation.navigate("MagicLinkRequest", {
              prefillEmail: email.trim() || undefined,
            })
          }
          style={({ pressed }) => [
            styles.magicLinkBtn,
            {
              borderColor: lastMethod === "magic-link" ? c.brandAccent : c.border,
              backgroundColor: c.surfaceElevated,
            },
            pressed && { opacity: 0.85 },
          ]}
          accessibilityRole="button"
          accessibilityLabel={t("auth.magicLink.entryCta")}
        >
          <Icon name="mail-outline" size={18} color={c.brandAccent} />
          <Text style={[styles.magicLinkText, { color: c.text }]}>
            {t("auth.magicLink.entryCta")}
          </Text>
          {lastMethod === "magic-link" ? (
            <View style={[styles.lastUsedPill, { backgroundColor: c.brandAccent }]}>
              <Icon name="checkmark-circle" size={11} color={c.brandTextOn} />
              <Text style={styles.lastUsedPillText}>{t("auth.lastUsed")}</Text>
            </View>
          ) : null}
        </Pressable>
        <FadeInView index={9}><SocialAuthButtons navigation={navigation} onTokens={onSocialTokens} /></FadeInView>
      </Stack>
      </Animated.View>
    </AuthScreenLayout>
    </AuthModalChrome>
  );
}

function useLoginStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      linkWrap: { marginTop: space.sm, alignItems: "center" },
      link: { color: palette.brandAccent, ...typography.subtitle },
      createAccountRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        marginTop: space.sm,
        paddingVertical: 4,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: palette.border,
        paddingTop: space.sm,
      },
      guestRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        marginTop: space.xs,
        paddingVertical: 8,
      },
      guestText: { ...typography.bodyMd, color: palette.textMuted },
      guestLink: { color: palette.brandAccent, ...typography.bodyMdStrong },
      rememberRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        minHeight: 32,
      },
      rememberCopy: { flex: 1 },
      rememberLabel: { ...typography.label, color: palette.text },
      rememberHint: { ...typography.caption, color: palette.textMuted },
      lastUsedBanner: {
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        backgroundColor: palette.brandAccentSubtle,
        borderColor: palette.brandAccent,
        borderWidth: 1,
        borderRadius: 12,
        paddingHorizontal: space.md,
        paddingVertical: 10,
        marginBottom: space.sm,
      },
      lastUsedText: { ...typography.label, color: palette.brandNavy, flex: 1 },
      magicLinkBtn: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        paddingVertical: space.sm,
        paddingHorizontal: space.md,
        borderRadius: 16,
        borderWidth: 1,
      },
      magicLinkText: { ...typography.button, flex: 1 },
      lastUsedPill: {
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 999,
      },
      lastUsedPillText: {
        color: palette.brandTextOn,
        ...typography.micro,
        letterSpacing: 0.3,
      },
    })
  );
}
