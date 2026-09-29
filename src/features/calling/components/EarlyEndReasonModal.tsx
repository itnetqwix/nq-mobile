/**
 * Pick a reason before leaving / ending a session early.
 * Stitch Studio Court sheet: dimmed stage + bottom reason sheet (design-level only).
 */

import React, { useEffect, useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { meetingTheme } from "../meetingTheme";
import { Icon, type IconName } from "@/components/ui";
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
  cancelLabel?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (payload: EarlyEndReasonPayload) => void;
  /** Optional third action — used by the session-ended notice to report a session. */
  onReport?: (payload: EarlyEndReasonPayload) => void;
  reportLabel?: string;
  reportBusy?: boolean;
  reportDone?: boolean;
};

const REASON_ICONS: Record<string, IconName> = {
  session_completed_early: "checkmark-done",
  technical_issue: "cloud-offline-outline",
  scheduling_conflict: "calendar-outline",
  enthusiasm_not_responsive: "person-remove-outline",
  trainee_left_unexpectedly: "exit-outline",
  coach_not_responsive: "person-remove-outline",
  coach_left_unexpectedly: "exit-outline",
  other: "create-outline",
};

export function EarlyEndReasonModal({
  visible,
  role,
  title = "End Session Early?",
  subtitle = "Please let us know why you're stopping.",
  confirmLabel = "Confirm & End Session",
  cancelLabel = "Continue Session",
  busy = false,
  onCancel,
  onConfirm,
  onReport,
  reportLabel = "Report this session",
  reportBusy = false,
  reportDone = false,
}: Props) {
  const insets = useSafeAreaInsets();
  const options = useMemo(
    () => earlyEndReasonsForRole(role).filter((o) => o.code !== "other"),
    [role]
  );
  const [code, setCode] = useState<string>("");
  const [text, setText] = useState("");

  useEffect(() => {
    if (!visible) {
      setCode("");
      setText("");
      return;
    }
    // Preselect first reason so Confirm isn't a dead tap (disabled with no feedback).
    setCode(options[0]?.code ?? "");
    setText("");
  }, [visible, options]);

  const payload: EarlyEndReasonPayload = {
    reasonCode: code,
    reasonText: code === "other" ? text.trim() : text.trim() || undefined,
  };
  const canSubmit = isValidEarlyEndReason(payload) && !busy;

  const onChangeSomethingElse = (next: string) => {
    setText(next);
    if (next.trim()) setCode("other");
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onCancel}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable style={styles.dimmer} onPress={busy ? undefined : onCancel} accessibilityLabel="Dismiss" />

        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, 20) },
          ]}
          pointerEvents="box-none"
        >
          <View style={styles.handle} />

          <View style={styles.headerBlock}>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.sub}>{subtitle}</Text>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.list}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {options.map((opt) => {
              const on = code === opt.code;
              const icon = REASON_ICONS[opt.code] ?? "help-circle-outline";
              return (
                <Pressable
                  key={opt.code}
                  style={({ pressed }) => [
                    styles.reasonRow,
                    on && styles.reasonRowOn,
                    pressed && styles.reasonRowPressed,
                  ]}
                  onPress={() => setCode(opt.code)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                >
                  <View style={[styles.reasonIcon, on && styles.reasonIconOn]}>
                    <Icon
                      name={icon}
                      size={20}
                      color={on ? meetingTheme.white : meetingTheme.modalPrimary}
                    />
                  </View>
                  <Text style={[styles.reasonText, on && styles.reasonTextOn]} numberOfLines={2}>
                    {opt.label}
                  </Text>
                  <Icon
                    name={on ? "checkmark-circle" : "ellipse-outline"}
                    size={22}
                    color={on ? meetingTheme.modalPrimary : meetingTheme.modalBorder}
                  />
                </Pressable>
              );
            })}

            <View style={styles.otherBlock}>
              <Text style={styles.otherLabel}>Something else</Text>
              <TextInput
                style={[styles.input, code === "other" && styles.inputOn]}
                placeholder="Tell us more about the issue..."
                placeholderTextColor={meetingTheme.sheetMuted}
                value={text}
                onChangeText={onChangeSomethingElse}
                onFocus={() => {
                  if (!code) setCode("other");
                }}
                multiline
                selectionColor={meetingTheme.sheetPrimary}
              />
            </View>
          </ScrollView>

          <View style={styles.footer}>
            <Pressable
              style={({ pressed }) => [
                styles.btnPrimary,
                !canSubmit && styles.btnDisabled,
                pressed && canSubmit && { opacity: 0.92, transform: [{ scale: 0.98 }] },
              ]}
              onPress={() => onConfirm(payload)}
              disabled={!canSubmit}
              accessibilityRole="button"
              accessibilityLabel={confirmLabel}
            >
              <Icon name="stop-circle" size={20} color={meetingTheme.white} />
              <Text style={styles.btnPrimaryText}>{busy ? "Working…" : confirmLabel}</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.btnGhost,
                pressed && { opacity: 0.85 },
                busy && styles.btnDisabled,
              ]}
              onPress={onCancel}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={cancelLabel}
            >
              <Text style={styles.btnGhostText}>{cancelLabel}</Text>
            </Pressable>
            {onReport ? (
              <Pressable
                style={({ pressed }) => [
                  styles.btnReport,
                  pressed && { opacity: 0.85 },
                  (reportBusy || reportDone) && styles.btnDisabled,
                ]}
                onPress={() => onReport(payload)}
                disabled={reportBusy || reportDone}
                accessibilityRole="button"
                accessibilityLabel={reportLabel}
              >
                <Icon name="flag-outline" size={16} color={meetingTheme.danger ?? "#ba1a1a"} />
                <Text style={styles.btnReportText}>
                  {reportDone ? "Report sent" : reportBusy ? "Sending…" : reportLabel}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, justifyContent: "flex-end" },
  dimmer: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: meetingTheme.modalBackdrop,
    zIndex: 0,
  },
  sheet: {
    backgroundColor: meetingTheme.white ?? "#ffffff",
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingHorizontal: 16,
    paddingTop: 8,
    maxHeight: "88%",
    flexShrink: 1,
    zIndex: 2,
    elevation: 24,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -8 },
  },
  handle: {
    alignSelf: "center",
    width: 48,
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(198, 197, 213, 0.55)",
    marginBottom: 16,
    marginTop: 4,
  },
  headerBlock: {
    alignItems: "center",
    marginBottom: 12,
    paddingHorizontal: 8,
  },
  title: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: "700",
    color: meetingTheme.sheetTitle,
    textAlign: "center",
  },
  sub: {
    marginTop: 8,
    fontSize: 16,
    lineHeight: 24,
    color: meetingTheme.sheetBody,
    textAlign: "center",
  },
  scroll: { flexShrink: 1 },
  list: { gap: 8, paddingBottom: 8 },
  reasonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: "#e1e8ff",
    backgroundColor: "#f1f3ff",
  },
  reasonRowOn: {
    borderColor: meetingTheme.modalPrimary,
    backgroundColor: "#e9edff",
  },
  reasonRowPressed: { opacity: 0.92 },
  reasonIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0, 0, 128, 0.08)",
  },
  reasonIconOn: {
    backgroundColor: meetingTheme.modalPrimary,
  },
  reasonText: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700",
    color: meetingTheme.sheetTitle,
  },
  reasonTextOn: {
    color: meetingTheme.sheetTitle,
  },
  otherBlock: { marginTop: 12 },
  otherLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
    letterSpacing: 0.4,
    textTransform: "uppercase",
    color: meetingTheme.sheetBody,
    marginBottom: 8,
  },
  input: {
    minHeight: 88,
    borderWidth: 2,
    borderColor: "rgba(198, 197, 213, 0.45)",
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    color: meetingTheme.sheetTitle,
    backgroundColor: "#f1f3ff",
    textAlignVertical: "top",
  },
  inputOn: {
    borderColor: meetingTheme.modalPrimary,
  },
  footer: {
    gap: 8,
    marginTop: 16,
  },
  btnPrimary: {
    height: 48,
    borderRadius: 999,
    backgroundColor: meetingTheme.danger ?? "#ba1a1a",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  btnGhost: {
    height: 48,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(198, 197, 213, 0.55)",
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
  },
  btnReport: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  btnReportText: {
    color: meetingTheme.danger ?? "#ba1a1a",
    fontWeight: "700",
    fontSize: 13,
  },
  btnDisabled: { opacity: 0.45 },
  btnPrimaryText: {
    color: meetingTheme.white,
    fontWeight: "700",
    fontSize: 15,
  },
  btnGhostText: {
    color: meetingTheme.sheetTitle,
    fontWeight: "700",
    fontSize: 15,
  },
});
