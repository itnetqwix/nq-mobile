import Constants from "expo-constants";
import * as ImagePicker from "expo-image-picker";
import React, { useEffect, useState } from "react";
import { Alert, Image, Platform, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { Button, Icon } from "@/components/ui";
import type { IconName } from "@/components/ui";
import { KeyboardFormModal } from "@/components/ui/KeyboardFormModal";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { haptics } from "@/lib/haptics";
import { getApiErrorMessage } from "@/lib/http/getApiErrorMessage";
import { radii, space, typography, useThemeColors, useThemedStyles } from "@/theme";
import { postFeedback, type FeedbackType } from "../home/api/homeApi";

const MESSAGE_MAX = 1000;
const SCREENSHOT_MAX_BYTES = 5 * 1024 * 1024;

const TYPES: { value: FeedbackType; icon: IconName }[] = [
  { value: "issue", icon: "bug-outline" },
  { value: "idea", icon: "bulb-outline" },
  { value: "praise", icon: "heart-outline" },
  { value: "other", icon: "chatbubble-outline" },
];

type Screenshot = { uri: string; mimeType: string; name: string; size?: number };

type Props = {
  visible: boolean;
  onClose: () => void;
  isSignedIn: boolean;
  /** Where feedback was opened from, e.g. "settings". */
  source?: string;
};

export function FeedbackSheet({ visible, onClose, isSignedIn, source = "settings" }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const [type, setType] = useState<FeedbackType>("issue");
  const [message, setMessage] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [screenshot, setScreenshot] = useState<Screenshot | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setType("issue");
    setMessage("");
    setAnonymous(false);
    setScreenshot(null);
    setSent(false);
  }, [visible]);

  useEffect(() => {
    if (!sent) return;
    const timer = setTimeout(onClose, 1800);
    return () => clearTimeout(timer);
  }, [sent, onClose]);

  const pickScreenshot = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      Alert.alert(t("profile.permissionTitle"), t("profile.permissionLibrary"));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
    const asset = result.canceled ? null : result.assets?.[0];
    if (!asset?.uri) return;
    if (asset.fileSize && asset.fileSize > SCREENSHOT_MAX_BYTES) {
      Alert.alert(t("feedback.title"), t("feedback.screenshotTooLarge"));
      return;
    }
    const mimeType = asset.mimeType === "image/png" || asset.mimeType === "image/webp" ? asset.mimeType : "image/jpeg";
    const ext = mimeType.split("/")[1] === "jpeg" ? "jpg" : mimeType.split("/")[1];
    setScreenshot({ uri: asset.uri, mimeType, name: asset.fileName || `feedback.${ext}`, size: asset.fileSize });
  };

  const trimmed = message.trim();
  const canSubmit = trimmed.length > 0 && !submitting;

  const submit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      await postFeedback({
        type,
        message: trimmed,
        anonymous: !isSignedIn || anonymous,
        platform: Platform.OS === "ios" ? "ios" : "android",
        appVersion: Constants.expoConfig?.version ?? Constants.nativeAppVersion ?? undefined,
        screen: `app://${source}`,
        screenshot,
      });
      haptics.success();
      setSent(true);
    } catch (err) {
      Alert.alert(t("common.error"), getApiErrorMessage(err, t("feedback.sendFailed")));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardFormModal
      visible={visible}
      onClose={onClose}
      footer={
        sent ? null : (
          <Button
            label={submitting ? t("feedback.sending") : t("feedback.send")}
            leftIcon="paper-plane-outline"
            loading={submitting}
            disabled={!canSubmit}
            onPress={() => void submit()}
          />
        )
      }
    >
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text style={styles.title}>{t("feedback.title")}</Text>
          <Text style={styles.subtitle}>{t("feedback.subtitle")}</Text>
        </View>
        <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={t("common.close")}>
          <Icon name="close" size={26} color={c.text} />
        </Pressable>
      </View>

      {sent ? (
        <View style={styles.sent}>
          <View style={styles.sentIcon}>
            <Icon name="checkmark-circle" size={40} color={c.success} />
          </View>
          <Text style={styles.sentTitle}>{t("feedback.thanksTitle")}</Text>
          <Text style={styles.sentBody}>{t("feedback.thanksBody")}</Text>
        </View>
      ) : (
        <>
          <Text style={styles.label}>{t("feedback.typeLabel")}</Text>
          <View style={styles.typeRow} accessibilityRole="radiogroup">
            {TYPES.map(({ value, icon }) => {
              const selected = value === type;
              return (
                <Pressable
                  key={value}
                  onPress={() => {
                    haptics.tap();
                    setType(value);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  style={[styles.typeChip, selected && styles.typeChipSelected]}
                >
                  <Icon name={icon} size={20} color={selected ? c.brandAccent : c.textMuted} />
                  <Text style={[styles.typeText, selected && styles.typeTextSelected]}>
                    {t(`feedback.types.${value}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.labelRow}>
            <Text style={styles.label}>{t("feedback.messageLabel")}</Text>
            <Text style={[styles.counter, message.length > MESSAGE_MAX * 0.9 && { color: c.warning }]}>
              {message.length}/{MESSAGE_MAX}
            </Text>
          </View>
          <TextInput
            style={styles.input}
            multiline
            maxLength={MESSAGE_MAX}
            value={message}
            onChangeText={setMessage}
            placeholder={t(`feedback.placeholders.${type}`)}
            placeholderTextColor={c.textMuted}
            textAlignVertical="top"
            accessibilityLabel={t("feedback.messageLabel")}
          />

          {screenshot ? (
            <View style={styles.preview}>
              <Image source={{ uri: screenshot.uri }} style={styles.previewImage} resizeMode="contain" />
              <Pressable
                onPress={() => setScreenshot(null)}
                hitSlop={8}
                style={styles.previewRemove}
                accessibilityRole="button"
                accessibilityLabel={t("feedback.removeScreenshot")}
              >
                <Icon name="close" size={16} color="#ffffff" />
              </Pressable>
            </View>
          ) : (
            <Pressable onPress={() => void pickScreenshot()} style={styles.addShot} accessibilityRole="button">
              <Icon name="image-outline" size={20} color={c.textMuted} />
              <Text style={styles.addShotText}>{t("feedback.addScreenshot")}</Text>
              <Text style={styles.addShotHint}>{t("feedback.screenshotHint")}</Text>
            </Pressable>
          )}

          {isSignedIn ? (
            <View style={styles.anonRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.anonTitle}>{t("feedback.anonymous")}</Text>
                <Text style={styles.anonHint}>{t("feedback.anonymousHint")}</Text>
              </View>
              <Switch
                value={anonymous}
                onValueChange={setAnonymous}
                trackColor={{ false: c.neutral200, true: c.brandAccentSubtle }}
                thumbColor={anonymous ? c.brandAccent : c.neutral100}
                accessibilityLabel={t("feedback.anonymous")}
              />
            </View>
          ) : null}

          <Text style={styles.contextHint}>{t("feedback.contextHint")}</Text>
        </>
      )}
    </KeyboardFormModal>
  );
}

function useStyles() {
  return useThemedStyles((p) =>
    StyleSheet.create({
      header: { flexDirection: "row", alignItems: "flex-start", gap: space.sm, marginBottom: space.lg },
      headerCopy: { flex: 1, gap: 4 },
      title: { ...typography.titleSm, color: p.text },
      subtitle: { ...typography.bodySm, color: p.textMuted },
      label: { ...typography.bodySm, fontWeight: "600", color: p.textSecondary ?? p.text, marginBottom: space.sm },
      labelRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: space.lg },
      counter: { ...typography.caption, color: p.textMuted, marginBottom: space.sm },
      typeRow: { flexDirection: "row", gap: space.sm },
      typeChip: {
        flex: 1,
        minHeight: 64,
        alignItems: "center",
        justifyContent: "center",
        gap: 4,
        borderWidth: 1,
        borderColor: p.border,
        borderRadius: radii.md,
        backgroundColor: p.surfaceMuted ?? p.surface,
      },
      typeChipSelected: { borderColor: p.brandAccent, backgroundColor: p.brandAccentSubtle },
      typeText: { ...typography.caption, fontWeight: "600", color: p.textMuted },
      typeTextSelected: { color: p.brandAccent },
      input: {
        minHeight: 130,
        borderWidth: 1,
        borderColor: p.border,
        borderRadius: radii.md,
        padding: space.md,
        fontSize: 15,
        color: p.text,
        backgroundColor: p.surfaceMuted ?? p.surface,
      },
      addShot: {
        marginTop: space.lg,
        minHeight: 72,
        alignItems: "center",
        justifyContent: "center",
        gap: 2,
        borderWidth: 1.5,
        borderStyle: "dashed",
        borderColor: p.border,
        borderRadius: radii.md,
      },
      addShotText: { ...typography.bodySm, fontWeight: "600", color: p.text },
      addShotHint: { ...typography.caption, color: p.textMuted },
      preview: {
        marginTop: space.lg,
        borderRadius: radii.md,
        overflow: "hidden",
        borderWidth: 1,
        borderColor: p.border,
        backgroundColor: p.surfaceMuted ?? p.surface,
      },
      previewImage: { width: "100%", height: 180 },
      previewRemove: {
        position: "absolute",
        top: space.sm,
        right: space.sm,
        width: 28,
        height: 28,
        borderRadius: 14,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "rgba(0,0,0,0.6)",
      },
      anonRow: { flexDirection: "row", alignItems: "center", gap: space.md, marginTop: space.lg, minHeight: 44 },
      anonTitle: { ...typography.bodySm, fontWeight: "600", color: p.text },
      anonHint: { ...typography.caption, color: p.textMuted },
      contextHint: { ...typography.caption, color: p.textMuted, marginTop: space.lg },
      sent: { alignItems: "center", paddingVertical: space.xl * 2, gap: space.sm },
      sentIcon: {
        width: 72,
        height: 72,
        borderRadius: 36,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: p.successSubtle ?? p.brandAccentSubtle,
      },
      sentTitle: { ...typography.titleSm, color: p.text },
      sentBody: { ...typography.bodySm, color: p.textMuted, textAlign: "center", maxWidth: 280 },
    })
  );
}
