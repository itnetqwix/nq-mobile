/**
 * Post-capture screenshot details — web `screenshotDetails.jsx` parity.
 */

import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";

import { getS3ImageUrl } from "../../../lib/imageUtils";
import { fetchSessionReport, requestCropImageUpload, saveScreenshotToReport } from "../meetingReportApi";
import { putFileToPresignedUrl } from "../../../lib/presignedPut";
import {
  extractPresignedFilename,
  extractPresignedPutUrl,
} from "../../../lib/http/extractPresignedUrl";
import {
  parseReportScreenshotItems,
  toReportDataPayload,
  type ReportScreenshotItem,
} from "../reportDataUtils";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { ReportImageCropModal } from "./ReportImageCropModal";
import { ScreenshotPdfPreview } from "./ScreenshotPdfPreview";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useOverlaySheetStyles } from "../../../lib/ui/useOverlaySheetStyles";
import {
  computeScrollKeyboardPadding,
  keyboardAvoidingBehavior,
} from "../../../lib/keyboard";
import { useKeyboardSheetInsets } from "../../../lib/keyboard/useKeyboardSheetInsets";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";

type Props = {
  visible: boolean;
  sessionId: string;
  trainerId: string;
  traineeId: string;
  imageKey: string | null;
  /** True while the frame is uploading to S3 in the background. */
  uploadPending?: boolean;
  /** Local file URI shown immediately after capture (before S3 CDN is ready). */
  previewUri?: string | null;
  reportTitle?: string;
  reportTopic?: string;
  onClose: () => void;
  onSaved?: () => void;
  /**
   * After crop (pre-upload): update preview and restart in-flight S3 upload.
   */
  onPreviewUriChange?: (uri: string) => void;
  /** After crop API replaces the S3 key on an already-uploaded frame. */
  onImageKeyUpdated?: (imageKey: string) => void;
};

export function SessionScreenshotDetailsModal({
  visible,
  sessionId,
  trainerId,
  traineeId,
  imageKey,
  uploadPending = false,
  previewUri: previewUriProp = null,
  reportTitle = "",
  reportTopic = "",
  onClose,
  onSaved,
  onPreviewUriChange,
  onImageKeyUpdated,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const overlay = useOverlaySheetStyles();
  const { keyboardOpen, keyboardHeight } = useKeyboardSheetInsets();
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      flex: { flex: 1 },
      closeBtn: {
        position: "absolute",
        top: 48,
        right: space.lg,
        zIndex: 10,
        width: 32,
        height: 32,
        borderRadius: radii.pill,
        backgroundColor: palette.brandNavy,
        alignItems: "center",
        justifyContent: "center",
      },
      body: {
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.md,
        padding: space.md,
        maxHeight: "85%",
        alignSelf: "center",
        width: "100%",
        maxWidth: 420,
      },
      preview: {
        width: "100%",
        height: 200,
        backgroundColor: palette.overlayVideo,
        borderRadius: radii.sm,
      },
      previewCompact: {
        height: 72,
      },
      toolRow: {
        flexDirection: "row",
        justifyContent: "flex-end",
        marginTop: space.sm,
        marginBottom: space.xs,
      },
      toolBtn: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.xs,
        paddingVertical: 6,
        paddingHorizontal: 10,
        borderRadius: radii.sm,
        borderWidth: 1,
        borderColor: palette.brandNavy,
      },
      toolBtnText: {
        ...typography.caption,
        fontWeight: "600",
        color: palette.brandNavy,
      },
      loadingText: {
        textAlign: "center",
        padding: 40,
        ...typography.bodySm,
        color: palette.textMuted,
      },
      input: {
        marginTop: space.sm + 4,
        borderWidth: 1,
        borderColor: palette.border,
        borderRadius: radii.sm,
        padding: 10,
        fontSize: 14,
        color: palette.text,
        minHeight: 44,
        textAlignVertical: "top",
      },
      addBtn: {
        marginTop: space.sm + 4,
        backgroundColor: palette.brandNavy,
        borderRadius: radii.sm,
        paddingVertical: 10,
        alignItems: "center",
      },
      addBtnDisabled: { opacity: 0.6 },
      addBtnText: { color: palette.brandTextOn, fontWeight: "700", fontSize: 15 },
      uploadRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginBottom: space.sm,
      },
      uploadHint: { ...typography.caption, color: palette.textMuted },
      scrollContent: {
        flexGrow: 1,
        justifyContent: "center",
      },
    })
  );
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [existingItems, setExistingItems] = useState<ReportScreenshotItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [queuedSave, setQueuedSave] = useState<{ title: string; description: string } | null>(
    null
  );

  const persistScreenshot = useCallback(
    async (key: string, frameTitle: string, frameDescription: string) => {
      let reportData = [...existingItems];
      try {
        const res = await fetchSessionReport({
          sessions: sessionId,
          trainer: trainerId,
          trainee: traineeId,
        });
        const data = res?.data ?? res;
        reportData = parseReportScreenshotItems(data?.reportData);
      } catch {
        /* use cached list */
      }
      const lastIdx = reportData.length - 1;
      if (lastIdx >= 0 && reportData[lastIdx]?.imageUrl === key) {
        reportData[lastIdx] = {
          ...reportData[lastIdx],
          title: frameTitle.trim(),
          description: frameDescription.trim(),
        };
      } else {
        reportData.push({
          title: frameTitle.trim(),
          description: frameDescription.trim(),
          imageUrl: key,
        });
      }
      await saveScreenshotToReport({
        sessions: sessionId,
        trainer: trainerId,
        trainee: traineeId,
        title: reportTitle || "Session notes",
        topic: reportTopic || reportTitle || "Session notes",
        reportData: toReportDataPayload(reportData),
      });
      setDescription("");
      setTitle("");
      onSaved?.();
      Keyboard.dismiss();
      onClose();
    },
    [
      existingItems,
      onClose,
      onSaved,
      reportTitle,
      reportTopic,
      sessionId,
      trainerId,
      traineeId,
    ]
  );

  useEffect(() => {
    if (!imageKey || !queuedSave) return;
    void (async () => {
      setSaving(true);
      try {
        await persistScreenshot(imageKey, queuedSave.title, queuedSave.description);
        setQueuedSave(null);
      } catch (e: unknown) {
        const msg = getApiErrorMessage(e, t("calling.screenshotDetails.saveFailedDefault"));
        Alert.alert(t("calling.screenshotDetails.saveFailed"), msg);
      } finally {
        setSaving(false);
      }
    })();
  }, [imageKey, persistScreenshot, queuedSave, t]);

  useEffect(() => {
    if (!visible) {
      setDescription("");
      setTitle("");
      setLocalPreview(null);
      setQueuedSave(null);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const res = await fetchSessionReport({
          sessions: sessionId,
          trainer: trainerId,
          trainee: traineeId,
        });
        const data = res?.data ?? res;
        if (!cancelled) {
          setExistingItems(parseReportScreenshotItems(data?.reportData));
        }
      } catch {
        if (!cancelled) setExistingItems([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, sessionId, trainerId, traineeId]);

  const previewUri =
    localPreview ||
    previewUriProp ||
    (imageKey ? getS3ImageUrl(imageKey) : null);

  const handleClose = () => {
    Keyboard.dismiss();
    onClose();
  };

  const handleAdd = async () => {
    if (!previewUri && !imageKey) return;
    Keyboard.dismiss();
    if (uploadPending || !imageKey) {
      setQueuedSave({ title, description });
      return;
    }
    setSaving(true);
    try {
      await persistScreenshot(imageKey, title, description);
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } }; message?: string };
      const msg =
        err?.response?.data?.message ??
        err?.message ??
        t("calling.screenshotDetails.saveFailedDefault");
      Alert.alert(t("calling.screenshotDetails.saveFailed"), msg);
    } finally {
      setSaving(false);
    }
  };

  const scrollRef = React.useRef<ScrollView>(null);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={keyboardAvoidingBehavior()}
        keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <View
            style={[
              overlay.backdrop,
              {
                justifyContent: keyboardOpen ? "flex-end" : "center",
                padding: space.md,
              },
            ]}
          >
            <Pressable style={styles.closeBtn} onPress={handleClose} hitSlop={12}>
              <Ionicons name="close" size={22} color={c.brandTextOn} />
            </Pressable>

            <ScrollView
              ref={scrollRef}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
              contentContainerStyle={[
                styles.scrollContent,
                keyboardOpen ? { justifyContent: "flex-end" } : null,
                {
                  paddingBottom: computeScrollKeyboardPadding({
                    keyboardOpen,
                    keyboardHeight,
                    safeBottom: space.md,
                    closedBottomPad: space.md,
                    footerSlot: 72,
                  }),
                },
              ]}
            >
              <View style={styles.body}>
                {previewUri ? (
                  <>
                    <ScreenshotPdfPreview
                      uri={previewUri}
                      style={[styles.preview, keyboardOpen && styles.previewCompact]}
                      resizeMode="contain"
                    />
                    {!keyboardOpen ? (
                    <View style={styles.toolRow}>
                      <Pressable
                        style={styles.toolBtn}
                        onPress={() => setCropOpen(true)}
                        disabled={!previewUri}
                      >
                        <Ionicons name="crop-outline" size={18} color={c.brandNavy} />
                        <Text style={styles.toolBtnText}>{t("calling.screenshotDetails.crop")}</Text>
                      </Pressable>
                    </View>
                    ) : null}
                  </>
                ) : loading ? (
                  <ActivityIndicator size="large" color={c.brandNavy} />
                ) : (
                  <Text style={styles.loadingText}>
                    {t("calling.screenshotDetails.loadingPreview")}
                  </Text>
                )}

                <TextInput
                  style={styles.input}
                  placeholder={t("calling.screenshotDetails.frameTitlePlaceholder")}
                  placeholderTextColor={c.textMuted}
                  value={title}
                  onChangeText={setTitle}
                  onFocus={() => scrollRef.current?.scrollToEnd({ animated: true })}
                />
                <TextInput
                  style={styles.input}
                  placeholder={t("calling.screenshotDetails.descriptionPlaceholder")}
                  placeholderTextColor={c.textMuted}
                  multiline
                  numberOfLines={3}
                  value={description}
                  onChangeText={setDescription}
                  blurOnSubmit
                  returnKeyType="done"
                  onSubmitEditing={Keyboard.dismiss}
                  onFocus={() => scrollRef.current?.scrollToEnd({ animated: true })}
                />

                {uploadPending && !imageKey ? (
                  <View style={styles.uploadRow}>
                    <ActivityIndicator color={c.brandNavy} size="small" />
                    <Text style={styles.uploadHint}>
                      {queuedSave
                        ? t("calling.screenshotDetails.uploadingQueued")
                        : t("calling.screenshotDetails.uploading")}
                    </Text>
                  </View>
                ) : null}
                <Pressable
                  style={[
                    styles.addBtn,
                    (saving || (!previewUri && !imageKey)) && styles.addBtnDisabled,
                  ]}
                  onPress={() => void handleAdd()}
                  disabled={saving || (!previewUri && !imageKey)}
                >
                  {saving ? (
                    <ActivityIndicator color={c.brandTextOn} />
                  ) : (
                    <Text style={styles.addBtnText}>
                      {uploadPending && !imageKey
                        ? queuedSave
                          ? t("calling.screenshotDetails.queued")
                          : t("calling.screenshotDetails.saveWhenUpload")
                        : t("calling.screenshotDetails.add")}
                    </Text>
                  )}
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>

      <ReportImageCropModal
        visible={cropOpen && !!previewUri}
        imageUri={previewUri ?? ""}
        onClose={() => setCropOpen(false)}
        onCropped={(uri) => {
          setLocalPreview(uri);
          void (async () => {
            if (imageKey) {
              try {
                const presignBody = await requestCropImageUpload({
                  sessions: sessionId,
                  trainer: trainerId,
                  trainee: traineeId,
                  oldFile: imageKey,
                });
                const uploadUrl = extractPresignedPutUrl(presignBody);
                if (!uploadUrl) throw new Error("Could not prepare crop upload.");
                await putFileToPresignedUrl(uploadUrl, uri, "image/jpeg");
                const newKey =
                  extractPresignedFilename(presignBody) ??
                  extractPresignedFilename(
                    (presignBody as { data?: unknown })?.data
                  ) ??
                  imageKey;
                onImageKeyUpdated?.(newKey);
                if (newKey !== imageKey) {
                  Alert.alert(
                    t("calling.screenshotDetails.cropSaved"),
                    t("calling.screenshotDetails.cropSavedBody")
                  );
                }
              } catch (e: unknown) {
                const msg =
                  e instanceof Error ? e.message : t("calling.screenshotDetails.cropFailedDefault");
                Alert.alert(t("calling.screenshotDetails.cropFailed"), msg);
              }
            } else {
              onPreviewUriChange?.(uri);
            }
          })();
          setCropOpen(false);
        }}
      />
    </Modal>
  );
}
