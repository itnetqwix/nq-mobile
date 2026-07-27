import { Ionicons } from "@expo/vector-icons";
import { useMutation } from "@tanstack/react-query";
import React, { useEffect, useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { useLoader } from "../../../components/brand/LoaderProvider";
import { Button, FormField, PasswordVisibilityToggle, Stack } from "../../../components/ui";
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
import {
  getKeepOtherDevicesSignedIn,
  setKeepOtherDevicesSignedIn,
} from "../session/keepOtherDevices";
import { getRememberMe, setRememberMe } from "../session/rememberMe";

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
  const [emailError, setEmailError] = useState<string | undefined>();
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [keepOtherDevices, setKeepOtherDevices] = useState(false);
  const [rememberMe, setRememberMeState] = useState(true);

  const lastMethod = peekLastAuthMethod();

  useEffect(() => {
    void getKeepOtherDevicesSignedIn().then(setKeepOtherDevices);
    void getRememberMe().then(setRememberMeState);
  }, []);

  const onKeepOtherDevicesChange = async (value: boolean) => {
    setKeepOtherDevices(value);
    await setKeepOtherDevicesSignedIn(value);
  };

  const onRememberMeChange = async (value: boolean) => {
    setRememberMeState(value);
    await setRememberMe(value);
  };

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
      <Stack gap="md">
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
        {lastMethod ? (
          <View style={styles.lastUsedBanner}>
            <Ionicons
              name={
                lastMethod === "google"
                  ? "logo-google"
                  : lastMethod === "apple"
                  ? "logo-apple"
                  : lastMethod === "magic-link"
                  ? "link"
                  : "mail-outline"
              }
              size={16}
              color={c.brandNavy}
            />
            <Text style={styles.lastUsedText} numberOfLines={2}>
              {t(`auth.lastUsedHint.${lastMethod}`)}
            </Text>
          </View>
        ) : null}
        <FormField
          label={t("auth.email")}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          value={email}
          onChangeText={(text) => {
            setEmail(text);
            if (emailError) setEmailError(undefined);
          }}
          error={emailError}
          required
        />
        <FormField
          label={t("auth.password")}
          secureTextEntry={!showPassword}
          autoCapitalize="none"
          autoCorrect={false}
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
        <View style={[styles.keepDevicesRow, { borderColor: c.border }]}>
          <View style={styles.keepDevicesText}>
            <Text style={[styles.keepDevicesTitle, { color: c.text }]}>
              {t("auth.rememberMe", { defaultValue: "Remember me" })}
            </Text>
            <Text style={[styles.keepDevicesHint, { color: c.textMuted }]}>
              {t("auth.rememberMeHint", {
                defaultValue: "Stay signed in on this device for about a month",
              })}
            </Text>
          </View>
          <Switch
            value={rememberMe}
            onValueChange={(v) => void onRememberMeChange(v)}
            trackColor={{ false: c.neutral200, true: c.brandAccentSubtle }}
            thumbColor={rememberMe ? c.brandAccent : c.neutral100}
            accessibilityLabel={t("auth.rememberMe", {
              defaultValue: "Remember me",
            })}
          />
        </View>
        <View style={[styles.keepDevicesRow, { borderColor: c.border }]}>
          <View style={styles.keepDevicesText}>
            <Text style={[styles.keepDevicesTitle, { color: c.text }]}>
              {t("auth.keepOtherDevices", {
                defaultValue: "Keep me signed in on other devices",
              })}
            </Text>
            <Text style={[styles.keepDevicesHint, { color: c.textMuted }]}>
              {t("auth.keepOtherDevicesHint", {
                defaultValue: "Leave off to sign out phones and browsers when you sign in here",
              })}
            </Text>
          </View>
          <Switch
            value={keepOtherDevices}
            onValueChange={(v) => void onKeepOtherDevicesChange(v)}
            trackColor={{ false: c.neutral200, true: c.brandAccentSubtle }}
            thumbColor={keepOtherDevices ? c.brandAccent : c.neutral100}
            accessibilityLabel={t("auth.keepOtherDevices", {
              defaultValue: "Keep me signed in on other devices",
            })}
          />
        </View>
        <Button
          label={t("auth.signIn")}
          loading={mutation.isPending}
          onPress={() => mutation.mutate()}
          disabled={!email.trim() || !password}
          size="lg"
        />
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
          <Ionicons name="mail-outline" size={18} color={c.brandAccent} />
          <Text style={[styles.magicLinkText, { color: c.text }]}>
            {t("auth.magicLink.entryCta")}
          </Text>
          {lastMethod === "magic-link" ? (
            <View style={[styles.lastUsedPill, { backgroundColor: c.brandAccent }]}>
              <Ionicons name="checkmark-circle" size={11} color={c.brandTextOn} />
              <Text style={styles.lastUsedPillText}>{t("auth.lastUsed")}</Text>
            </View>
          ) : null}
        </Pressable>
        <SocialAuthButtons navigation={navigation} onTokens={onSocialTokens} />
      </Stack>
    </AuthScreenLayout>
    </AuthModalChrome>
  );
}

function useLoginStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      linkWrap: { marginTop: space.md, alignItems: "center" },
      link: { color: palette.brandAccent, fontSize: 15, fontWeight: "600" },
      createAccountRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        marginTop: space.md,
        paddingVertical: 8,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: palette.border,
        paddingTop: space.md,
      },
      guestRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        marginTop: space.xs,
        paddingVertical: 8,
      },
      guestText: { color: palette.textMuted, fontSize: 14 },
      guestLink: { color: palette.brandAccent, fontSize: 14, fontWeight: "700" },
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
      lastUsedText: { ...typography.bodySm, color: palette.brandNavy, fontWeight: "600", flex: 1 },
      magicLinkBtn: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        paddingVertical: space.md,
        paddingHorizontal: space.md,
        borderRadius: 12,
        borderWidth: 1,
      },
      magicLinkText: { fontSize: 15, fontWeight: "700", flex: 1 },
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
        fontWeight: "800",
        fontSize: 10,
        letterSpacing: 0.3,
      },
      keepDevicesRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        borderWidth: 1,
        borderRadius: 12,
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
      },
      keepDevicesText: { flex: 1, paddingRight: space.xs },
      keepDevicesTitle: { ...typography.bodySm, fontWeight: "600" },
      keepDevicesHint: { ...typography.caption, marginTop: 2, lineHeight: 16 },
    })
  );
}
