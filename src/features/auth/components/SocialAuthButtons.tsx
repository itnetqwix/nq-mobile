import React, { useEffect, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import * as AppleAuthentication from "expo-apple-authentication";
import { useAppTranslation } from "../../../i18n/useAppTranslation";
import { space, typography, useThemedStyles } from "../../../theme";
import { isGoogleConfiguredForPlatform } from "../api/socialAuth";
import { peekLastAuthMethod } from "../lib/lastAuthMethod";
import { GoogleSignInButton } from "./GoogleSignInButton";
import { AppleSignInButton } from "./AppleSignInButton";
import type { AuthScreenProps } from "../../../navigation/types";

type Props = {
  navigation: AuthScreenProps<"Login">["navigation"];
  onTokens: (tokens: { access_token: string; account_type: string }) => Promise<void>;
  mode?: "login" | "signup";
};

/**
 * Social sign-in row — Google (all platforms) + Apple (iOS only).
 */
export function SocialAuthButtons({ navigation, onTokens, mode = "login" }: Props) {
  const { t } = useAppTranslation();
  const styles = useSocialAuthStyles();
  const [busy, setBusy] = useState(false);
  const [appleAvailable, setAppleAvailable] = useState(false);

  useEffect(() => {
    if (Platform.OS !== "ios") return;
    void AppleAuthentication.isAvailableAsync().then(setAppleAvailable);
  }, []);

  const hasGoogle = isGoogleConfiguredForPlatform();
  const hasApple = Platform.OS === "ios" && appleAvailable;

  if (!hasGoogle && !hasApple) {
    return null;
  }

  const lastMethod = peekLastAuthMethod();

  return (
    <View style={styles.wrap}>
      <View style={styles.dividerRow}>
        <View style={styles.line} />
        <Text style={styles.or}>
          {t("auth.orContinueWith", { defaultValue: "or continue with" })}
        </Text>
        <View style={styles.line} />
      </View>

      <View style={styles.providerRow}>
        {hasGoogle ? (
          <View style={styles.providerSlot}>
            <GoogleSignInButton
              navigation={navigation}
              onTokens={onTokens}
              busy={busy}
              setBusy={setBusy}
              mode={mode}
            />
            {lastMethod === "google" ? <LastUsedBadge label={t("auth.lastUsed")} /> : null}
          </View>
        ) : null}
        {hasApple ? (
          <View style={styles.providerSlot}>
            <AppleSignInButton
              navigation={navigation}
              onTokens={onTokens}
              busy={busy}
              setBusy={setBusy}
            />
            {lastMethod === "apple" ? <LastUsedBadge label={t("auth.lastUsed")} /> : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

function LastUsedBadge({ label }: { label: string }) {
  const styles = useSocialAuthStyles();
  return (
    <View style={styles.lastUsedPill}>
      <Text style={styles.lastUsedText}>{label}</Text>
    </View>
  );
}

function useSocialAuthStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      wrap: { marginTop: space.md },
      dividerRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginBottom: space.md,
      },
      line: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: palette.border },
      or: { ...typography.caption, fontWeight: "600", color: palette.textMuted },
      providerRow: { flexDirection: "row", gap: space.sm },
      providerSlot: { flex: 1, gap: 6, alignItems: "stretch" },
      lastUsedPill: {
        alignSelf: "center",
        paddingHorizontal: 10,
        paddingVertical: 3,
        borderRadius: 999,
        backgroundColor: palette.brandAccent,
      },
      lastUsedText: {
        color: palette.brandTextOn,
        fontWeight: "800",
        fontSize: 10,
        letterSpacing: 0.4,
      },
    })
  );
}
