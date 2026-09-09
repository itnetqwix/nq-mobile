/**
 * Practice PDF plan — dynamic per-frame titles/notes like live SessionGamePlanModal.
 * Saves only to practice history (not Game Plans locker).
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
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

import { buildGamePlanPdfHtml } from "../calling/gamePlanPdfHtml";
import { getNetQwixLogoDataUrl } from "../calling/gamePlanBrandLogo";
import { isPdfPrintAvailable, printHtmlToPdfFile } from "../calling/pdfPrint";
import type { ReportScreenshotItem } from "../calling/reportDataUtils";
import { resolveBase64DataUrlsForPdf } from "../calling/reportDataUtils";
import { keyboardAvoidingBehavior } from "../../lib/keyboard";
import { useKeyboardSheetInsets } from "../../lib/keyboard/useKeyboardSheetInsets";
import {
  pageSheetKeyboardOffset,
  pageSheetPaddingTop,
} from "../../lib/ui/useOverlaySheetStyles";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";
import { Icon } from "@/components/ui";
import {
  localImageUriToDataUrl,
  savePracticeHistoryRecord,
  type PracticeHistoryClip,
  type PracticeHistoryShot,
} from "./practiceHistoryStorage";

type FrameDraft = {
  uri: string;
  title: string;
  description: string;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  userId: string | null | undefined;
  durationMin: 15 | 30;
  /** Live screenshot URIs from the current practice run (oldest / first capture first). */
  screenshotUris: string[];
  clips: PracticeHistoryClip[];
  sessionStartedAt?: string | null;
  trainerName?: string;
  trainerAbout?: string;
  trainerSpecialty?: string;
  trainerImageKey?: string | null;
  onSaved?: (pdfUri: string) => void;
  /** Remove a frame from the live practice gallery. */
  onRemoveScreenshot?: (uri: string) => void;
};

export function PracticeGamePlanSheet({
  visible,
  onClose,
  userId,
  durationMin,
  screenshotUris,
  clips,
  sessionStartedAt = null,
  trainerName,
  trainerAbout,
  trainerSpecialty,
  trainerImageKey,
  onSaved,
  onRemoveScreenshot,
}: Props) {
  const c = useThemeColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { keyboardOpen, keyboardHeight } = useKeyboardSheetInsets();
  const scrollRef = useRef<ScrollView>(null);
  const frameYRef = useRef<Record<string, number>>({});
  const [planTitle, setPlanTitle] = useState("Practice plan");
  const [planNotes, setPlanNotes] = useState("");
  const [frames, setFrames] = useState<FrameDraft[]>([]);
  const [busy, setBusy] = useState(false);

  const scrollToFrame = useCallback((uri?: string) => {
    requestAnimationFrame(() => {
      setTimeout(() => {
        if (uri && frameYRef.current[uri] != null) {
          scrollRef.current?.scrollTo({
            y: Math.max(0, frameYRef.current[uri]! - 24),
            animated: true,
          });
        } else {
          scrollRef.current?.scrollToEnd({ animated: true });
        }
      }, Platform.OS === "ios" ? 80 : 120);
    });
  }, []);

  useEffect(() => {
    if (!keyboardOpen) return;
    const t = setTimeout(() => scrollToFrame(), Platform.OS === "android" ? 220 : 160);
    return () => clearTimeout(t);
  }, [keyboardOpen, keyboardHeight, scrollToFrame]);

  // Keep frame drafts in sync as screenshots are added/removed mid-session.
  useEffect(() => {
    if (!visible) return;
    setFrames((prev) => {
      const byUri = new Map(prev.map((f) => [f.uri, f]));
      return screenshotUris.map((uri) => {
        const existing = byUri.get(uri);
        return existing ?? { uri, title: "", description: "" };
      });
    });
  }, [screenshotUris, visible]);

  useEffect(() => {
    if (!visible) return;
    setPlanTitle((t) => (t.trim() ? t : "Practice plan"));
  }, [visible]);

  const clipSummary = useMemo(
    () => (clips.length ? clips.map((x) => x.title).join(" · ") : "No clips selected"),
    [clips]
  );

  const updateFrame = useCallback(
    (uri: string, patch: Partial<Pick<FrameDraft, "title" | "description">>) => {
      setFrames((prev) =>
        prev.map((f) => (f.uri === uri ? { ...f, ...patch } : f))
      );
    },
    []
  );

  const removeFrame = useCallback(
    (uri: string) => {
      setFrames((prev) => prev.filter((f) => f.uri !== uri));
      onRemoveScreenshot?.(uri);
    },
    [onRemoveScreenshot]
  );

  const exportAndSave = useCallback(async () => {
    if (frames.length === 0) {
      Alert.alert("No screenshots", "Capture frames during practice before creating a PDF plan.");
      return;
    }
    if (!planTitle.trim()) {
      Alert.alert("Title required", "Add a plan title before creating the PDF.");
      return;
    }
    const missingFrameTitles = frames.filter((f) => !f.title.trim()).length;
    if (missingFrameTitles > 0) {
      Alert.alert(
        "Frame titles",
        `${missingFrameTitles} frame(s) still need a title. Add a title for each screenshot like a live lesson game plan.`
      );
      return;
    }
    if (!isPdfPrintAvailable()) {
      Alert.alert("PDF unavailable", "Rebuild the app with expo-print to export practice PDFs.");
      return;
    }
    setBusy(true);
    try {
      const dataUrls = await Promise.all(frames.map((f) => localImageUriToDataUrl(f.uri)));
      if (!dataUrls.some(Boolean)) {
        throw new Error("Could not load screenshot images for the PDF.");
      }
      const items: ReportScreenshotItem[] = frames.map((f) => ({
        imageUrl: f.uri,
        title: f.title.trim(),
        description: f.description.trim(),
      }));
      const shots: PracticeHistoryShot[] = frames.map((f) => ({
        uri: f.uri,
        title: f.title.trim(),
        description: f.description.trim(),
      }));
      const logoDataUrl = await getNetQwixLogoDataUrl();
      let trainerImageDataUrl: string | null = null;
      const imgKey = trainerImageKey?.trim();
      if (imgKey) {
        if (imgKey.startsWith("file://") || imgKey.startsWith("content://")) {
          trainerImageDataUrl = await localImageUriToDataUrl(imgKey);
        } else {
          trainerImageDataUrl =
            (await resolveBase64DataUrlsForPdf([imgKey]))[0] ?? null;
        }
      }
      const html = buildGamePlanPdfHtml(
        dataUrls,
        planTitle.trim(),
        planNotes.trim(),
        items,
        {
          trainerName: trainerName?.trim() || "Practice session",
          trainerAbout: trainerAbout?.trim() || undefined,
          trainerSpecialty: trainerSpecialty?.trim() || undefined,
          trainerImageDataUrl,
          traineeName: "Solo practice",
          durationMinutes: durationMin,
          startTime: sessionStartedAt,
          endTime: new Date().toISOString(),
          clipsReviewedCount: clips.length,
          sessionKindLabel: "Practice session",
          purpose:
            planNotes.trim() ||
            "Practice session game plan with annotated frames for solo rehearsal.",
          logoDataUrl,
        }
      );
      const { uri: pdfUri } = await printHtmlToPdfFile(html);
      const saved = await savePracticeHistoryRecord(userId, {
        durationMin,
        sessionStartedAt,
        planTitle: planTitle.trim(),
        planNotes: planNotes.trim(),
        clips,
        shots,
        pdfUri,
      });
      onSaved?.(saved.pdfUri || pdfUri);
      onClose();
      Alert.alert(
        "Practice plan saved",
        "Saved under Past practice. Ending the session won't ask you to create another PDF.",
        [{ text: "OK" }]
      );
    } catch (e) {
      Alert.alert("PDF failed", e instanceof Error ? e.message : "Could not create practice plan.");
    } finally {
      setBusy(false);
    }
  }, [
    clips,
    durationMin,
    frames,
    onClose,
    onSaved,
    planNotes,
    planTitle,
    sessionStartedAt,
    trainerAbout,
    trainerImageKey,
    trainerName,
    trainerSpecialty,
    userId,
  ]);

  const footerPad = keyboardOpen
    ? Platform.OS === "android"
      ? keyboardHeight + Math.max(insets.bottom, 12)
      : Math.max(insets.bottom, 12)
    : insets.bottom + 12;
  const scrollBottomPad =
    100 +
    (keyboardOpen
      ? Platform.OS === "android"
        ? keyboardHeight
        : Math.min(keyboardHeight * 0.4, 180)
      : 0);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={[styles.root, { backgroundColor: c.surface, paddingTop: pageSheetPaddingTop(insets) }]}
        behavior={keyboardAvoidingBehavior()}
        keyboardVerticalOffset={pageSheetKeyboardOffset(insets)}
      >
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.heading, { color: c.text }]}>Practice PDF plan</Text>
            <Text style={[styles.sub, { color: c.textMuted }]}>
              {frames.length} frame{frames.length === 1 ? "" : "s"} · {durationMin} min · {clipSummary}
            </Text>
          </View>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <Icon name="close" size={26} color={c.text} />
          </Pressable>
        </View>
        <Text style={[styles.hint, { color: c.textMuted }]}>
          Same layout as a live lesson game plan: NetQwix logo and session info on page one, then each
          screenshot with its own title and description. Saved under Past practice only.
        </Text>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[styles.body, { paddingBottom: scrollBottomPad }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
        >
          <Text style={[styles.label, { color: c.textMuted }]}>Plan title</Text>
          <TextInput
            value={planTitle}
            onChangeText={setPlanTitle}
            placeholder="e.g. Serve drill review"
            placeholderTextColor={c.textMuted}
            style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.surfaceElevated }]}
            onFocus={() => scrollToFrame()}
          />
          <Text style={[styles.label, { color: c.textMuted }]}>Plan notes</Text>
          <TextInput
            value={planNotes}
            onChangeText={setPlanNotes}
            placeholder="What to reinforce next lesson…"
            placeholderTextColor={c.textMuted}
            multiline
            onFocus={() => scrollToFrame()}
            style={[
              styles.input,
              styles.notes,
              { color: c.text, borderColor: c.border, backgroundColor: c.surfaceElevated },
            ]}
          />

          <Text style={[styles.section, { color: c.textMuted }]}>
            Frames ({frames.length})
          </Text>
          {frames.length === 0 ? (
            <Text style={[styles.empty, { color: c.textMuted }]}>
              No screenshots yet. Capture during practice, then reopen this plan.
            </Text>
          ) : (
            <View style={styles.shotGrid}>
              {frames.map((frame, index) => (
                <View
                  key={frame.uri}
                  style={[
                    styles.shotCard,
                    { borderColor: c.border, backgroundColor: c.surfaceElevated },
                  ]}
                  onLayout={(e) => {
                    frameYRef.current[frame.uri] = e.nativeEvent.layout.y;
                  }}
                >
                  <View style={styles.shotHeader}>
                    <Text style={[styles.shotIndex, { color: c.brandNavy }]}>
                      Frame {index + 1}
                    </Text>
                    <Pressable
                      onPress={() => removeFrame(frame.uri)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove frame ${index + 1}`}
                    >
                      <Icon name="trash-outline" size={18} color={c.textMuted} />
                    </Pressable>
                  </View>
                  <Image source={{ uri: frame.uri }} style={styles.shotImage} />
                  <TextInput
                    value={frame.title}
                    onChangeText={(title) => updateFrame(frame.uri, { title })}
                    placeholder="Frame title"
                    placeholderTextColor={c.textMuted}
                    onFocus={() => scrollToFrame(frame.uri)}
                    style={[
                      styles.input,
                      styles.shotTitleInput,
                      { color: c.text, borderColor: c.border, backgroundColor: c.surface },
                    ]}
                  />
                  <TextInput
                    value={frame.description}
                    onChangeText={(description) =>
                      updateFrame(frame.uri, { description })
                    }
                    placeholder="Notes for this frame…"
                    placeholderTextColor={c.textMuted}
                    multiline
                    onFocus={() => scrollToFrame(frame.uri)}
                    style={[
                      styles.input,
                      styles.frameNotes,
                      { color: c.text, borderColor: c.border, backgroundColor: c.surface },
                    ]}
                  />
                </View>
              ))}
            </View>
          )}
        </ScrollView>
        <View
          style={[
            styles.footer,
            {
              paddingBottom: footerPad,
              backgroundColor: c.surface,
              borderTopColor: c.border,
            },
          ]}
        >
          <Pressable
            onPress={() => void exportAndSave()}
            disabled={busy || frames.length === 0}
            style={[
              styles.primary,
              {
                backgroundColor: c.brandNavy,
                opacity: busy || frames.length === 0 ? 0.55 : 1,
              },
            ]}
            accessibilityRole="button"
          >
            {busy ? (
              <ActivityIndicator color={c.brandTextOn} />
            ) : (
              <Text style={[styles.primaryText, { color: c.brandTextOn }]}>
                Create & save PDF ({frames.length})
              </Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function useStyles() {
  return useThemedStyles(() =>
    StyleSheet.create({
      root: { flex: 1 },
      header: {
        flexDirection: "row",
        alignItems: "flex-start",
        justifyContent: "space-between",
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        gap: space.sm,
      },
      heading: { ...typography.titleMd, fontWeight: "800" },
      sub: { ...typography.bodySm, marginTop: 4, lineHeight: 18 },
      hint: {
        ...typography.bodySm,
        paddingHorizontal: space.md,
        marginBottom: space.sm,
        lineHeight: 18,
      },
      body: { paddingHorizontal: space.md, gap: space.sm },
      label: { ...typography.label, fontWeight: "700", marginTop: space.sm },
      section: {
        ...typography.caption,
        fontWeight: "800",
        textTransform: "uppercase",
        letterSpacing: 0.5,
        marginTop: space.md,
      },
      input: {
        borderWidth: 1,
        borderRadius: radii.md,
        paddingHorizontal: space.md,
        paddingVertical: 12,
        ...typography.bodyMd,
      },
      notes: { minHeight: 88, textAlignVertical: "top" },
      frameNotes: { minHeight: 52, textAlignVertical: "top", fontSize: 13, paddingVertical: 8 },
      empty: { ...typography.bodyMd, lineHeight: 20, paddingVertical: space.md },
      shotGrid: {
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: "space-between",
        gap: space.sm,
      },
      shotCard: {
        width: "48.5%",
        borderWidth: 1,
        borderRadius: radii.lg,
        padding: space.sm,
        gap: 6,
        marginBottom: space.sm,
      },
      shotHeader: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
      },
      shotIndex: { ...typography.caption, fontWeight: "800" },
      shotImage: {
        width: "100%",
        aspectRatio: 16 / 10,
        borderRadius: radii.sm,
        backgroundColor: "#ddd",
      },
      shotTitleInput: { fontSize: 13, paddingVertical: 8 },
      footer: {
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        paddingHorizontal: space.md,
        paddingTop: space.sm,
        borderTopWidth: StyleSheet.hairlineWidth,
      },
      primary: {
        borderRadius: radii.lg,
        alignItems: "center",
        justifyContent: "center",
        minHeight: 48,
      },
      primaryText: { ...typography.bodyMd, fontWeight: "800" },
    })
  );
}
