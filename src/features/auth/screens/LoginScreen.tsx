import { useMutation } from "@tanstack/react-query";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View, type TextInputInstance } from "react-native";
import Animated from "react-native-reanimated";
import { useShake } from "../../../lib/motion/useShake";
import { useLoader } from "../../../components/brand/LoaderProvider";
import { Banner, Button, FormField, PasswordVisibilityToggle } from "../../../components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { useAuth } from "../context/AuthContext";
import { AuthModalChrome } from "../components/AuthModalChrome";
import { AuthScreenLayout } from "../components/AuthScreenLayout";
import { LastUsedBadge, SocialAuthButtons, socialButtonStyle } from "../components/SocialAuthButtons";
import { HomeBannerStrip } from "../../content/components/HomeBannerStrip";
import type { AuthScreenProps } from "../../../navigation/types";
import { promptEnableAppUnlock } from "../security/appUnlock";
import { peekLastAuthMethod, setLastAuthMethod } from "../lib/lastAuthMethod";
import { getRememberMe } from "../session/rememberMe";
import { Icon } from "@/components/ui";
import { formatLockWait, useLoginLockout } from "../hooks/useLoginLockout";
import { getTwoFactorChallenge } from "../lib/twoFactorChallenge";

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
  const passwordRef = useRef<TextInputInstance>(null);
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
      const challenge = getTwoFactorChallenge(err);
      if (challenge) {
        navigation.navigate("TwoFactorChallenge", { ...challenge, signInMethod: "password" });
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

  // Auth is a modal over guest browsing; offer a way out whenever there is something behind it.
  const parent = navigation.getParent();
  const onClose = parent?.canGoBack() ? () => parent.goBack() : undefined;

  const submit = () => {
    if (!mutation.isPending && !lockout.locked) mutation.mutate();
  };

  return (
    <AuthModalChrome>
      <AuthScreenLayout
        title={t("auth.welcomeBack")}
        subtitle={t("auth.signInSubtitle")}
        onClose={onClose}
        footer={
          <View style={styles.footer}>
            <View style={styles.createAccountRow}>
              <Text style={styles.footerText}>
                {t("auth.dontHaveAccount", { defaultValue: "Don't have an account?" })}
              </Text>
              <Pressable
                testID="login-create-account"
                onPress={() => navigation.navigate("SignUp")}
                accessibilityRole="button"
                hitSlop={12}
              >
                <Text style={styles.footerLink}>{t("auth.createAccount")}</Text>
              </Pressable>
            </View>
            <View style={styles.legalRow}>
              <Pressable
                onPress={() => navigation.navigate("LegalDocument", { slug: "terms" })}
                accessibilityRole="link"
                hitSlop={10}
              >
                <Text style={styles.legalLink}>{t("auth.termsConditions")}</Text>
              </Pressable>
              <Text style={styles.legalLink}>·</Text>
              <Pressable
                onPress={() => navigation.navigate("LegalDocument", { slug: "privacy" })}
                accessibilityRole="link"
                hitSlop={10}
              >
                <Text style={styles.legalLink}>{t("auth.privacyPolicy")}</Text>
              </Pressable>
            </View>
          </View>
        }
      >
        <View style={styles.banner}>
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
        </View>

        <Animated.View style={shakeStyle}>
          <View style={styles.fields}>
            <FormField
              testID="login-email"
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
              inputStyle={styles.input}
            />
            <FormField
              ref={passwordRef}
              testID="login-password"
              label={t("auth.password")}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="password"
              autoComplete="current-password"
              returnKeyType="go"
              onSubmitEditing={submit}
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                if (passwordError) setPasswordError(undefined);
              }}
              error={passwordError}
              inputStyle={styles.input}
              trailing={
                <PasswordVisibilityToggle
                  visible={showPassword}
                  onToggle={() => setShowPassword((v) => !v)}
                />
              }
            />
          </View>

          <View style={styles.optionsRow}>
            <Pressable
              style={styles.remember}
              onPress={() => setRememberMe((v) => !v)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: rememberMe }}
              accessibilityLabel={t("auth.rememberMe")}
              accessibilityHint={t("auth.rememberMeHint")}
              hitSlop={8}
            >
              <View style={[styles.checkbox, rememberMe && styles.checkboxOn]}>
                {rememberMe ? <Icon name="checkmark" size={14} color={c.brandTextOn} /> : null}
              </View>
              <Text style={styles.rememberLabel}>{t("auth.rememberMe")}</Text>
            </Pressable>
            <Pressable
              testID="login-forgot"
              onPress={() => navigation.navigate("ForgotPassword")}
              accessibilityRole="link"
              hitSlop={12}
            >
              <Text style={styles.forgot}>{t("auth.forgotPassword")}</Text>
            </Pressable>
          </View>

          {lockout.locked ? (
            <View style={styles.notice}>
              <Banner
                tone="danger"
                title={t("auth.lockedTitle")}
                description={t("auth.lockedBody", { wait: formatLockWait(lockout.remaining) })}
              />
            </View>
          ) : lockout.attemptsLeft !== null && lockout.attemptsLeft <= 2 ? (
            <View style={styles.notice}>
              <Banner tone="warning" title={t("auth.attemptsLeft", { count: lockout.attemptsLeft })} />
            </View>
          ) : null}

          {/* Stays enabled with empty fields: pressing it says what is missing, inline. */}
          <Button
            testID="login-submit"
            label={
              lockout.locked
                ? t("auth.lockedCta", { wait: formatLockWait(lockout.remaining) })
                : t("auth.signIn")
            }
            loading={mutation.isPending}
            onPress={submit}
            disabled={lockout.locked}
            size="lg"
          />
        </Animated.View>

        <SocialAuthButtons navigation={navigation} onTokens={onSocialTokens}>
          <View>
            <Pressable
              testID="login-magic-link"
              onPress={() =>
                navigation.navigate("MagicLinkRequest", {
                  prefillEmail: email.trim() || undefined,
                })
              }
              style={({ pressed }) => [
                socialButtonStyle,
                styles.magicLinkBtn,
                pressed && { opacity: 0.85 },
              ]}
              accessibilityRole="button"
              accessibilityLabel={t("auth.magicLink.entryCta")}
            >
              <Icon name="mail-outline" size={20} color={c.text} />
              <Text style={styles.magicLinkText}>{t("auth.magicLink.entryCta")}</Text>
            </Pressable>
            {lastMethod === "magic-link" ? <LastUsedBadge label={t("auth.lastUsed")} /> : null}
          </View>
        </SocialAuthButtons>
      </AuthScreenLayout>
    </AuthModalChrome>
  );
}

function useLoginStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      // The banner strip brings its own side padding; cancel it so it lines up with the fields.
      banner: { marginHorizontal: -space.md },
      fields: { gap: space.smd },
      input: { height: 48, paddingVertical: 0, fontSize: typography.bodyLg.fontSize, paddingHorizontal: space.xs },
      optionsRow: {
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: space.sm,
        marginTop: space.md,
        marginBottom: space.md,
      },
      remember: { flexDirection: "row", alignItems: "center", gap: space.sm },
      checkbox: {
        width: 20,
        height: 20,
        borderRadius: 6,
        borderWidth: 1.5,
        borderColor: palette.textMuted,
        alignItems: "center",
        justifyContent: "center",
      },
      checkboxOn: { backgroundColor: palette.brand, borderColor: palette.brand },
      rememberLabel: { ...typography.label, color: palette.text },
      forgot: { ...typography.label, color: palette.brandAccent },
      notice: { marginBottom: space.md },
      magicLinkBtn: { backgroundColor: palette.surfaceElevated, borderRadius: radii.lg },
      magicLinkText: { ...typography.button, color: palette.text },
      footer: { alignItems: "center", gap: space.smd },
      createAccountRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6 },
      footerText: { ...typography.bodyMd, color: palette.textMuted },
      footerLink: { ...typography.bodyMdStrong, color: palette.brandAccent },
      legalRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: space.sm },
      legalLink: { ...typography.caption, color: palette.textMuted },
    })
  );
}
