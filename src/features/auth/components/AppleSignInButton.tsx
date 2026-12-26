import * as AppleAuthentication from "expo-apple-authentication";
import React, { useEffect, useState } from "react";
import { Alert, Platform, StyleSheet, View } from "react-native";
import { useLoader } from "../../../components/brand/LoaderProvider";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { radii } from "../../../theme";
import type { AuthScreenProps } from "../../../navigation/types";
import { postAppleVerify, signInWithAppleNative } from "../api/socialAuth";
import { setLastAuthMethod } from "../lib/lastAuthMethod";
import { getTwoFactorChallenge } from "../lib/twoFactorChallenge";

type Props = {
  navigation: AuthScreenProps<"Login">["navigation"];
  onTokens: (tokens: { access_token: string; account_type: string }) => Promise<void>;
  busy: boolean;
  setBusy: (busy: boolean) => void;
};

/**
 * Apple Sign In — iOS only. Uses Apple's native button (official artwork).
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
      const { identityToken, authorizationCode, email, fullname } = await signInWithAppleNative();
      const result = await postAppleVerify({
        identity_token: identityToken,
        authorization_code: authorizationCode ?? undefined,
        email: email ?? undefined,
        fullname: fullname || undefined,
      });
      if (result.kind === "register_pending") {
        navigation.navigate("SignUp", {
          prefillEmail: result.email,
          prefillName: result.fullname || fullname || undefined,
          ssoProvider: "apple",
          appleIdentityToken: identityToken,
          appleAuthorizationCode: authorizationCode ?? undefined,
          ssoSignupToken: result.sso_signup_token,
        } as never);
        return;
      }
      await setLastAuthMethod("apple");
      await onTokens(result);
    } catch (e) {
      // Closing Apple's sheet is not a failure.
      if ((e as { code?: string }).code === "ERR_REQUEST_CANCELED") return;
      const challenge = getTwoFactorChallenge(e);
      if (challenge) {
        navigation.navigate("TwoFactorChallenge", { ...challenge, signInMethod: "apple" });
        return;
      }
      Alert.alert("Apple Sign In failed", getApiErrorMessage(e));
    } finally {
      hideLoader();
      setBusy(false);
    }
  };

  // Apple's native button renders Apple-supplied artwork (App Store Guideline 4).
  return (
    <View style={busy ? styles.disabled : undefined} pointerEvents={busy ? "none" : "auto"}>
      <AppleAuthentication.AppleAuthenticationButton
        buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE_OUTLINE}
        cornerRadius={radii.lg}
        style={styles.appleBtn}
        onPress={handleApple}
        accessibilityLabel={t("auth.continueWithApple")}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  appleBtn: { width: "100%", height: 48 },
  disabled: { opacity: 0.5 },
});
