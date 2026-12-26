import React, { useEffect, useRef } from "react";
import { Alert, Image, Pressable, StyleSheet, Text } from "react-native";
import { useLoader } from "../../../components/brand/LoaderProvider";
import { brandImages } from "../../../constants/images";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { emailFromIdToken, nameFromIdToken, pictureFromIdToken } from "../../../lib/jwt/decodeJwtPayload";
import { ssoBrandColors, typography } from "../../../theme";
import type { AuthScreenProps } from "../../../navigation/types";
import { isGoogleConfiguredForPlatform, postGoogleVerify, useGoogleAuthRequest } from "../api/socialAuth";
import { setLastAuthMethod } from "../lib/lastAuthMethod";
import { getTwoFactorChallenge } from "../lib/twoFactorChallenge";
import { socialButtonStyle } from "./socialButtonStyle";

type Props = {
  navigation: AuthScreenProps<"Login">["navigation"];
  onTokens: (tokens: { access_token: string; account_type: string }) => Promise<void>;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  mode?: "login" | "signup";
};

/**
 * Google slot in the social row. Hook only runs when platform has a client ID.
 */
export function GoogleSignInButton({ navigation, onTokens, busy, setBusy, mode = "login" }: Props) {
  const { showLoader, hideLoader } = useLoader();

  if (!isGoogleConfiguredForPlatform()) {
    return <GooglePlaceholder busy={busy} />;
  }

  return (
    <GoogleSignInButtonInner
      navigation={navigation}
      onTokens={onTokens}
      busy={busy}
      setBusy={setBusy}
      mode={mode}
      showLoader={showLoader}
      hideLoader={hideLoader}
    />
  );
}

function GooglePlaceholder({ busy }: { busy: boolean }) {
  const { t } = useAppTranslation();
  return (
    <Pressable
      style={({ pressed }) => [
        styles.socialBtn,
        busy && styles.disabled,
        pressed && !busy && styles.pressed,
      ]}
      disabled={busy}
      onPress={() =>
        Alert.alert(
          "Google Sign In",
          "Add EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID (or use your web client ID in .env) and restart the app."
        )
      }
      accessibilityRole="button"
      accessibilityLabel={t("auth.continueWithGoogle")}
    >
      <Image source={brandImages.googleG} style={styles.googleMark} resizeMode="contain" />
      <Text style={styles.socialLabel}>{t("auth.continueWithGoogle")}</Text>
    </Pressable>
  );
}

function GoogleSignInButtonInner({
  navigation,
  onTokens,
  busy,
  setBusy,
  mode: _mode,
  showLoader,
  hideLoader,
}: Props & {
  showLoader: (msg: string) => void;
  hideLoader: () => void;
}) {
  const { t } = useAppTranslation();
  const [request, response, promptGoogle] = useGoogleAuthRequest();

  // A new `onTokens` from the parent must not replay a response that was already handled.
  const handled = useRef<unknown>(null);

  useEffect(() => {
    if (!response || handled.current === response) return;
    if (response.type !== "success" && response.type !== "error") return;
    handled.current = response;
    const idToken =
      response.type === "success"
        ? response.authentication?.idToken || response.params?.id_token
        : undefined;
    if (!idToken) {
      Alert.alert(
        "Google Sign In failed",
        t("auth.googleSignInIncomplete", {
          defaultValue: "Google did not complete the sign-in. Please try again.",
        })
      );
      return;
    }
    void (async () => {
      setBusy(true);
      showLoader("Signing in with Google…");
      try {
        const resolvedEmail = emailFromIdToken(idToken);
        if (!resolvedEmail) {
          Alert.alert(
            "Google Sign In",
            "We could not read your email from Google. Please sign in with email and password."
          );
          return;
        }
        const result = await postGoogleVerify({
          email: resolvedEmail,
          id_token: idToken,
        });
        if (result.kind === "register_pending") {
          navigation.navigate("SignUp", {
            prefillEmail: result.email,
            prefillName: result.fullname || nameFromIdToken(idToken) || undefined,
            prefillPicture: result.picture || pictureFromIdToken(idToken) || undefined,
            ssoProvider: "google",
            isGoogleRegister: true,
            googleIdToken: idToken,
            ssoSignupToken: result.sso_signup_token,
          } as never);
          return;
        }
        await setLastAuthMethod("google");
        await onTokens(result);
      } catch (e) {
        const challenge = getTwoFactorChallenge(e);
        if (challenge) {
          navigation.navigate("TwoFactorChallenge", { ...challenge, signInMethod: "google" });
          return;
        }
        Alert.alert("Google Sign In failed", getApiErrorMessage(e));
      } finally {
        hideLoader();
        setBusy(false);
      }
    })();
  }, [response, navigation, onTokens, showLoader, hideLoader, setBusy, t]);

  const handleGoogle = async () => {
    if (!request) {
      Alert.alert("Google Sign In", "Google sign-in is still loading. Try again in a moment.");
      return;
    }
    await promptGoogle();
  };

  return (
    <Pressable
      style={({ pressed }) => [
        styles.socialBtn,
        (busy || !request) && styles.disabled,
        pressed && !busy && styles.pressed,
      ]}
      onPress={handleGoogle}
      disabled={busy || !request}
      accessibilityRole="button"
      accessibilityLabel={t("auth.continueWithGoogle")}
    >
      <Image source={brandImages.googleG} style={styles.googleMark} resizeMode="contain" />
      <Text style={styles.socialLabel}>{t("auth.continueWithGoogle")}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  socialBtn: { ...socialButtonStyle, backgroundColor: ssoBrandColors.googleBg },
  googleMark: { width: 20, height: 20 },
  socialLabel: {
    ...typography.button,
    color: ssoBrandColors.googleText,
  },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.88 },
});
