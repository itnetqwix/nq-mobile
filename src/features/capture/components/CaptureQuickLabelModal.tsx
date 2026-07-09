import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import {
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "../../../components/ui";
import { KeyboardFormModal } from "../../../components/ui/KeyboardFormModal";
import { useAppTranslation } from "../../../i18n/useAppTranslation";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";

type Props = {
  visible: boolean;
  defaultLabel: string;
  busy?: boolean;
  onCancel: () => void;
  onSave: (label: string) => void;
};

/** Lightweight label step after recording — keyboard-safe page sheet. */
export function CaptureQuickLabelModal({
  visible,
  defaultLabel,
  busy,
  onCancel,
  onSave,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const [label, setLabel] = useState(defaultLabel);
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      content: {
        flexGrow: 1,
        justifyContent: "center",
        paddingTop: space.lg,
      },
      iconBadge: {
        width: 56,
        height: 56,
        borderRadius: 28,
        backgroundColor: palette.brandSubtle,
        borderWidth: 1,
        borderColor: palette.brandAccentSubtle,
        alignItems: "center",
        justifyContent: "center",
        alignSelf: "center",
        marginBottom: space.md,
      },
      title: {
        ...typography.titleSm,
        color: palette.text,
        fontWeight: "800",
        fontSize: 20,
        textAlign: "center",
      },
      sub: {
        ...typography.bodySm,
        color: palette.textMuted,
        lineHeight: 20,
        marginTop: 6,
        marginBottom: space.lg,
        textAlign: "center",
      },
      input: {
        borderWidth: 1,
        borderColor: palette.inputBorder,
        borderRadius: radii.md,
        paddingHorizontal: space.md,
        paddingVertical: 14,
        fontSize: 16,
        color: palette.text,
        backgroundColor: palette.input,
        minHeight: 52,
      },
      actions: { flexDirection: "row", gap: space.sm },
      discardBtn: { flex: 1 },
      saveBtn: { flex: 1.4 },
    })
  );

  useEffect(() => {
    if (visible) setLabel(defaultLabel);
  }, [visible, defaultLabel]);

  const handleSave = () => onSave(label.trim() || defaultLabel);

  return (
    <KeyboardFormModal
      visible={visible}
      onClose={busy ? () => {} : onCancel}
      presentationStyle="pageSheet"
      scrollBottomPadding={insets.bottom + 24}
      contentContainerStyle={styles.content}
      footer={
        <View style={styles.actions}>
          <Button
            label={t("capture.quickLabel.discard")}
            variant="ghost"
            onPress={onCancel}
            disabled={busy}
            style={styles.discardBtn}
          />
          <Button
            label={busy ? t("capture.quickLabel.saving") : t("capture.quickLabel.save")}
            variant="primary"
            leftIcon="checkmark"
            loading={busy}
            onPress={handleSave}
            disabled={busy}
            style={styles.saveBtn}
          />
        </View>
      }
    >
      <View style={styles.iconBadge}>
        <Ionicons name="film-outline" size={26} color={c.brandNavy} />
      </View>
      <Text style={styles.title}>{t("capture.quickLabel.title")}</Text>
      <Text style={styles.sub}>{t("capture.quickLabel.subtitle")}</Text>
      <TextInput
        style={styles.input}
        value={label}
        onChangeText={setLabel}
        placeholder={t("capture.quickLabel.placeholder")}
        placeholderTextColor={c.textMuted}
        autoFocus
        editable={!busy}
        returnKeyType="done"
        onSubmitEditing={handleSave}
      />
    </KeyboardFormModal>
  );
}
