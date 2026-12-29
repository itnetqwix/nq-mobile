import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../../theme";
import { KeyboardLiftView } from "../../../../components/ui/KeyboardLiftView";

type Mode = "open" | "share";

type Props = {
  visible: boolean;
  mode: Mode;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (password: string) => void;
};

/** Android-safe password sheet for Max shared recordings (no Alert.prompt). */
export function SessionRecordingPasswordSheet({
  visible,
  mode,
  busy = false,
  error = null,
  onClose,
  onSubmit,
}: Props) {
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      backdrop: {
        flex: 1,
        backgroundColor: "rgba(0,0,0,0.45)",
        justifyContent: "flex-end",
      },
      sheet: {
        backgroundColor: palette.surfaceElevated,
        borderTopLeftRadius: radii.xl,
        borderTopRightRadius: radii.xl,
        padding: space.lg,
        paddingBottom: space.xl,
      },
      input: {
        marginTop: space.md,
        borderWidth: 1,
        borderColor: palette.border,
        borderRadius: radii.lg,
        paddingHorizontal: space.md,
        paddingVertical: 12,
        color: palette.text,
        fontSize: 15,
      },
      row: { flexDirection: "row", gap: space.sm, marginTop: space.lg },
      btn: {
        flex: 1,
        minHeight: 44,
        borderRadius: radii.lg,
        alignItems: "center",
        justifyContent: "center",
      },
    })
  );
  const [value, setValue] = useState("");
  const isOpen = mode === "open";

  useEffect(() => {
    if (visible) setValue("");
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardLiftView style={{ flex: 1 }}>
        <Pressable style={styles.backdrop} onPress={onClose}>
          <Pressable
            style={[styles.sheet, { paddingBottom: Math.max(space.xl, insets.bottom + space.sm) }]}
            onPress={(e) => e.stopPropagation()}
          >
            <Text style={[typography.titleSm, { color: c.brandNavy }]}>
              {isOpen ? "Password required" : "Share with password?"}
            </Text>
            <Text style={[typography.bodySm, { color: c.textMuted, marginTop: 6 }]}>
              {isOpen
                ? "This shared recording is password-protected. Enter the password from the owner."
                : "Optional Max protection. Leave blank to share without a password."}
            </Text>
            <TextInput
              value={value}
              onChangeText={setValue}
              secureTextEntry
              autoFocus
              autoCapitalize="none"
              autoCorrect={false}
              placeholder={isOpen ? "Password" : "Optional password"}
              placeholderTextColor={c.textMuted}
              style={styles.input}
              editable={!busy}
              onSubmitEditing={() => {
                if (busy) return;
                if (isOpen && !value.trim()) return;
                onSubmit(value);
              }}
            />
            {error ? (
              <Text style={[typography.caption, { color: c.danger, marginTop: 8, fontWeight: "600" }]}>
                {error}
              </Text>
            ) : null}
            <View style={styles.row}>
              <Pressable
                style={[styles.btn, { borderWidth: 1, borderColor: c.border }]}
                onPress={onClose}
                disabled={busy}
              >
                <Text style={[typography.label, { color: c.text }]}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[
                  styles.btn,
                  {
                    backgroundColor: c.brandNavy,
                    opacity: busy || (isOpen && !value.trim()) ? 0.5 : 1,
                  },
                ]}
                disabled={busy || (isOpen && !value.trim())}
                onPress={() => onSubmit(value)}
              >
                {busy ? (
                  <ActivityIndicator color={c.brandTextOn} />
                ) : (
                  <Text style={[typography.label, { color: c.brandTextOn }]}>
                    {isOpen ? "Open" : "Share"}
                  </Text>
                )}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </KeyboardLiftView>
    </Modal>
  );
}
