import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  View,
  type TextInput,
  type TextInputInstance,
} from "react-native";

import {
  fetchSessionReport,
  requestCropImageUpload,
  saveScreenshotToReport,
} from "../meetingReportApi";
import { putFileToPresignedUrl } from "../../../lib/presignedPut";
import {
  extractPresignedPutUrl,
  resolvePresignedObjectKey,
} from "../../../lib/http/extractPresignedUrl";
import {
  parseReportScreenshotItems,
  reportScreenshotPreviewUrls,
  sanitizeGamePlanField,
  toReportDataPayload,
  upsertReportScreenshotCaptions,
  type ReportScreenshotItem,
} from "../reportDataUtils";
import {
  GAME_PLAN_FRAME_TITLE_MAX,
  GAME_PLAN_NOTES_MAX,
  GAME_PLAN_TITLE_MAX,
  clampGamePlanField,
} from "../gamePlanLimits";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { ReportImageCropModal } from "./ReportImageCropModal";
import { ScreenshotPdfPreview } from "./ScreenshotPdfPreview";
import { getLocalScreenshotUri, rememberLocalScreenshot } from "../screenshotLocalCache";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Button, Card, FormField, Icon, Skeleton } from "../../../components/ui";
import { KeyboardFormModal } from "../../../components/ui/KeyboardFormModal";
import { useKeyboardSheetInsets } from "../../../lib/keyboard/useKeyboardSheetInsets";
import {
  layout,
  meetingColors,
  radii,
  space,
  typography,
  useThemeColors,
  useThemedStyles,
} from "../../../theme";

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
  onClose: (opts?: { keepPending?: boolean }) => void;
  onSaved?: () => void;
  /** Fired when a caption save is queued waiting for the upload, and when it resolves. */
  onQueuedSaveChange?: (pending: boolean) => void;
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
  onQueuedSaveChange,
  onPreviewUriChange,
  onImageKeyUpdated,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const { keyboardOpen } = useKeyboardSheetInsets();
  const notesRef = useRef<TextInputInstance>(null);
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      header: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginBottom: space.md,
        paddingTop: space.sm,
      },
      headerThumb: {
        width: 56,
        height: 40,
        borderRadius: radii.sm,
        marginRight: space.sm,
      },
      headerTextWrap: { flex: 1, paddingRight: space.sm },
      headerTitle: {
        ...typography.titleSm,
        color: palette.text,
      },
      headerSub: {
        ...typography.caption,
        color: palette.textMuted,
        marginTop: 2,
        lineHeight: 17,
      },
      closeBtn: {
        width: layout.minTapTarget,
        height: layout.minTapTarget,
        borderRadius: radii.pill,
        backgroundColor: palette.surfaceMuted,
        alignItems: "center",
        justifyContent: "center",
      },
      previewSection: {
        marginBottom: space.sm,
        gap: space.xs,
      },
      previewMetaRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: space.sm,
      },
      frameLabel: {
        ...typography.overline,
        color: palette.brandNavy,
      },
      previewMetaHint: {
        ...typography.caption,
        color: palette.textMuted,
        flexShrink: 1,
        textAlign: "right",
      },
      previewCard: {
        overflow: "hidden",
        borderRadius: radii.lg,
      },
      previewInner: {
        width: "100%",
        position: "relative",
      },
      preview: {
        width: "100%",
        maxHeight: 340,
      },
      chip: {
        position: "absolute",
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: space.sm,
        paddingVertical: space.xs,
        borderRadius: radii.pill,
        backgroundColor: meetingColors.overlayStrong,
        minHeight: layout.minTapTarget,
      },
      chipCompact: {
        minHeight: 32,
        paddingVertical: 6,
      },
      chipTopLeft: { top: space.sm, left: space.sm },
      chipBottomRight: { bottom: space.sm, right: space.sm },
      chipOnMediaText: {
        ...typography.caption,
        fontWeight: "700",
        color: "#FFFFFF",
      },
      previewSkeleton: {
        width: "100%",
        borderRadius: radii.lg,
      },
      captionSection: {
        marginTop: space.lg,
        marginBottom: space.xs,
        ...typography.overline,
        color: palette.textMuted,
      },
      fieldGap: {
        marginTop: space.md,
      },
      fieldCount: { ...typography.caption, color: palette.textMuted },
      fieldCountAtLimit: { color: palette.danger, fontWeight: "700" },
      notesInput: {
        textAlignVertical: "top" as const,
        minHeight: 96,
      },
      // Keyboard open: keep notes compact so title + notes + footer fit above it.
      notesInputKeyboard: {
        minHeight: 72,
      },
      footer: {
        gap: space.sm,
      },
      uploadRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
      },
      uploadHint: { ...typography.caption, color: palette.textMuted, flex: 1 },
    })
  );
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [existingItems, setExistingItems] = useState<ReportScreenshotItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [previewAspect, setPreviewAspect] = useState(4 / 3);
  const [queuedSave, setQueuedSave] = useState<{ title: string; description: string } | null>(
    null
  );

  const persistScreenshot = useCallback(
    async (key: string, frameTitle: string, frameDescription: string) => {
      let reportData = [...existingItems];
      let planTitle = sanitizeGamePlanField(reportTitle);
      let planTopic = sanitizeGamePlanField(reportTopic);
      try {
        const res = await fetchSessionReport({
          sessions: sessionId,
          trainer: trainerId,
          trainee: traineeId,
        });
        const data = res?.data ?? res;
        reportData = parseReportScreenshotItems(data?.reportData);
        const existingTitle = sanitizeGamePlanField(data?.title);
        const existingTopic = sanitizeGamePlanField(
          data?.description ?? data?.topic
        );
        if (existingTitle) planTitle = existingTitle;
        if (existingTopic) planTopic = existingTopic;
        else if (!planTopic) planTopic = "";
      } catch {
        /* use cached list */
      }
      reportData = upsertReportScreenshotCaptions(
        reportData,
        key,
        frameTitle,
        frameDescription
      );
      await saveScreenshotToReport({
        sessions: sessionId,
        trainer: trainerId,
        trainee: traineeId,
        title: clampGamePlanField(planTitle, GAME_PLAN_TITLE_MAX, { singleLine: true }),
        topic: clampGamePlanField(planTopic, GAME_PLAN_NOTES_MAX),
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
        onQueuedSaveChange?.(false);
      } catch (e: unknown) {
        const msg = getApiErrorMessage(e, t("calling.screenshotDetails.saveFailedDefault"));
        Alert.alert(t("calling.screenshotDetails.saveFailed"), msg);
        setQueuedSave(null);
        onQueuedSaveChange?.(false);
      } finally {
        setSaving(false);
      }
    })();
  }, [imageKey, onQueuedSaveChange, persistScreenshot, queuedSave, t]);

  useEffect(() => {
    if (!visible) {
      setDescription("");
      setTitle("");
      setLocalPreview(null);
      // Don't clear queuedSave here — a caption save may still be waiting on the
      // upload to finish in the background after the trainer has already left.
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

  const frameIndex = useMemo(() => {
    if (!imageKey) return Math.max(1, existingItems.length + 1);
    const idx = existingItems.findIndex((item) => item.imageUrl === imageKey);
    return idx >= 0 ? idx + 1 : existingItems.length + 1;
  }, [existingItems, imageKey]);

  const remotePreview = imageKey ? reportScreenshotPreviewUrls(imageKey) : null;
  const previewUri =
    localPreview || previewUriProp || remotePreview?.primary || null;
  const previewFallback =
    imageKey && !localPreview && !previewUriProp
      ? remotePreview?.fallback
      : undefined;

  // The photo as captured on this device — first choice, so the preview is never a black box.
  const savedLocalUri = imageKey ? getLocalScreenshotUri(imageKey) : null;
  const uploaded = !!imageKey && !uploadPending;

  const handleClose = () => {
    Keyboard.dismiss();
    onClose();
  };

  const handleAdd = async () => {
    if (!previewUri && !imageKey) return;
    Keyboard.dismiss();
    if (uploadPending || !imageKey) {
      setQueuedSave({ title, description });
      onQueuedSaveChange?.(true);
      onClose({ keepPending: true });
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

  const addDisabled = saving || (!previewUri && !imageKey);
  const addLabel =
    uploadPending && !imageKey
      ? queuedSave
        ? t("calling.screenshotDetails.queued")
        : t("calling.screenshotDetails.saveWhenUpload")
      : t("calling.screenshotDetails.add");

  return (
    <>
      <KeyboardFormModal
        visible={visible}
        onClose={handleClose}
        presentationStyle="pageSheet"
        scrollBottomPadding={space.lg}
        footer={
          <View style={styles.footer}>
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
            <Button
              label={addLabel}
              variant="primary"
              loading={saving}
              disabled={addDisabled}
              onPress={() => void handleAdd()}
            />
          </View>
        }
      >
        <View style={styles.header}>
          {keyboardOpen && previewUri ? (
            <ScreenshotPdfPreview
              uri={previewUri}
              fallbackUri={previewFallback}
              localUri={savedLocalUri}
              style={styles.headerThumb}
              resizeMode="cover"
              compact
            />
          ) : null}
          <View style={styles.headerTextWrap}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {t("calling.screenshotDetails.modalTitle", {
                defaultValue: "Screenshot details",
              })}
            </Text>
            {keyboardOpen ? null : (
              <Text style={styles.headerSub} numberOfLines={2}>
                {t("calling.screenshotDetails.subtitle", {
                  defaultValue: "Add a title and a short note. They appear with this frame in the game plan PDF.",
                })}
              </Text>
            )}
          </View>
          <Pressable
            style={styles.closeBtn}
            onPress={handleClose}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={t("common.close", { defaultValue: "Close" })}
          >
            <Icon name="close" size={20} color={c.text} />
          </Pressable>
        </View>

        {keyboardOpen ? null : previewUri ? (
          <View style={styles.previewSection}>
            <View style={styles.previewMetaRow}>
              <Text style={styles.frameLabel}>
                {t("calling.screenshotGallery.frame", { index: frameIndex })}
              </Text>
              <Text style={styles.previewMetaHint} numberOfLines={2}>
                {t("calling.screenshotDetails.previewHint")}
              </Text>
            </View>
            <Card variant="outlined" padding={0} style={styles.previewCard}>
              <View style={styles.previewInner}>
                <ScreenshotPdfPreview
                  uri={previewUri}
                  fallbackUri={previewFallback}
                  localUri={savedLocalUri}
                  style={[styles.preview, { aspectRatio: previewAspect }]}
                  resizeMode="contain"
                  onSize={(w, h) => {
                    if (w > 0 && h > 0) setPreviewAspect(Math.min(2.4, Math.max(0.6, w / h)));
                  }}
                />
                <View
                  style={[styles.chip, styles.chipCompact, styles.chipTopLeft]}
                  pointerEvents="none"
                >
                  {uploaded ? (
                    <Icon name="checkmark-circle" size={14} color="#FFFFFF" />
                  ) : (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  )}
                  <Text style={styles.chipOnMediaText}>
                    {uploaded
                      ? t("calling.screenshotDetails.uploaded", { defaultValue: "Saved" })
                      : t("calling.screenshotDetails.uploadingChip", {
                          defaultValue: "Uploading…",
                        })}
                  </Text>
                </View>
                <Pressable
                  style={[styles.chip, styles.chipBottomRight]}
                  onPress={() => setCropOpen(true)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t("calling.screenshotDetails.crop")}
                >
                  <Icon name="crop-outline" size={18} color="#FFFFFF" />
                  <Text style={styles.chipOnMediaText}>{t("calling.screenshotDetails.crop")}</Text>
                </Pressable>
              </View>
            </Card>
          </View>
        ) : loading ? (
          <View style={styles.previewSection}>
            <Skeleton width="100%" height={220} radius={radii.lg} style={styles.previewSkeleton} />
          </View>
        ) : (
          <View style={styles.previewSection}>
            <Skeleton width="100%" height={220} radius={radii.lg} style={styles.previewSkeleton} />
            <Text style={styles.previewMetaHint}>
              {t("calling.screenshotDetails.loadingPreview")}
            </Text>
          </View>
        )}

        <Text style={styles.captionSection}>
          {t("calling.screenshotDetails.captionSection")}
        </Text>

        <FormField
          label={t("calling.screenshotDetails.titleLabel", { defaultValue: "Title" })}
          labelAdornment={
            <Text
              style={[
                styles.fieldCount,
                title.length >= GAME_PLAN_FRAME_TITLE_MAX && styles.fieldCountAtLimit,
              ]}
            >
              {"  "}
              {title.length}/{GAME_PLAN_FRAME_TITLE_MAX}
            </Text>
          }
          containerStyle={styles.fieldGap}
          placeholder={t("calling.screenshotDetails.frameTitlePlaceholder")}
          value={title}
          onChangeText={(v) =>
            setTitle(clampGamePlanField(v, GAME_PLAN_FRAME_TITLE_MAX, { singleLine: true }))
          }
          maxLength={GAME_PLAN_FRAME_TITLE_MAX}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => notesRef.current?.focus()}
          autoCorrect={false}
        />
        <FormField
          ref={notesRef}
          label={t("calling.screenshotDetails.notesLabel", { defaultValue: "Notes" })}
          labelAdornment={
            <Text
              style={[
                styles.fieldCount,
                description.length >= GAME_PLAN_NOTES_MAX && styles.fieldCountAtLimit,
              ]}
            >
              {"  "}
              {description.length}/{GAME_PLAN_NOTES_MAX}
            </Text>
          }
          containerStyle={styles.fieldGap}
          placeholder={t("calling.screenshotDetails.descriptionPlaceholder")}
          value={description}
          onChangeText={(v) => setDescription(clampGamePlanField(v, GAME_PLAN_NOTES_MAX))}
          maxLength={GAME_PLAN_NOTES_MAX}
          multiline
          numberOfLines={4}
          inputStyle={[styles.notesInput, keyboardOpen && styles.notesInputKeyboard]}
        />
      </KeyboardFormModal>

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
                  resolvePresignedObjectKey(presignBody, uploadUrl) ?? imageKey;
                await rememberLocalScreenshot(newKey, uri);
                onImageKeyUpdated?.(newKey);
                if (newKey !== imageKey) {
                  Alert.alert(
                    t("calling.screenshotDetails.cropSaved"),
                    t("calling.screenshotDetails.cropSavedBody")
                  );
                }
              } catch (e: unknown) {
                const msg =
                  e instanceof Error
                    ? e.message
                    : t("calling.screenshotDetails.cropFailedDefault");
                Alert.alert(t("calling.screenshotDetails.cropFailed"), msg);
              }
            } else {
              onPreviewUriChange?.(uri);
            }
          })();
          setCropOpen(false);
        }}
      />
    </>
  );
}
