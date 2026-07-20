import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardFormModal } from "../../../components/ui/KeyboardFormModal";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { sendSessionRecap } from "../../dashboard/api/trainerNotesApi";
import { haptics } from "../../../lib/haptics";
import { queryKeys } from "../../../lib/queryKeys";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, typography, useThemedStyles, useThemeColors } from "../../../theme";

type Tab = "recap" | "gameplan";

type Props = {
  visible: boolean;
  onContinue: () => void;
  sessionId: string;
  traineeId?: string;
  traineeName?: string;
  screenshotCount: number;
  onOpenGamePlan: () => void;
};

/**
 * Single trainer post-call wrap-up: optional recap + game-plan entry, then Continue → rating.
 */
export function TrainerLessonWrapUpSheet({
  visible,
  onContinue,
  sessionId,
  traineeId,
  traineeName,
  screenshotCount,
  onOpenGamePlan,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("recap");
  const [summary, setSummary] = useState("");
  const [drills, setDrills] = useState("");
  const [homework, setHomework] = useState("");

  const hasScreenshots = screenshotCount > 0;

  const mutation = useMutation({
    mutationFn: () =>
      sendSessionRecap({
        sessionId,
        traineeId,
        summary: summary.trim() || undefined,
        drills: drills.trim() || undefined,
        homework: homework.trim() || undefined,
      }),
    onSuccess: () => {
      haptics.success();
      setSummary("");
      setDrills("");
      setHomework("");
      void queryClient.invalidateQueries({ queryKey: queryKeys.chats.conversations });
      Alert.alert(
        t("calling.wrapUp.recapSentTitle"),
        t("calling.wrapUp.recapSentBody")
      );
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : t("calling.wrapUp.recapSendFailedBody");
      Alert.alert(t("calling.wrapUp.recapSendFailedTitle"), msg);
    },
  });

  const hasContent =
    summary.trim().length > 0 || drills.trim().length > 0 || homework.trim().length > 0;

  const finish = () => {
    setTab("recap");
    onContinue();
  };

  return (
    <KeyboardFormModal
      visible={visible}
      onClose={finish}
      presentationStyle="pageSheet"
      contentContainerStyle={{ paddingTop: insets.top + 8 }}
      footer={
        <View style={styles.footer}>
          <Pressable
            onPress={finish}
            style={[styles.primaryBtn, { backgroundColor: c.brandNavy }]}
            accessibilityRole="button"
            accessibilityLabel="Continue"
          >
            <Text style={[styles.primaryText, { color: c.brandTextOn }]}>Continue</Text>
          </Pressable>
        </View>
      }
    >
      <FadeInView>
      <Text style={[styles.title, { color: c.text }]}>Lesson wrap-up</Text>
      <Text style={[styles.sub, { color: c.textMuted }]}>
        {traineeName ? `Optional notes for ${traineeName}` : "Optional notes for your Enthusiast"}
      </Text>

      <View style={[styles.tabs, { backgroundColor: c.surfaceMuted, borderColor: c.border }]}>
        <Pressable
          onPress={() => setTab("recap")}
          style={[styles.tab, tab === "recap" && { backgroundColor: c.surfaceElevated }]}
        >
          <Text style={[styles.tabText, { color: tab === "recap" ? c.text : c.textMuted }]}>
            Recap
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setTab("gameplan")}
          style={[styles.tab, tab === "gameplan" && { backgroundColor: c.surfaceElevated }]}
        >
          <Text style={[styles.tabText, { color: tab === "gameplan" ? c.text : c.textMuted }]}>
            Game plan{hasScreenshots ? ` (${screenshotCount})` : ""}
          </Text>
        </Pressable>
      </View>

      {tab === "recap" ? (
        <View style={styles.section}>
          <Field
            label="Session summary"
            value={summary}
            onChangeText={setSummary}
            placeholder="What you covered today…"
            styles={styles}
            c={c}
          />
          <Field
            label="Drills"
            value={drills}
            onChangeText={setDrills}
            placeholder="Key drills to practice…"
            styles={styles}
            c={c}
          />
          <Field
            label="Homework"
            value={homework}
            onChangeText={setHomework}
            placeholder="What to do before next lesson…"
            styles={styles}
            c={c}
          />
          <Pressable
            onPress={() => mutation.mutate()}
            disabled={!hasContent || mutation.isPending}
            style={[
              styles.sendBtn,
              {
                backgroundColor: hasContent ? c.brandNavy : c.surfaceMuted,
                borderColor: c.border,
              },
            ]}
          >
            <Ionicons
              name="paper-plane"
              size={16}
              color={hasContent ? c.brandTextOn : c.textMuted}
            />
            <Text style={{ color: hasContent ? c.brandTextOn : c.textMuted, fontWeight: "700" }}>
              {mutation.isPending ? "Sending…" : "Send recap to chat"}
            </Text>
          </Pressable>
        </View>
      ) : (
        <View style={[styles.gameCard, { borderColor: c.border, backgroundColor: c.surfaceElevated }]}>
          {hasScreenshots ? (
            <>
              <Text style={[styles.gameTitle, { color: c.text }]}>
                {screenshotCount} screenshot{screenshotCount === 1 ? "" : "s"} ready
              </Text>
              <Text style={[styles.gameBody, { color: c.textMuted }]}>
                Build and share a game-plan PDF from this lesson’s frames. You can also do this later
                from your locker.
              </Text>
              <Pressable
                onPress={onOpenGamePlan}
                style={[styles.gameBtn, { backgroundColor: c.brandNavy }]}
              >
                <Ionicons name="document-text-outline" size={18} color={c.brandTextOn} />
                <Text style={[styles.primaryText, { color: c.brandTextOn }]}>Open game plan</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={[styles.gameTitle, { color: c.text }]}>No screenshots this lesson</Text>
              <Text style={[styles.gameBody, { color: c.textMuted }]}>
                Capture frames during the next call to attach a game plan. You can still continue to
                rating.
              </Text>
            </>
          )}
        </View>
      )}
      </FadeInView>
    </KeyboardFormModal>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  styles,
  c,
}: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
  styles: ReturnType<typeof useStyles>;
  c: ReturnType<typeof useThemeColors>;
}) {
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: c.textMuted }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={c.textMuted}
        multiline
        style={[
          styles.input,
          { color: c.text, borderColor: c.border, backgroundColor: c.surfaceElevated },
        ]}
      />
    </View>
  );
}

function useStyles() {
  return useThemedStyles(() =>
    StyleSheet.create({
      title: { ...typography.titleMd, fontWeight: "800" },
      sub: { ...typography.bodySm, marginTop: 4, marginBottom: space.md },
      tabs: {
        flexDirection: "row",
        borderRadius: radii.md,
        borderWidth: 1,
        padding: 3,
        gap: 4,
        marginBottom: space.md,
      },
      tab: {
        flex: 1,
        alignItems: "center",
        paddingVertical: 10,
        borderRadius: radii.sm,
      },
      tabText: { fontSize: 13, fontWeight: "700" },
      section: { gap: space.md, paddingBottom: space.lg },
      field: { gap: 6 },
      label: { fontSize: 11, fontWeight: "800", textTransform: "uppercase" },
      input: {
        minHeight: 72,
        borderWidth: 1,
        borderRadius: radii.md,
        padding: space.sm,
        textAlignVertical: "top",
        fontSize: 15,
      },
      sendBtn: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        paddingVertical: 12,
        borderRadius: radii.md,
        borderWidth: 1,
      },
      gameCard: {
        borderWidth: 1,
        borderRadius: radii.md,
        padding: space.md,
        gap: space.sm,
      },
      gameTitle: { ...typography.bodyMd, fontWeight: "700" },
      gameBody: { ...typography.bodySm, lineHeight: 20 },
      gameBtn: {
        marginTop: 4,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        paddingVertical: 12,
        borderRadius: radii.md,
      },
      footer: { paddingTop: space.sm },
      primaryBtn: {
        alignItems: "center",
        paddingVertical: 14,
        borderRadius: radii.md,
      },
      primaryText: { fontSize: 16, fontWeight: "700" },
    })
  );
}
