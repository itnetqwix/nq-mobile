import React, { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Button, Icon } from "../../components/ui";
import { PRIVACY_POLICY_URL } from "../../constants/legalUrls";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";
import { useAuth } from "../auth/context/AuthContext";
import {
  AI_PROVIDER_NAME,
  grantAiConsent,
  registerAiConsentPresenter,
  setAiConsentUser,
} from "./aiConsent";

/**
 * Mounts the AI data-sharing consent modal (Apple 5.1.2(i)) and keeps the consent
 * store scoped to the signed-in user. Callers go through `ensureAiConsent()`.
 */
export function AiConsentProvider({ children }: { children: React.ReactNode }) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const { user, status } = useAuth();
  const userId =
    status === "signedIn" && user && (user as { _id?: unknown })._id
      ? String((user as { _id?: unknown })._id)
      : null;
  const [visible, setVisible] = useState(false);
  const resolverRef = useRef<((ok: boolean) => void) | null>(null);

  useEffect(() => {
    setAiConsentUser(userId);
  }, [userId]);

  const settle = useCallback((ok: boolean) => {
    setVisible(false);
    const resolve = resolverRef.current;
    resolverRef.current = null;
    resolve?.(ok);
  }, []);

  useEffect(() => {
    registerAiConsentPresenter(
      () =>
        new Promise<boolean>((resolve) => {
          // A new request while one is open replaces nothing: callers share one prompt.
          resolverRef.current = resolve;
          setVisible(true);
        })
    );
    return () => {
      registerAiConsentPresenter(null);
      resolverRef.current?.(false);
      resolverRef.current = null;
    };
  }, []);

  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      backdrop: {
        flex: 1,
        backgroundColor: "rgba(0,0,0,0.5)",
        justifyContent: "center",
        padding: space.lg,
      },
      card: {
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.xl,
        padding: space.lg,
        maxHeight: "88%",
      },
      iconWrap: {
        width: 44,
        height: 44,
        borderRadius: radii.lg,
        backgroundColor: palette.brandAccentSubtle,
        alignItems: "center",
        justifyContent: "center",
        marginBottom: space.sm,
      },
      bulletRow: { flexDirection: "row", gap: space.sm, marginTop: space.sm },
      actions: { gap: space.sm, marginTop: space.lg },
    })
  );

  const bullets = [
    t("aiConsent.dataMessages", {
      defaultValue:
        "What you type to Zizzy, and audio you record for voice input or voice search (sent as audio and turned into text).",
    }),
    t("aiConsent.dataVoiceMessages", {
      defaultValue:
        "Chat voice messages you choose to transcribe, and lesson audio recordings when both people agree to a lesson transcript.",
    }),
    t("aiConsent.dataProfile", {
      defaultValue:
        "Content from your NetQwix account that an AI feature needs: your name, profile bio, lesson details and notes, availability, reviews you received, and clip details.",
    }),
    t("aiConsent.dataUse", {
      defaultValue:
        "{{provider}} uses this only to produce the answer, transcript or suggestion you asked for. It is not used to advertise to you.",
      provider: AI_PROVIDER_NAME,
    }),
  ];

  return (
    <>
      {children}
      <Modal
        visible={visible}
        transparent
        animationType="fade"
        onRequestClose={() => settle(false)}
      >
        <View style={styles.backdrop}>
          <View style={styles.card} accessibilityViewIsModal>
            <ScrollView bounces={false}>
              <View style={styles.iconWrap}>
                <Icon name="sparkles" size={22} color={c.brandAccent} />
              </View>
              <Text style={[typography.titleMd, { color: c.brandNavy }]}>
                {t("aiConsent.title", {
                  defaultValue: "Share your data with {{provider}}?",
                  provider: AI_PROVIDER_NAME,
                })}
              </Text>
              <Text style={[typography.bodySm, { color: c.textMuted, marginTop: space.sm }]}>
                {t("aiConsent.intro", {
                  defaultValue:
                    "NetQwix's AI features (the Zizzy assistant, voice input and voice search, voice-message and lesson transcripts, bio suggestions, lesson summaries, review insights, smart scheduling and clip tagging) are powered by {{provider}}, a third-party AI provider. To answer you, we send the following to {{provider}}:",
                  provider: AI_PROVIDER_NAME,
                })}
              </Text>
              {bullets.map((b) => (
                <View key={b} style={styles.bulletRow}>
                  <Text style={[typography.bodySm, { color: c.text }]}>•</Text>
                  <Text style={[typography.bodySm, { color: c.text, flex: 1 }]}>{b}</Text>
                </View>
              ))}
              <Text style={[typography.bodySm, { color: c.textMuted, marginTop: space.md }]}>
                {t("aiConsent.footer", {
                  defaultValue:
                    "Nothing is sent unless you use an AI feature. AI replies can be wrong, so check anything important. You can turn this off any time in Settings → Privacy.",
                })}
              </Text>
              <Text
                style={[typography.bodySm, { color: c.brandNavy, marginTop: space.sm, textDecorationLine: "underline" }]}
                accessibilityRole="link"
                onPress={() => void Linking.openURL(PRIVACY_POLICY_URL).catch(() => undefined)}
              >
                {t("aiConsent.privacyLink", { defaultValue: "Read our Privacy Policy" })}
              </Text>
            </ScrollView>
            <View style={styles.actions}>
              <Button
                label={t("aiConsent.allow", { defaultValue: "Allow" })}
                onPress={() => {
                  grantAiConsent();
                  settle(true);
                }}
              />
              <Button
                label={t("aiConsent.decline", { defaultValue: "Don't allow" })}
                variant="secondary"
                onPress={() => settle(false)}
              />
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}
