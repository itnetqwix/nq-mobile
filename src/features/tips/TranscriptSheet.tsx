import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Icon } from "../../components/ui";
import { ErrorState } from "../../components/ui/ErrorState";
import { AI_PROVIDER_NAME, ensureAiConsent } from "../ai/aiConsent";
import { getApiErrorMessage } from "../../lib/http/getApiErrorMessage";
import { useOverlaySheetStyles } from "../../lib/ui/useOverlaySheetStyles";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";
import {
  fetchTranscript,
  formatTimestamp,
  setTranscriptConsent,
  type SessionTranscriptInfo,
} from "./tipsApi";
import { KeyboardLiftView } from "../../components/ui/KeyboardLiftView";

type Props = {
  visible: boolean;
  bookingId: string;
  peerName?: string;
  onClose: () => void;
};

/** Opt in/out of the AI lesson transcript and read it once ready. Both people must opt in. */
export function TranscriptSheet({ visible, bookingId, peerName, onClose }: Props) {
  const c = useThemeColors();
  const overlay = useOverlaySheetStyles();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const [info, setInfo] = useState<SessionTranscriptInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      setInfo(await fetchTranscript(bookingId));
      setLoadFailed(false);
    } catch (e) {
      setLoadFailed(true);
      Alert.alert("Transcript", getApiErrorMessage(e, "Could not load transcript."));
    }
  }, [bookingId]);

  useEffect(() => {
    if (visible) void load();
    else {
      setInfo(null);
      setLoadFailed(false);
    }
  }, [visible, load]);

  useEffect(() => {
    if (!visible || !info || !["queued", "processing"].includes(info.status)) return;
    const t = setInterval(() => void load(), 10000);
    return () => clearInterval(t);
  }, [visible, info, load]);

  const toggle = async (consent: boolean) => {
    if (consent && !(await ensureAiConsent())) return;
    setBusy(true);
    try {
      setInfo(await setTranscriptConsent(bookingId, consent));
    } catch (e) {
      Alert.alert("Transcript", getApiErrorMessage(e, "Could not save your choice."));
    } finally {
      setBusy(false);
    }
  };

  const segments = useMemo(() => {
    const all = info?.transcript?.segments ?? [];
    const q = query.trim().toLowerCase();
    return q ? all.filter((s) => s.text.toLowerCase().includes(q)) : all;
  }, [info, query]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardLiftView style={{ flex: 1 }}>
        <Pressable style={overlay.backdrop} onPress={onClose}>
          <Pressable
            style={[styles.sheet, { paddingBottom: Math.max(space.lg, insets.bottom + space.sm) }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.header}>
              <Text style={styles.title}>Lesson transcript</Text>
              <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Close">
                <Icon name="close" size={24} color={c.textMuted} />
              </Pressable>
            </View>
            {!info && loadFailed ? (
              <ErrorState
                title="Couldn't load the transcript"
                onRetry={() => {
                  setLoadFailed(false);
                  void load();
                }}
              />
            ) : !info ? (
              <ActivityIndicator color={c.brandNavy} />
            ) : info.transcript ? (
              <>
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Search the transcript"
                  placeholderTextColor={c.textMuted}
                  style={styles.input}
                />
                <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 360 }}>
                  {segments.map((s) => (
                    <View key={`${s.start}-${s.end}`} style={styles.row}>
                      <Text style={styles.time}>{formatTimestamp(s.start)}</Text>
                      <Text style={styles.text}>{s.text}</Text>
                    </View>
                  ))}
                  {segments.length === 0 ? <Text style={styles.muted}>No matches.</Text> : null}
                </ScrollView>
                <Text style={styles.muted}>
                  Automatically generated, so it may contain mistakes. Deleting it removes it for both of you.
                </Text>
                <Button label="Delete transcript" variant="secondary" onPress={() => toggle(false)} disabled={busy} />
              </>
            ) : (
              <View style={{ gap: space.md }}>
                <Text style={styles.text}>
                  Get an AI-written transcript of this lesson, searchable and used to make your lesson
                  summary more specific. It is made from a recording of the lesson, so recording must be on.
                </Text>
                <Text style={styles.muted}>
                  If you both agree, the lesson&apos;s audio recording is sent to {AI_PROVIDER_NAME}, a
                  third-party AI provider, to turn speech into text. Nothing is sent unless both of you agree.
                </Text>
                <Text style={styles.muted}>
                  Both you and {peerName || "your partner"} must agree. Only the two of you can read it.
                  Withdrawing at any time deletes it for both of you.
                </Text>
                <Text style={styles.muted}>
                  You: {info.myConsent ? "agreed" : "not yet"} · {peerName || "Partner"}:{" "}
                  {info.otherConsent ? "agreed" : "not yet"}
                  {info.status === "queued" || info.status === "processing" ? " · Transcribing…" : ""}
                  {info.status === "failed" ? " · Could not transcribe." : ""}
                </Text>
                <Button
                  label={info.myConsent ? "Withdraw my agreement" : "I agree to a transcript"}
                  variant={info.myConsent ? "secondary" : "primary"}
                  onPress={() => toggle(!info.myConsent)}
                  disabled={busy}
                />
              </View>
            )}
          </Pressable>
        </Pressable>
      </KeyboardLiftView>
    </Modal>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      sheet: {
        backgroundColor: c.background,
        borderTopLeftRadius: radii.lg,
        borderTopRightRadius: radii.lg,
        padding: space.lg,
        gap: space.md,
        maxHeight: "90%",
      },
      header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
      title: { ...typography.titleSm, color: c.text },
      muted: { ...typography.caption, color: c.textMuted },
      input: {
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: radii.md,
        padding: space.md,
        color: c.text,
        backgroundColor: c.surfaceElevated,
      },
      row: { flexDirection: "row", gap: space.sm, paddingVertical: 4 },
      time: { ...typography.caption, color: c.textMuted, width: 44, textAlign: "right" },
      text: { ...typography.bodySm, color: c.text, flex: 1 },
    })
  );
}
