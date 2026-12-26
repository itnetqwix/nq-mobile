import { useMutation } from "@tanstack/react-query";
import React, { useState } from "react";
import { Alert, Pressable, StyleSheet, Text } from "react-native";
import { useLoader } from "../../../components/brand/LoaderProvider";
import { Button, FormField, Stack } from "../../../components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { space, typography, useThemeColors } from "../../../theme";
import type { AuthScreenProps } from "../../../navigation/types";
import { postTwoFactorChallenge } from "../api/twoFactorApi";
import { AuthModalChrome } from "../components/AuthModalChrome";
import { AuthScreenLayout } from "../components/AuthScreenLayout";
import { useAuth } from "../context/AuthContext";
import { setLastAuthMethod } from "../lib/lastAuthMethod";
import { promptEnableAppUnlock } from "../security/appUnlock";

/** Second step for accounts with two-factor on: authenticator or recovery code. */
export function TwoFactorChallengeScreen({
  navigation,
  route,
}: AuthScreenProps<"TwoFactorChallenge">) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const { completeSessionFromTokens } = useAuth();
  const { showLoader, hideLoader } = useLoader();
  const [code, setCode] = useState("");
  const { challengeToken, rememberMe, signInMethod } = route.params;

  const mutation = useMutation({
    mutationFn: async () => {
      showLoader(t("auth.signingIn"));
      const tokens = await postTwoFactorChallenge({ challengeToken, code });
      await completeSessionFromTokens({ ...tokens, rememberMe });
      await setLastAuthMethod(signInMethod);
      hideLoader();
      await promptEnableAppUnlock();
    },
    onError: (err) =>
      Alert.alert(
        t("auth.twoFactorChallenge.failedTitle"),
        getApiErrorMessage(err, t("auth.twoFactorChallenge.failedBody"))
      ),
    onSettled: () => hideLoader(),
  });

  const submit = () => {
    if (code.trim() && !mutation.isPending) mutation.mutate();
  };

  return (
    <AuthModalChrome>
      <AuthScreenLayout
        title={t("auth.twoFactorChallenge.title")}
        subtitle={t("auth.twoFactorChallenge.subtitle")}
        footer={
          <Pressable
            onPress={() => navigation.navigate("Login")}
            style={styles.linkWrap}
            accessibilityRole="link"
          >
            <Text style={[styles.link, { color: c.brandAccent }]}>{t("auth.backToSignIn")}</Text>
          </Pressable>
        }
      >
        <Stack gap="md">
          <FormField
            testID="two-factor-code"
            label={t("auth.twoFactorChallenge.codeLabel")}
            value={code}
            onChangeText={setCode}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            returnKeyType="go"
            onSubmitEditing={submit}
            autoFocus
          />
          <Button
            label={t("auth.twoFactorChallenge.verify")}
            loading={mutation.isPending}
            disabled={!code.trim()}
            onPress={submit}
            size="lg"
          />
        </Stack>
      </AuthScreenLayout>
    </AuthModalChrome>
  );
}

const styles = StyleSheet.create({
  linkWrap: { marginTop: space.md, alignItems: "center" },
  link: { ...typography.subtitle },
});
