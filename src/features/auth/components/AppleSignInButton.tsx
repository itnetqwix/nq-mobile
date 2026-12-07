import * as AppleAuthentication from "expo-apple-authentication";
import React, { useEffect, useState } from "react";
import { Alert, Platform, Pressable, StyleSheet, Text } from "react-native";
import { useLoader } from "../../../components/brand/LoaderProvider";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { ssoBrandColors, typography } from "../../../theme";
import type { AuthScreenProps } from "../../../navigation/types";
import { postAppleVerify, signInWithAppleNative } from "../api/socialAuth";
import { setLastAuthMethod } from "../lib/lastAuthMethod";
import { socialButtonStyle } from "./socialButtonStyle";
import { Icon } from "@/components/ui";

type Props = {
  navigation: AuthScreenProps<"Login">["navigation"];
  onTokens: (tokens: { access_token: string; account_type: string }) => Promise<void>;
  busy: boolean;
  setBusy: (busy: boolean) => void;
};

/**
 * Apple Sign In — iOS only. Custom box uses Apple's white-with-outline treatment.
 */
export function AppleSignInButton({ navigation, onTokens, busy, setBusy }: Props) {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (Platform.OS !== "ios") return;
    void AppleAuthentication.isAvailableAsync().then(setAvailable);
  }, []);

  if (Platform.OS !== "ios" || !available) return null;

  return (
    <AppleSignInButtonInner
      navigation={navigation}
      onTokens={onTokens}
      busy={busy}
      setBusy={setBusy}
    />
  );
}

function AppleSignInButtonInner({ navigation, onTokens, busy, setBusy }: Props) {
  const { t } = useAppTranslation();
  const { showLoader, hideLoader } = useLoader();

  const handleApple = async () => {
    setBusy(true);
    showLoader("Signing in with Apple…");
    try {
      const { identityToken, email, fullname } = await signInWithAppleNative();
      const result = await postAppleVerify({
        identity_token: identityToken,
        email: email ?? undefined,
        fullname: fullname || undefined,
      });
      if (result.kind === "register_pending") {
        navigation.navigate("SignUp", {
          prefillEmail: result.email,
          prefillName: result.fullname || fullname || undefined,
          ssoProvider: "apple",
          appleIdentityToken: identityToken,
          ssoSignupToken: result.sso_signup_token,
        } as never);
        return;
      }
      await setLastAuthMethod("apple");
      await onTokens(result);
    } catch (e) {
      Alert.alert("Apple Sign In failed", getApiErrorMessage(e));
    } finally {
      hideLoader();
      setBusy(false);
    }
  };

  return (
    <Pressable
      style={({ pressed }) => [
        styles.socialBtn,
        { backgroundColor: ssoBrandColors.appleWhite },
        busy && styles.disabled,
        pressed && !busy && styles.pressed,
      ]}
      onPress={handleApple}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={t("auth.continueWithApple")}
    >
      <Icon name="logo-apple" size={20} color={ssoBrandColors.appleBlack} />
      <Text style={[styles.socialLabel, { color: ssoBrandColors.appleBlack }]}>
        {t("auth.continueWithApple")}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  socialBtn: socialButtonStyle,
  socialLabel: { ...typography.button },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.88 },
});
