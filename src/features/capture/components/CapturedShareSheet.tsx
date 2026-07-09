import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppTranslation } from "../../../i18n/useAppTranslation";
import { Button } from "../../../components/ui";
import { haptics } from "../../../lib/haptics";
import { useOverlaySheetStyles } from "../../../lib/ui/useOverlaySheetStyles";
import { space, typography, useThemeColors, useThemedStyles } from "../../../theme";

export type CapturedShareTarget = "my-clips" | "friends" | "email";

type Props = {
  visible: boolean;
  onClose: () => void;
  onSelect: (target: CapturedShareTarget) => void;
};

const OPTIONS: {
  id: CapturedShareTarget;
  icon: keyof typeof Ionicons.glyphMap;
  titleKey: "capture.shareSheet.myClipsTitle" | "capture.shareSheet.friendsTitle" | "capture.shareSheet.emailTitle";
  subtitleKey:
    | "capture.shareSheet.myClipsSubtitle"
    | "capture.shareSheet.friendsSubtitle"
    | "capture.shareSheet.emailSubtitle";
}[] = [
  {
    id: "my-clips",
    icon: "folder-outline",
    titleKey: "capture.shareSheet.myClipsTitle",
    subtitleKey: "capture.shareSheet.myClipsSubtitle",
  },
  {
    id: "friends",
    icon: "people-outline",
    titleKey: "capture.shareSheet.friendsTitle",
    subtitleKey: "capture.shareSheet.friendsSubtitle",
  },
  {
    id: "email",
    icon: "mail-outline",
    titleKey: "capture.shareSheet.emailTitle",
    subtitleKey: "capture.shareSheet.emailSubtitle",
  },
];

export function CapturedShareSheet({ visible, onClose, onSelect }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const overlay = useOverlaySheetStyles();
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      lead: { ...typography.bodySm, color: palette.textMuted, marginBottom: space.md },
      row: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        paddingVertical: space.sm,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: palette.border,
      },
      rowPressed: { opacity: 0.85 },
      iconWrap: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: palette.brandSubtle,
        alignItems: "center",
        justifyContent: "center",
      },
      copy: { flex: 1 },
      rowTitle: { fontSize: 15, fontWeight: "700", color: palette.text },
      rowSub: { fontSize: 12, color: palette.textMuted, marginTop: 2, lineHeight: 16 },
      cancelWrap: { marginTop: space.md },
    })
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={overlay.backdrop} onPress={onClose}>
        <Pressable
          style={[
            overlay.bottomSheet,
            { paddingBottom: Math.max(insets.bottom, space.lg) },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={overlay.handle} />
          <Text style={overlay.title}>{t("capture.shareSheet.title")}</Text>
          <Text style={styles.lead}>{t("capture.shareSheet.lead")}</Text>

          {OPTIONS.map((opt) => (
            <Pressable
              key={opt.id}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              onPress={() => {
                haptics.select();
                onSelect(opt.id);
                onClose();
              }}
            >
              <View style={styles.iconWrap}>
                <Ionicons name={opt.icon} size={22} color={c.brandNavy} />
              </View>
              <View style={styles.copy}>
                <Text style={styles.rowTitle}>{t(opt.titleKey)}</Text>
                <Text style={styles.rowSub}>{t(opt.subtitleKey)}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
            </Pressable>
          ))}

          <View style={styles.cancelWrap}>
            <Button label={t("common.cancel")} variant="ghost" onPress={onClose} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
