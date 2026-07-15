/**
 * Pick a reason before leaving / ending a session early.
 */

import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { meetingTheme } from "../meetingTheme";
import {
  earlyEndReasonsForRole,
  isValidEarlyEndReason,
  type EarlyEndReasonPayload,
  type EarlyEndRole,
} from "../earlyEndReasons";

type Props = {
  visible: boolean;
  role: EarlyEndRole;
  title?: string;
  subtitle?: string;
  confirmLabel?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (payload: EarlyEndReasonPayload) => void;
};

export function EarlyEndReasonModal({
  visible,
  role,
  title = "Why are you ending early?",
  subtitle = "This helps improve NetQwix. Pick the best match.",
  confirmLabel = "Continue",
  busy = false,
  onCancel,
  onConfirm,
}: Props) {
  const insets = useSafeAreaInsets();
  const options = useMemo(() => earlyEndReasonsForRole(role), [role]);
  const [code, setCode] = useState<string>("");
  const [text, setText] = useState("");

  useEffect(() => {
    if (!visible) {
      setCode("");
      setText("");
    }
  }, [visible]);

  const payload: EarlyEndReasonPayload = {
    reasonCode: code,
    reasonText: code === "other" ? text.trim() : text.trim() || undefined,
  };
  const canSubmit = isValidEarlyEndReason(payload) && !busy;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <View style={[styles.root, { paddingTop: insets.top + 12 }]}>
        <View style={styles.header}>
          <Text style={styles.title}>{title}</Text>
          <Pressable onPress={onCancel} hitSlop={12} accessibilityLabel="Cancel">
            <Ionicons name="close" size={26} color={meetingTheme.sheetCloseIcon} />
          </Pressable>
        </View>
        <Text style={styles.sub}>{subtitle}</Text>

        <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
          {options.map((opt) => {
            const on = code === opt.code;
            return (
              <Pressable
                key={opt.code}
                style={[styles.pill, on && styles.pillOn]}
                onPress={() => setCode(opt.code)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
              >
                <Text style={[styles.pillText, on && styles.pillTextOn]}>{opt.label}</Text>
              </Pressable>
            );
          })}
          {code === "other" ? (
            <TextInput
              style={styles.input}
              placeholder="Please describe the reason…"
              placeholderTextColor={meetingTheme.sheetMuted}
              value={text}
              onChangeText={setText}
              multiline
              autoFocus
              selectionColor={meetingTheme.navy}
            />
          ) : null}
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <Pressable
            style={[styles.btn, styles.btnGhost]}
            onPress={onCancel}
            disabled={busy}
          >
            <Text style={styles.btnGhostText}>Cancel</Text>
          </Pressable>
          <Pressable
            style={[styles.btn, styles.btnPrimary, !canSubmit && styles.btnDisabled]}
            onPress={() => onConfirm(payload)}
            disabled={!canSubmit}
          >
            <Text style={styles.btnPrimaryText}>
              {busy ? "Working…" : confirmLabel}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingHorizontal: 20,
    backgroundColor: meetingTheme.sheetSurface,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  title: { fontSize: 20, fontWeight: "700", color: meetingTheme.sheetTitle, flex: 1 },
  sub: {
    fontSize: 14,
    color: meetingTheme.sheetBody,
    lineHeight: 20,
    marginBottom: 16,
  },
  list: { gap: 10, paddingBottom: 24 },
  pill: {
    borderWidth: 1,
    borderColor: meetingTheme.border,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: meetingTheme.sheetSurface,
  },
  pillOn: {
    borderColor: meetingTheme.navy,
    backgroundColor: meetingTheme.navy,
  },
  pillText: { color: meetingTheme.sheetTitle, fontSize: 15, fontWeight: "600" },
  pillTextOn: { color: meetingTheme.white },
  input: {
    minHeight: 96,
    borderWidth: 1,
    borderColor: meetingTheme.border,
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    color: meetingTheme.sheetTitle,
    backgroundColor: meetingTheme.sheetSurface,
    textAlignVertical: "top",
  },
  footer: {
    flexDirection: "row",
    gap: 10,
    paddingTop: 8,
  },
  btn: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  btnGhost: {
    backgroundColor: "#EEF2F7",
  },
  btnPrimary: {
    backgroundColor: meetingTheme.danger,
  },
  btnDisabled: { opacity: 0.45 },
  btnGhostText: { color: meetingTheme.sheetTitle, fontWeight: "600", fontSize: 16 },
  btnPrimaryText: { color: meetingTheme.white, fontWeight: "700", fontSize: 16 },
});
