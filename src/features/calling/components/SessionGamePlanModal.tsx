/**
 * Post-call game plan — web `reportModal.jsx` parity with improved mobile UX.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Keyboard,
  LayoutAnimation,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
  type ViewInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import * as FileSystem from "expo-file-system/legacy";
import { apiClient } from "../../../api/client";
import { fetchStorageInfo } from "../../home/api/homeApi";
import { API_ROUTES } from "../../../config/apiRoutes";
import { useAuth } from "../../auth/context/AuthContext";
import { pickProfileImageKey } from "../../../lib/profileImage";
import { putFileToPresignedUrl } from "../../../lib/presignedPut";
import {
  extractPresignedPutUrl,
  resolvePresignedObjectKey,
} from "../../../lib/http/extractPresignedUrl";
import {
  fetchSessionReport,
  removeReportImage,
  requestCropImageUpload,
  retryGamePlanPdf,
  saveSessionGamePlan,
} from "../meetingReportApi";
import { fetchMeetingSession } from "../../home/api/homeApi";
import { fetchSessionJoinReadiness, fetchSessionTimeline } from "../sessionLiveApi";
import type { GamePlanSessionMetaInput } from "../gamePlanSessionMeta";
import { getNetQwixLogoDataUrl } from "../gamePlanBrandLogo";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { LockerViewerModal } from "../../dashboard/components/locker/LockerViewerModal";
import { ReportImageCropModal } from "./ReportImageCropModal";
import { ScreenshotPdfPreview } from "./ScreenshotPdfPreview";
import {
  forgetPdfImageCache,
  mergeReportScreenshotItems,
  normalizeReportImageKeys,
  parseReportScreenshotItems,
  PDF_FRAME_IMAGE_MISSING_PLACEHOLDER,
  reportScreenshotPreviewUrls,
  reportScreenshotUrl,
  resolveBase64DataUrlsForPdf,
  sanitizeGamePlanField,
  type ReportScreenshotItem,
  toReportDataPayload,
} from "../reportDataUtils";
import { buildGamePlanPdfHtml } from "../gamePlanPdfHtml";
import {
  forgetLocalScreenshot,
  getLocalScreenshotUri,
  rememberLocalScreenshot,
} from "../screenshotLocalCache";
import {
  GAME_PLAN_FRAME_TITLE_MAX,
  GAME_PLAN_NOTES_MAX,
  GAME_PLAN_TITLE_MAX,
  clampGamePlanField,
  clampGamePlanItems,
} from "../gamePlanLimits";
import {
  clearGamePlanDraft,
  markGamePlanEditorActive,
  readGamePlanDraft,
  syncGamePlanDraft,
  writeGamePlanDraft,
  type GamePlanLocalDraft,
} from "../gamePlanDraftStore";
import { shouldGenerateClientGamePlanPdf, shouldUseServerGamePlanPdfStitch } from "../gamePlanPdfStrategy";
import { isPdfPrintAvailable, printHtmlToPdfFile } from "../pdfPrint";
import { sendChatTextMessage } from "../../chats/lib/sendChatText";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import {
  pageSheetPaddingTop,
  useOverlaySheetStyles,
} from "../../../lib/ui/useOverlaySheetStyles";
import {
  keyboardFooterLift,
  useAndroidKeyboardOverlap,
} from "../../../lib/keyboard";
import { useKeyboardSheetInsets } from "../../../lib/keyboard/useKeyboardSheetInsets";
import { layout, radii, space, themedShadow, typography, useTheme, useThemeColors, useThemedStyles } from "../../../theme";
import { Icon, Skeleton } from "@/components/ui";

type Props = {
  visible: boolean;
  sessionId: string;
  trainerId: string;
  traineeId: string;
  trainerName?: string;
  traineeName?: string;
  /** Edit an existing locker plan (no post-call chat flow). */
  lockerEdit?: boolean;
  /** PDF Preview CTA — off during live lesson; on for locker edits. */
  allowPdfPreview?: boolean;
  /** Capture keys that may finish uploading after the report was fetched. */
  extraKeys?: string[];
  /**
   * Post-call trainer flow: Discard / Save Draft / Publish and notify,
   * then parent advances to rating.
   */
  postCallFlow?: boolean;
  onDiscard?: () => void;
  onSaved?: () => void;
  onClose: () => void;
};

const DEFAULT_SHOT_ASPECT = 4 / 3;

export function SessionGamePlanModal({
  visible,
  sessionId,
  trainerId,
  traineeId,
  trainerName,
  traineeName,
  lockerEdit = false,
  allowPdfPreview,
  extraKeys = [],
  postCallFlow = false,
  onDiscard,
  onSaved,
  onClose,
}: Props) {
  const showPdfPreview = allowPdfPreview ?? lockerEdit;
  const { t } = useAppTranslation();
  const { user: authUser } = useAuth();
  const c = useThemeColors();
  const { scheme } = useTheme();
  const isDark = scheme === "dark";
  const overlay = useOverlaySheetStyles();
  const insets = useSafeAreaInsets();
  const { keyboardOpen, keyboardHeight } = useKeyboardSheetInsets();
  const rootRef = useRef<ViewInstance>(null);
  const { overlap, onLayout } = useAndroidKeyboardOverlap(rootRef);
  // Animate the footer up/down with the keyboard instead of snapping.
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    LayoutAnimation.configureNext(LayoutAnimation.create(220, "easeInEaseOut", "opacity"));
  }, [keyboardOpen]);
  const lift = keyboardFooterLift({
    platform: Platform.OS,
    keyboardOpen,
    keyboardHeight,
    measuredOverlap: overlap,
  });
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      flex: { flex: 1 },
      header: {
        flexDirection: "row",
        alignItems: "flex-start",
        paddingHorizontal: space.md,
        paddingBottom: space.sm,
        gap: space.sm,
        backgroundColor: palette.surfaceElevated,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: palette.border,
      },
      headerText: { flex: 1 },
      closeBtn: { padding: space.xs },
      heading: { ...typography.titleMd, fontWeight: "800", color: palette.text },
      sub: {
        marginTop: 6,
        ...typography.bodySm,
        color: palette.textMuted,
        lineHeight: 20,
      },
      scroll: { flex: 1 },
      scrollContent: { paddingHorizontal: space.md, paddingBottom: space.md },
      sectionLabel: {
        ...typography.caption,
        fontWeight: "800",
        color: palette.textMuted,
        textTransform: "uppercase",
        letterSpacing: 0.6,
        marginBottom: 10,
        marginTop: space.xs,
      },
      input: {
        borderWidth: 1,
        borderColor: palette.border,
        borderRadius: radii.md,
        paddingHorizontal: 14,
        paddingVertical: 12,
        fontSize: 15,
        color: palette.text,
        backgroundColor: palette.background,
        marginBottom: space.md,
      },
      inputMulti: { minHeight: 84, textAlignVertical: "top" },
      emptyCard: {
        alignItems: "center",
        padding: space.lg,
      },
      emptyTitle: {
        marginTop: space.sm + 4,
        ...typography.bodyMd,
        fontWeight: "700",
        color: palette.text,
      },
      emptyBody: {
        marginTop: space.sm,
        ...typography.caption,
        color: palette.textMuted,
        textAlign: "center",
        lineHeight: 19,
      },
      planCard: {
        padding: space.md,
        gap: 0,
      },
      fieldLabelRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginBottom: 6,
      },
      fieldLabel: {
        ...typography.caption,
        fontWeight: "700",
        color: palette.text,
      },
      fieldCount: { ...typography.caption, color: palette.textMuted },
      fieldCountAtLimit: { color: palette.danger, fontWeight: "700" },
      inputLast: { marginBottom: 0 },
      sectionHeaderRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginTop: space.lg,
        marginBottom: 10,
      },
      sectionLabelInline: { marginBottom: 0, marginTop: 0 },
      countPill: {
        minWidth: 22,
        paddingHorizontal: 7,
        paddingVertical: 2,
        borderRadius: radii.pill,
        backgroundColor: palette.surfaceMuted,
        alignItems: "center",
      },
      countPillText: { ...typography.caption, fontWeight: "800", color: palette.text },
      sectionHint: {
        ...typography.caption,
        color: palette.textMuted,
        flex: 1,
        textAlign: "right",
      },
      emptyIcon: {
        width: 56,
        height: 56,
        borderRadius: 28,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.surfaceMuted,
      },
      shotList: { gap: space.md },
      shotCard: {
        padding: space.md,
        gap: 0,
      },
      shotHeader: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginBottom: space.sm + 2,
      },
      frameBadge: {
        width: 26,
        height: 26,
        borderRadius: 13,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.brandNavy,
      },
      frameBadgeText: { ...typography.caption, fontWeight: "800", color: palette.brandTextOn },
      frameLabel: { ...typography.label, fontWeight: "700", color: palette.text, flexShrink: 1 },
      shotToolbarSpacer: { flex: 1 },
      iconBtn: {
        width: layout.minTapTarget,
        height: layout.minTapTarget,
        borderRadius: layout.minTapTarget / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.surfaceMuted,
      },
      iconBtnDisabled: { opacity: 0.45 },
      iconBtnDanger: { backgroundColor: palette.dangerSubtle ?? palette.surfaceMuted },
      shotImage: {
        width: "100%",
        borderRadius: radii.md,
        marginBottom: space.sm + 4,
      },
      shotNotes: {
        minHeight: 64,
        marginBottom: 0,
        fontSize: 14,
        paddingVertical: 10,
        textAlignVertical: "top",
      },
      shotTitleInput: {
        marginBottom: space.sm + 2,
        fontSize: 14,
        paddingVertical: 10,
      },
      draftBanner: {
        paddingVertical: space.sm,
        paddingHorizontal: space.sm + 4,
        borderRadius: radii.sm,
        backgroundColor: palette.warningSubtle,
        borderWidth: 1,
        borderColor: palette.warning,
      },
      draftBannerText: {
        ...typography.caption,
        fontWeight: "600",
        color: palette.warningText,
        textAlign: "center",
      },
      footer: {
        paddingHorizontal: space.md,
        paddingTop: space.sm,
        gap: space.sm,
        backgroundColor: palette.background,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: palette.border,
        ...themedShadow("lg", isDark),
      },
      // While typing, keep only the primary action so inputs stay visible above the keyboard.
      footerHidden: { display: "none" },
      footerSecondaryRow: {
        flexDirection: "row",
        gap: space.sm,
      },
      footerSecondaryBtn: {
        flex: 1,
        paddingVertical: space.sm + 2,
        borderRadius: radii.md,
        borderWidth: 1,
        borderColor: palette.border,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.surfaceElevated,
        minHeight: 44,
      },
      footerSecondaryText: {
        color: palette.text,
        fontWeight: "600",
        fontSize: 13,
        textAlign: "center",
      },
      btnPrimary: {
        paddingVertical: 14,
        borderRadius: radii.md,
        backgroundColor: palette.brandNavy,
        alignItems: "center",
      },
      btnPrimaryText: { color: palette.brandTextOn, fontWeight: "700", fontSize: 15 },
      btnDisabled: { opacity: 0.55 },
      btnPreviewOutline: {
        borderColor: palette.brandNavy,
      },
      btnPreviewText: { color: palette.brandNavy, fontWeight: "700", fontSize: 13 },
    })
  );
  const [title, setTitle] = useState("");
  const [topic, setTopic] = useState("");
  const [reportItems, setReportItems] = useState<ReportScreenshotItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingAction, setSavingAction] = useState<
    null | "draft" | "publish" | "publish_notify" | "preview"
  >(null);
  const saving = savingAction != null;
  const [saveStep, setSaveStep] = useState<"idle" | "pdf" | "upload" | "report">("idle");
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [sessionMeta, setSessionMeta] = useState<GamePlanSessionMetaInput | null>(null);
  const [publishStatus, setPublishStatus] = useState<"draft" | "published" | null>(null);
  const [cropIndex, setCropIndex] = useState<number | null>(null);
  /** Natural aspect per screenshot so each tile is shown at its real shape (no crop, no stretch). */
  const [shotAspects, setShotAspects] = useState<Record<string, number>>({});
  const noteShotSize = useCallback((key: string, w: number, h: number) => {
    if (!(w > 0) || !(h > 0)) return;
    // Side-by-side dual frames are wide, tall phone frames narrow — keep both readable.
    const next = Math.min(2.4, Math.max(0.6, w / h));
    setShotAspects((prev) =>
      Math.abs((prev[key] ?? 0) - next) < 0.01 ? prev : { ...prev, [key]: next }
    );
  }, []);
  const [cropUri, setCropUri] = useState<string | null>(null);

  // Load reruns must not depend on profile/name props — reruns used to wipe typed text.
  const loadCtxRef = useRef({ trainerName, traineeName, authUser });
  const extraKeysRef = useRef(extraKeys);
  useEffect(() => {
    loadCtxRef.current = { trainerName, traineeName, authUser };
    extraKeysRef.current = extraKeys;
  }, [trainerName, traineeName, authUser, extraKeys]);

  /** JSON of the last state known to be on the server; autosave skips when equal. */
  const baselineRef = useRef<string | null>(null);
  const loadFailedRef = useRef(false);
  const [hydrated, setHydrated] = useState(false);

  const snapshotOf = (t: string, tp: string, items: ReportScreenshotItem[]) =>
    JSON.stringify({
      t: t.trim(),
      tp: tp.trim(),
      i: items.map((x) => [x.imageUrl, x.title ?? "", x.description ?? ""]),
    });

  const buildDraft = (
    t: string,
    tp: string,
    items: ReportScreenshotItem[]
  ): GamePlanLocalDraft => ({
    sessionId,
    trainerId,
    traineeId,
    title: t,
    topic: tp,
    items: toReportDataPayload(items),
    wasPublished: publishStatus === "published",
    updatedAt: Date.now(),
  });

  const load = useCallback(async () => {
    setLoading(true);
    setHydrated(false);
    const { trainerName, traineeName, authUser } = loadCtxRef.current;
    const local = await readGamePlanDraft(sessionId);
    try {
      const [res, timeline, sessionRow, readiness] = await Promise.all([
        fetchSessionReport({
          sessions: sessionId,
          trainer: trainerId,
          trainee: traineeId,
        }),
        fetchSessionTimeline(sessionId).catch(() => null),
        fetchMeetingSession(sessionId).catch(() => null),
        fetchSessionJoinReadiness(sessionId).catch(() => null),
      ]);
      const data = res?.data ?? res;
      const serverItems = parseReportScreenshotItems(data?.reportData);
      const liveItems = mergeReportScreenshotItems(serverItems, extraKeysRef.current);
      const serverTitle = sanitizeGamePlanField(data?.title);
      const serverTopic = sanitizeGamePlanField(data?.description);
      baselineRef.current = snapshotOf(serverTitle, serverTopic, liveItems);
      loadFailedRef.current = false;
      const serverUpdatedMs = data?.updatedAt ? new Date(data.updatedAt).getTime() : 0;
      const restore =
        local &&
        local.updatedAt > serverUpdatedMs &&
        snapshotOf(local.title, local.topic, local.items) !== baselineRef.current;
      if (restore) {
        setTitle(clampGamePlanField(local.title, GAME_PLAN_TITLE_MAX, { singleLine: true }));
        setTopic(clampGamePlanField(local.topic, GAME_PLAN_NOTES_MAX));
        setReportItems(
          clampGamePlanItems(
            mergeReportScreenshotItems(
              local.items,
              liveItems.map((i) => i.imageUrl)
            )
          )
        );
        Alert.alert(
          t("calling.gamePlan.restoredTitle", { defaultValue: "Unsaved edits restored" }),
          t("calling.gamePlan.restoredBody", {
            defaultValue: "We restored the game plan edits saved on this device.",
          })
        );
      } else {
        if (local) void clearGamePlanDraft(sessionId);
        setReportItems(clampGamePlanItems(liveItems));
        setTitle(clampGamePlanField(serverTitle, GAME_PLAN_TITLE_MAX, { singleLine: true }));
        setTopic(clampGamePlanField(serverTopic, GAME_PLAN_NOTES_MAX));
      }
      const ps = data?.publish_status;
      setPublishStatus(ps === "draft" || ps === "published" ? ps : null);

      const trainerInfo = (sessionRow?.trainer_info ?? {}) as Record<string, unknown>;
      const traineeInfo = (sessionRow?.trainee_info ?? {}) as Record<string, unknown>;
      const resolvedTrainerName =
        trainerName?.trim() ||
        String(trainerInfo.fullname ?? trainerInfo.fullName ?? "").trim() ||
        undefined;
      const resolvedTraineeName =
        traineeName?.trim() ||
        String(traineeInfo.fullname ?? traineeInfo.fullName ?? "").trim() ||
        undefined;

      const durationMinutesRaw =
        sessionRow?.duration_minutes ??
        readiness?.duration_minutes ??
        null;
      const durationMinutes =
        typeof durationMinutesRaw === "number" &&
        Number.isFinite(durationMinutesRaw) &&
        durationMinutesRaw > 0
          ? durationMinutesRaw
          : null;

      const authId = String((authUser as any)?._id ?? (authUser as any)?.id ?? "");
      const authTz =
        typeof (authUser as any)?.time_zone === "string"
          ? String((authUser as any).time_zone).trim()
          : "";

      const bookingTz =
        (typeof sessionRow?.time_zone === "string" && sessionRow.time_zone.trim()) ||
        (typeof readiness?.time_zone === "string" && readiness.time_zone.trim()) ||
        null;
      const trainerTz =
        (typeof trainerInfo.time_zone === "string" && trainerInfo.time_zone.trim()) ||
        (typeof sessionRow?.trainer_timezone === "string" &&
          sessionRow.trainer_timezone.trim()) ||
        (typeof (trainerInfo.extraInfo as any)?.availabilityInfo?.timeZone === "string"
          ? String((trainerInfo.extraInfo as any).availabilityInfo.timeZone).trim()
          : "") ||
        (authId && authId === String(trainerId) ? authTz : "") ||
        null;
      const traineeTz =
        (typeof traineeInfo.time_zone === "string" && traineeInfo.time_zone.trim()) ||
        (typeof (traineeInfo.extraInfo as any)?.availabilityInfo?.timeZone === "string"
          ? String((traineeInfo.extraInfo as any).availabilityInfo.timeZone).trim()
          : "") ||
        (authId && authId === String(traineeId) ? authTz : "") ||
        bookingTz;

      setSessionMeta({
        sessionId,
        startTime:
          timeline?.startTimeUtc ??
          sessionRow?.start_time ??
          timeline?.bookedDate ??
          sessionRow?.booked_date ??
          null,
        endTime: timeline?.endTimeUtc ?? sessionRow?.end_time ?? null,
        durationMinutes,
        totalExtendedMinutes: timeline?.extensions?.reduce(
          (n, e) => n + Number(e.minutes ?? 0),
          0
        ),
        isInstant: timeline?.isInstant ?? !!sessionRow?.is_instant,
        timeZone: bookingTz,
        trainerTimeZone: trainerTz || bookingTz,
        traineeTimeZone: traineeTz || bookingTz,
        trainerName: resolvedTrainerName,
        traineeName: resolvedTraineeName,
        firstPublishedAt: data?.first_published_at ?? null,
        updatedAt: data?.updatedAt ?? null,
      });
    } catch {
      // Never drop device-saved edits on a failed GET.
      loadFailedRef.current = true;
      baselineRef.current = null;
      setTitle(clampGamePlanField(local?.title, GAME_PLAN_TITLE_MAX, { singleLine: true }));
      setTopic(clampGamePlanField(local?.topic, GAME_PLAN_NOTES_MAX));
      setReportItems(
        clampGamePlanItems(
          mergeReportScreenshotItems(local?.items ?? [], extraKeysRef.current)
        )
      );
      if (local) {
        Alert.alert(
          t("calling.gamePlan.offlineRestoredTitle", { defaultValue: "Offline" }),
          t("calling.gamePlan.offlineRestoredBody", {
            defaultValue:
              "Could not reach the server — showing your edits saved on this device.",
          })
        );
      }
    } finally {
      setLoading(false);
      setHydrated(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, trainerId, traineeId]);

  useEffect(() => {
    if (!visible || !hydrated || extraKeys.length === 0) return;
    setReportItems((prev) => mergeReportScreenshotItems(prev, extraKeys));
  }, [visible, hydrated, extraKeys]);

  useEffect(() => {
    if (visible) void load();
  }, [visible, load]);

  // Autosave every edit to this device until the server confirms a save.
  const latestDraftRef = useRef<GamePlanLocalDraft | null>(null);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelAutosave = () => {
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = null;
  };
  useEffect(() => {
    cancelAutosave();
    if (!visible || !hydrated) {
      latestDraftRef.current = null;
      return;
    }
    if (snapshotOf(title, topic, reportItems) === baselineRef.current) {
      latestDraftRef.current = null;
      return;
    }
    const draft = buildDraft(title, topic, reportItems);
    latestDraftRef.current = draft;
    autosaveTimerRef.current = setTimeout(() => void writeGamePlanDraft(draft), 400);
    return cancelAutosave;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, hydrated, title, topic, reportItems]);

  // Flush the pending debounce when the app backgrounds or the editor unmounts.
  useEffect(() => {
    if (!visible) return;
    markGamePlanEditorActive(sessionId, true);
    const flush = () => {
      if (latestDraftRef.current) void writeGamePlanDraft(latestDraftRef.current);
    };
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") flush();
    });
    return () => {
      flush();
      sub.remove();
      markGamePlanEditorActive(sessionId, false);
    };
  }, [visible, sessionId]);

  /**
   * Leaving with unsaved edits: keep them on the device and push a server draft
   * in the background. Published plans stay local-only (a draft save would unpublish).
   */
  const keepUnsavedAsDraft = () => {
    const draft = latestDraftRef.current;
    if (!draft) return;
    cancelAutosave();
    latestDraftRef.current = null;
    void (async () => {
      await writeGamePlanDraft(draft);
      if (draft.wasPublished) return;
      await syncGamePlanDraft(draft);
    })();
  };

  const handleClose = () => {
    keepUnsavedAsDraft();
    onClose();
  };

  const handleDiscard = () => {
    keepUnsavedAsDraft();
    onDiscard?.();
  };

  const updateItemField = (
    index: number,
    field: "description" | "title",
    value: string
  ) => {
    setReportItems((prev) => {
      const next = [...prev];
      if (!next[index]) return prev;
      const clamped =
        field === "title"
          ? clampGamePlanField(value, GAME_PLAN_FRAME_TITLE_MAX, { singleLine: true })
          : clampGamePlanField(value, GAME_PLAN_NOTES_MAX);
      next[index] = { ...next[index], [field]: clamped };
      return next;
    });
  };

  const moveShot = (index: number, dir: -1 | 1) => {
    setReportItems((prev) => {
      const next = [...prev];
      const target = index + dir;
      if (target < 0 || target >= next.length) return prev;
      const tmp = next[index];
      next[index] = next[target];
      next[target] = tmp;
      return next;
    });
  };

  const removeShot = (index: number) => {
    const item = reportItems[index];
    if (!item?.imageUrl) return;
    Alert.alert(t("calling.gamePlan.removeFrameTitle"), t("calling.gamePlan.removeFrameBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("calling.gamePlan.remove"),
        style: "destructive",
        onPress: () => {
          void (async () => {
            try {
              await removeReportImage({
                sessions: sessionId,
                trainer: trainerId,
                trainee: traineeId,
                filename: item.imageUrl,
              });
              forgetLocalScreenshot(item.imageUrl);
              setReportItems((prev) => prev.filter((_, i) => i !== index));
            } catch (e: unknown) {
              const msg =
                e instanceof Error ? e.message : t("calling.gamePlan.removeFailedDefault");
              Alert.alert(t("calling.gamePlan.removeFailed"), msg);
            }
          })();
        },
      },
    ]);
  };

  const uploadCroppedFrame = async (index: number, oldFile: string, localUri: string) => {
    const presignBody = await requestCropImageUpload({
      sessions: sessionId,
      trainer: trainerId,
      trainee: traineeId,
      oldFile,
    });
    const uploadUrl = extractPresignedPutUrl(presignBody);
    if (!uploadUrl) throw new Error("Could not prepare crop upload.");
    await putFileToPresignedUrl(uploadUrl, localUri, "image/jpeg");
    const newKey =
      resolvePresignedObjectKey(presignBody, uploadUrl) ?? oldFile;
    forgetPdfImageCache(newKey);
    // The cropped photo is on this device already — show it instead of a possibly stale CDN copy.
    await rememberLocalScreenshot(newKey, localUri);
    setShotAspects((prev) => {
      const { [newKey]: _drop, ...rest } = prev;
      return rest;
    });
    setReportItems((prev) => {
      const next = [...prev];
      if (!next[index]) return prev;
      next[index] = { ...next[index], imageUrl: newKey };
      return next;
    });
  };

  const buildPlanPdf = useCallback(async () => {
    const payloadItems = toReportDataPayload(reportItems);
    if (!payloadItems.length) throw new Error("Add at least one screenshot to preview the PDF.");
    const keys = payloadItems.map((i) => i.imageUrl);
    const resolved = await resolveBase64DataUrlsForPdf(keys);
    if (!resolved.some(Boolean)) {
      throw new Error("Could not load screenshots for the PDF. Check your connection and try again.");
    }
    const missing = resolved.filter((url) => !url).length;
    const dataUrls = resolved.map(
      (url) => url ?? PDF_FRAME_IMAGE_MISSING_PLACEHOLDER
    );
    const logoDataUrl = await getNetQwixLogoDataUrl();
    const u = authUser as Record<string, unknown> | null | undefined;
    const extra =
      u?.extraInfo && typeof u.extraInfo === "object"
        ? (u.extraInfo as Record<string, unknown>)
        : null;
    const trainerAbout = String(
      extra?.about ?? u?.about ?? u?.bio ?? ""
    ).trim();
    const trainerSpecialty = String(
      u?.category ?? extra?.specialty ?? extra?.speciality ?? ""
    ).trim();
    const photoKey = pickProfileImageKey(authUser);
    const trainerImageDataUrl = photoKey
      ? (await resolveBase64DataUrlsForPdf([photoKey]))[0]
      : null;
    const html = buildGamePlanPdfHtml(
      dataUrls,
      clampGamePlanField(title.trim() || "Session", GAME_PLAN_TITLE_MAX, { singleLine: true }),
      clampGamePlanField(topic.trim(), GAME_PLAN_NOTES_MAX),
      payloadItems,
      {
        ...sessionMeta,
        sessionId,
        trainerName,
        traineeName,
        trainerAbout: trainerAbout || undefined,
        trainerSpecialty: trainerSpecialty || undefined,
        trainerImageDataUrl,
        logoDataUrl,
      }
    );
    const printed = await printHtmlToPdfFile(html);
    return { ...printed, missing };
  }, [reportItems, title, topic, trainerName, traineeName, sessionMeta, sessionId, authUser]);

  const runServerPdfRetry = useCallback(async () => {
    try {
      await retryGamePlanPdf({
        sessions: sessionId,
        trainer: trainerId,
        trainee: traineeId,
      });
      Alert.alert(t("calling.gamePlan.pdfRetryStarted"), t("calling.gamePlan.pdfRetryBody"));
    } catch (e: unknown) {
      const msg = getApiErrorMessage(e, t("calling.gamePlan.retryFailedDefault"));
      Alert.alert(t("calling.gamePlan.retryFailed"), msg);
    }
  }, [sessionId, trainerId, traineeId, t]);

  const previewPdf = async () => {
    if (!title.trim()) {
      Alert.alert(
        t("calling.gamePlan.titleRequired"),
        t("calling.gamePlan.titleRequiredPreview")
      );
      return;
    }
    setPreviewBusy(true);
    try {
      const { uri, missing } = await buildPlanPdf();
      setPreviewUri(uri);
      if (missing > 0) {
        Alert.alert(
          t("calling.gamePlan.partialPreview"),
          t("calling.gamePlan.partialPreviewBody", { count: missing })
        );
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : t("calling.gamePlan.previewFailedDefault");
      Alert.alert(t("calling.gamePlan.previewFailed"), msg);
    } finally {
      setPreviewBusy(false);
    }
  };

  /**
   * The server posts the "Game plan ready" card (with the viewer link) to both
   * participants once the PDF exists, so chat only carries the coach's own notes.
   */
  const sendSummaryToChat = useCallback(
    async (notes: string) => {
      const trimmed = notes.trim();
      if (!trimmed) return;
      await sendChatTextMessage({ receiverId: traineeId, content: trimmed });
    },
    [traineeId]
  );

  const save = async (publish: boolean, alsoSendToChat = false) => {
    // What the user typed stays what the form shows; the fallback title is only sent to the server.
    const typedTitle = clampGamePlanField(title.trim(), GAME_PLAN_TITLE_MAX, {
      singleLine: true,
    }).trim();
    const planTitle = typedTitle || "Lesson Game Plan";
    if (title !== typedTitle) setTitle(typedTitle);
    const planTopic = clampGamePlanField(topic.trim(), GAME_PLAN_NOTES_MAX);
    const action: typeof savingAction =
      publish && alsoSendToChat
        ? "publish_notify"
        : publish
          ? "publish"
          : "draft";
    setSavingAction(action);
    // Device copy first — whatever happens to the request, nothing is lost.
    cancelAutosave();
    let items = reportItems;
    const draft = buildDraft(typedTitle, planTopic, items);
    await writeGamePlanDraft(draft);
    try {
      // GET failed earlier: re-merge server screenshots so the save can't wipe them.
      if (loadFailedRef.current) {
        try {
          const res = await fetchSessionReport({
            sessions: sessionId,
            trainer: trainerId,
            trainee: traineeId,
          });
          items = mergeReportScreenshotItems(
            items,
            normalizeReportImageKeys((res?.data ?? res)?.reportData)
          );
          setReportItems(items);
          loadFailedRef.current = false;
        } catch {
          /* save anyway — retries/fallback below still protect the edits */
        }
      }

      let pdfAttached = false;
      let uploadedPdfKey: string | null = null;
      const payloadItems = toReportDataPayload(items);
      const serverStitchFallback = shouldUseServerGamePlanPdfStitch(payloadItems);
      const tryClientPdf = shouldGenerateClientGamePlanPdf(payloadItems);

      if (publish && payloadItems.length > 0) {
        setSaveStep("pdf");
        if (tryClientPdf) {
          try {
            const { uri: pdfUri } = await buildPlanPdf();
            let pdfBytes = 0;
            try {
              const info = await FileSystem.getInfoAsync(pdfUri);
              if (info.exists && "size" in info && typeof info.size === "number") {
                pdfBytes = info.size;
              }
            } catch {
              /* ignore */
            }
            if (pdfBytes > 0) {
              const storage = await fetchStorageInfo();
              if (storage.usedBytes + pdfBytes > storage.quotaBytes) {
                Alert.alert(
                  t("calling.gamePlan.storageFull"),
                  t("calling.gamePlan.storageFullBody")
                );
                return;
              }
            }
            setSaveStep("upload");
            const sign = await apiClient.post(API_ROUTES.common.pdfUploadUrl, {
              session_id: sessionId,
              sizeBytes: pdfBytes,
            });
            const uploadUrl = extractPresignedPutUrl(sign.data);
            if (!uploadUrl) throw new Error("Could not prepare PDF upload.");
            await putFileToPresignedUrl(uploadUrl, pdfUri, "application/pdf");
            uploadedPdfKey = resolvePresignedObjectKey(sign.data, uploadUrl);
            pdfAttached = true;
          } catch (e) {
            const msg = e instanceof Error ? e.message : "PDF export failed.";
            if (!serverStitchFallback) {
              Alert.alert(
                t("calling.gamePlan.pdfExportFailed"),
                `${msg} ${t("calling.gamePlan.pdfExportFailedSuffix")}`
              );
            } else if (__DEV__) {
              console.warn("[game-plan] client PDF failed; server stitch fallback", msg);
            }
          }
        } else if (!serverStitchFallback && !tryClientPdf) {
          Alert.alert(
            t("calling.gamePlan.rebuildRequired"),
            t("calling.gamePlan.rebuildRequiredBody")
          );
        }
      }

      setSaveStep("report");
      const basePayload = {
        sessions: sessionId,
        trainer: trainerId,
        trainee: traineeId,
        title: planTitle,
        topic: planTopic,
        reportData: payloadItems,
      };
      let saveRes: unknown;
      try {
        saveRes = await saveSessionGamePlan({
          ...basePayload,
          publish,
          ...(pdfAttached
            ? {
                clientPdfUploaded: true,
                ...(uploadedPdfKey ? { pdfKey: uploadedPdfKey } : {}),
              }
            : {}),
        });
      } catch (publishErr) {
        if (!publish || publishStatus === "published") throw publishErr;
        // Publish failed: land it as a server draft so the plan is never lost.
        await saveSessionGamePlan({ ...basePayload, publish: false });
        await clearGamePlanDraft(sessionId);
        latestDraftRef.current = null;
        baselineRef.current = snapshotOf(typedTitle, planTopic, items);
        Alert.alert(
          t("calling.gamePlan.publishFellBackTitle", { defaultValue: "Saved as draft" }),
          t("calling.gamePlan.publishFellBackBody", {
            defaultValue:
              "Could not publish right now — your plan was saved as a draft in Game Plans. Publish it from there.",
          })
        );
        onSaved?.();
        onClose();
        return;
      }
      await clearGamePlanDraft(sessionId);
      latestDraftRef.current = null;
      baselineRef.current = snapshotOf(typedTitle, planTopic, items);
      const saveData = (saveRes as { data?: Record<string, unknown> })?.data ?? saveRes;
      const pdfStatus = String(
        (saveData as { game_plan_pdf_status?: string })?.game_plan_pdf_status ?? ""
      );
      const stitchPending =
        !pdfAttached &&
        serverStitchFallback &&
        (Boolean(
          (saveData as { serverPdfStitchEnqueued?: boolean })?.serverPdfStitchEnqueued
        ) ||
          pdfStatus === "pending");

      if (publish && alsoSendToChat) {
        try {
          await sendSummaryToChat(planTopic);
        } catch {
          Alert.alert(
            publish ? t("calling.gamePlan.published") : t("calling.gamePlan.draftSaved"),
            t("calling.gamePlan.chatSendFailed")
          );
          onClose();
          return;
        }
      }

      if (!publish) {
        Alert.alert(t("calling.gamePlan.draftSaved"), t("calling.gamePlan.draftSavedBody"));
      } else if (
        payloadItems.length > 0 &&
        !pdfAttached &&
        !stitchPending
      ) {
        Alert.alert(
          t("calling.gamePlan.gamePlanPublished"),
          t("calling.gamePlan.pdfFailedBody"),
          [
            { text: t("common.ok"), style: "cancel" },
            { text: t("calling.gamePlan.retryPdf"), onPress: () => void runServerPdfRetry() },
          ]
        );
      } else {
        Alert.alert(
          alsoSendToChat
            ? t("calling.gamePlan.publishedAndSent")
            : t("calling.gamePlan.gamePlanPublished"),
          alsoSendToChat
            ? t("calling.gamePlan.publishedChatBody")
            : stitchPending
              ? Platform.OS === "android"
                ? t("calling.gamePlan.stitchPendingAndroid")
                : t("calling.gamePlan.stitchPendingIos")
              : pdfAttached
                ? t("calling.gamePlan.publishedPdfBody")
                : payloadItems.length > 0
                  ? t("calling.gamePlan.publishedScreenshotsBody")
                  : t("calling.gamePlan.publishedEmptyBody")
        );
      }
      onSaved?.();
      onClose();
    } catch (e: unknown) {
      const msg = getApiErrorMessage(e, t("calling.gamePlan.saveFailedDefault"));
      const kept = draft.wasPublished
        ? t("calling.gamePlan.keptOnDevicePublished", {
            defaultValue: "Your changes are kept on this device — reopen this plan to retry.",
          })
        : t("calling.gamePlan.keptOnDevice", {
            defaultValue:
              "Your game plan is saved on this device and will be saved as a draft automatically when you're back online.",
          });
      Alert.alert(t("calling.gamePlan.saveFailed"), `${msg}\n\n${kept}`);
    } finally {
      setSavingAction(null);
      setSaveStep("idle");
    }
  };

  const labelForAction = (action: typeof savingAction) => {
    if (!action || action === "preview") return null;
    if (saveStep === "pdf") return t("calling.gamePlan.stepBuildingPdf");
    if (saveStep === "upload") return t("calling.gamePlan.stepUploadingPdf");
    if (saveStep === "report") return t("calling.gamePlan.stepSaving");
    if (action === "draft") return t("calling.gamePlan.stepSavingDraft");
    if (action === "publish_notify") return t("calling.gamePlan.stepPublishing");
    if (action === "publish") return t("calling.gamePlan.stepPublishing");
    return t("calling.gamePlan.stepSaving");
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      // Android back: the same as the close button, which is disabled while saving.
      onRequestClose={() => {
        if (saving) return;
        return postCallFlow ? handleDiscard() : handleClose();
      }}
    >
      <View
        ref={rootRef}
        onLayout={onLayout}
        collapsable={false}
        style={[styles.flex, { paddingBottom: lift }]}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <View style={[overlay.root, { paddingTop: pageSheetPaddingTop(insets) }]}>
            <View style={styles.header}>
              <View style={styles.headerText}>
                <Text style={styles.heading}>{t("calling.gamePlan.title")}</Text>
                <Text style={styles.sub}>{t("calling.gamePlan.subtitle")}</Text>
              </View>
              <Pressable
                onPress={postCallFlow ? handleDiscard : handleClose}
                style={styles.closeBtn}
                hitSlop={8}
                disabled={saving}
                accessibilityLabel={
                  postCallFlow
                    ? t("calling.gamePlan.skipForNow", { defaultValue: "Skip for now" })
                    : t("common.close")
                }
              >
                <Icon name="close" size={26} color={c.textMuted} />
              </Pressable>
            </View>

            <ScrollView
              style={styles.scroll}
              contentContainerStyle={[
                styles.scrollContent,
                keyboardOpen && Platform.OS === "android"
                  ? { paddingBottom: space.md + keyboardHeight * 0.1 }
                  : null,
              ]}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
            >
              <Text style={styles.sectionLabel}>{t("calling.gamePlan.planDetails")}</Text>
              <View style={[overlay.card, styles.planCard]}>
                <View style={styles.fieldLabelRow}>
                  <Text style={styles.fieldLabel}>
                    {t("calling.gamePlan.planTitleLabel", { defaultValue: "Plan title" })}
                  </Text>
                  <Text
                    style={[styles.fieldCount, title.length >= GAME_PLAN_TITLE_MAX && styles.fieldCountAtLimit]}
                  >
                    {title.length}/{GAME_PLAN_TITLE_MAX}
                  </Text>
                </View>
                <TextInput
                  style={styles.input}
                  placeholder={t("calling.gamePlan.topicPlaceholder")}
                  placeholderTextColor={c.textMuted}
                  value={title}
                  onChangeText={(v) =>
                    setTitle(clampGamePlanField(v, GAME_PLAN_TITLE_MAX, { singleLine: true }))
                  }
                  maxLength={GAME_PLAN_TITLE_MAX}
                  returnKeyType="next"
                />
                <View style={styles.fieldLabelRow}>
                  <Text style={styles.fieldLabel}>
                    {t("calling.gamePlan.planNotesLabel", { defaultValue: "Session summary" })}
                  </Text>
                  <Text
                    style={[styles.fieldCount, topic.length >= GAME_PLAN_NOTES_MAX && styles.fieldCountAtLimit]}
                  >
                    {topic.length}/{GAME_PLAN_NOTES_MAX}
                  </Text>
                </View>
                <TextInput
                  style={[styles.input, styles.inputMulti, styles.inputLast]}
                  placeholder={t("calling.gamePlan.notesPlaceholder")}
                  placeholderTextColor={c.textMuted}
                  value={topic}
                  onChangeText={(v) => setTopic(clampGamePlanField(v, GAME_PLAN_NOTES_MAX))}
                  maxLength={GAME_PLAN_NOTES_MAX}
                  multiline
                />
              </View>

              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionLabel, styles.sectionLabelInline]}>
                  {t("calling.gamePlan.screenshotsLabel", { defaultValue: "Screenshots" })}
                </Text>
                <View style={styles.countPill}>
                  <Text style={styles.countPillText}>{reportItems.length}</Text>
                </View>
                {reportItems.length > 1 ? (
                  <Text style={styles.sectionHint} numberOfLines={1}>
                    {t("calling.gamePlan.reorderHint", { defaultValue: "Use the arrows to reorder" })}
                  </Text>
                ) : null}
              </View>

              {loading ? (
                <View style={{ gap: space.sm, marginVertical: space.md }}>
                  <Skeleton width="100%" height={180} radius={radii.md} />
                  <Skeleton width="100%" height={180} radius={radii.md} />
                </View>
              ) : reportItems.length === 0 ? (
                <View style={[overlay.card, styles.emptyCard]}>
                  <View style={styles.emptyIcon}>
                    <Icon name="camera-outline" size={28} color={c.brandNavy} />
                  </View>
                  <Text style={styles.emptyTitle}>{t("calling.gamePlan.emptyTitle")}</Text>
                  <Text style={styles.emptyBody}>{t("calling.gamePlan.emptyBody")}</Text>
                </View>
              ) : (
                <View style={styles.shotList}>
                  {reportItems.map((item, index) => {
                    const preview = reportScreenshotPreviewUrls(item.imageUrl);
                    const aspect = shotAspects[item.imageUrl] ?? DEFAULT_SHOT_ASPECT;
                    const titleLen = (item.title ?? "").length;
                    const notesLen = (item.description ?? "").length;
                    const isFirst = index === 0;
                    const isLast = index === reportItems.length - 1;
                    return (
                      <View
                        key={`${item.imageUrl}-${index}`}
                        style={[overlay.card, styles.shotCard]}
                      >
                        <View style={styles.shotHeader}>
                          <View style={styles.frameBadge}>
                            <Text style={styles.frameBadgeText}>{index + 1}</Text>
                          </View>
                          <Text style={styles.frameLabel} numberOfLines={1}>
                            {t("calling.gamePlan.frame", { n: index + 1 })}
                          </Text>
                          <View style={styles.shotToolbarSpacer} />
                          <Pressable
                            onPress={() => moveShot(index, -1)}
                            disabled={isFirst}
                            style={[styles.iconBtn, isFirst && styles.iconBtnDisabled]}
                            hitSlop={6}
                            accessibilityRole="button"
                            accessibilityLabel={t("calling.gamePlan.moveUp", { defaultValue: "Move up" })}
                          >
                            <Icon name="chevron-up" size={18} color={isFirst ? c.textMuted : c.brandNavy} />
                          </Pressable>
                          <Pressable
                            onPress={() => moveShot(index, 1)}
                            disabled={isLast}
                            style={[styles.iconBtn, isLast && styles.iconBtnDisabled]}
                            hitSlop={6}
                            accessibilityRole="button"
                            accessibilityLabel={t("calling.gamePlan.moveDown", { defaultValue: "Move down" })}
                          >
                            <Icon name="chevron-down" size={18} color={isLast ? c.textMuted : c.brandNavy} />
                          </Pressable>
                          <Pressable
                            onPress={() => {
                              setCropIndex(index);
                              setCropUri(
                                getLocalScreenshotUri(item.imageUrl) ??
                                  reportScreenshotUrl(item.imageUrl)
                              );
                            }}
                            style={styles.iconBtn}
                            hitSlop={6}
                            accessibilityRole="button"
                            accessibilityLabel={t("calling.screenshotDetails.crop", { defaultValue: "Crop" })}
                          >
                            <Icon name="crop-outline" size={18} color={c.brandNavy} />
                          </Pressable>
                          <Pressable
                            onPress={() => removeShot(index)}
                            style={[styles.iconBtn, styles.iconBtnDanger]}
                            hitSlop={6}
                            accessibilityRole="button"
                            accessibilityLabel={t("calling.gamePlan.remove")}
                          >
                            <Icon name="trash-outline" size={18} color={c.danger} />
                          </Pressable>
                        </View>

                        <ScreenshotPdfPreview
                          uri={preview.primary}
                          fallbackUri={preview.fallback}
                          localUri={getLocalScreenshotUri(item.imageUrl)}
                          style={[styles.shotImage, { aspectRatio: aspect }]}
                          onSize={(w, h) => noteShotSize(item.imageUrl, w, h)}
                        />

                        <View style={styles.fieldLabelRow}>
                          <Text style={styles.fieldLabel}>
                            {t("calling.screenshotDetails.titleLabel", { defaultValue: "Title" })}
                          </Text>
                          <Text
                            style={[
                              styles.fieldCount,
                              titleLen >= GAME_PLAN_FRAME_TITLE_MAX && styles.fieldCountAtLimit,
                            ]}
                          >
                            {titleLen}/{GAME_PLAN_FRAME_TITLE_MAX}
                          </Text>
                        </View>
                        <TextInput
                          style={[styles.input, styles.shotTitleInput]}
                          placeholder={t("calling.gamePlan.frameTitlePlaceholder")}
                          placeholderTextColor={c.textMuted}
                          value={item.title ?? ""}
                          onChangeText={(val) => updateItemField(index, "title", val)}
                          maxLength={GAME_PLAN_FRAME_TITLE_MAX}
                        />
                        <View style={styles.fieldLabelRow}>
                          <Text style={styles.fieldLabel}>
                            {t("calling.screenshotDetails.notesLabel", { defaultValue: "Notes" })}
                          </Text>
                          <Text
                            style={[
                              styles.fieldCount,
                              notesLen >= GAME_PLAN_NOTES_MAX && styles.fieldCountAtLimit,
                            ]}
                          >
                            {notesLen}/{GAME_PLAN_NOTES_MAX}
                          </Text>
                        </View>
                        <TextInput
                          style={[styles.input, styles.shotNotes]}
                          placeholder={t("calling.gamePlan.frameNotesPlaceholder")}
                          placeholderTextColor={c.textMuted}
                          value={item.description ?? ""}
                          onChangeText={(val) => updateItemField(index, "description", val)}
                          maxLength={GAME_PLAN_NOTES_MAX}
                          multiline
                        />
                      </View>
                    );
                  })}
                </View>
              )}
            </ScrollView>

            <View
              style={[
                styles.footer,
                {
                  // The keyboard already covers the home-indicator inset.
                  paddingBottom: keyboardOpen ? space.sm : Math.max(insets.bottom, space.sm),
                },
              ]}
            >
              {lockerEdit && publishStatus === "draft" ? (
                <View style={[styles.draftBanner, keyboardOpen && styles.footerHidden]}>
                  <Text style={styles.draftBannerText}>{t("calling.gamePlan.draftBanner")}</Text>
                </View>
              ) : null}

              {postCallFlow ? (
                <>
                  <View style={[styles.footerSecondaryRow, keyboardOpen && styles.footerHidden]}>
                    <Pressable
                      style={[styles.footerSecondaryBtn, saving && styles.btnDisabled]}
                      onPress={handleDiscard}
                      disabled={saving}
                    >
                      <Text style={styles.footerSecondaryText} numberOfLines={1}>
                        {t("calling.gamePlan.skipForNow", { defaultValue: "Skip for now" })}
                      </Text>
                    </Pressable>
                    <Pressable
                      style={[styles.footerSecondaryBtn, saving && styles.btnDisabled]}
                      onPress={() => void save(false)}
                      disabled={saving}
                    >
                      <Text style={styles.footerSecondaryText} numberOfLines={1}>
                        {labelForAction(savingAction === "draft" ? "draft" : null) ??
                          t("calling.gamePlan.saveDraft")}
                      </Text>
                    </Pressable>
                  </View>
                  <Pressable
                    style={[styles.btnPrimary, saving && styles.btnDisabled]}
                    onPress={() => void save(true, true)}
                    disabled={saving}
                  >
                    <Text style={styles.btnPrimaryText}>
                      {labelForAction(
                        savingAction === "publish_notify" ? "publish_notify" : null
                      ) ?? t("calling.gamePlan.publishNotify")}
                    </Text>
                  </Pressable>
                </>
              ) : lockerEdit ? (
                <>
                  <View style={[styles.footerSecondaryRow, keyboardOpen && styles.footerHidden]}>
                    {showPdfPreview ? (
                      <Pressable
                        style={[
                          styles.footerSecondaryBtn,
                          styles.btnPreviewOutline,
                          (saving || previewBusy) && styles.btnDisabled,
                        ]}
                        onPress={() => void previewPdf()}
                        disabled={saving || previewBusy || reportItems.length === 0}
                      >
                        <Text style={styles.btnPreviewText}>
                          {previewBusy
                            ? t("calling.gamePlan.previewBuilding")
                            : t("calling.gamePlan.previewPdf")}
                        </Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      style={[styles.footerSecondaryBtn, saving && styles.btnDisabled]}
                      onPress={() => void save(false)}
                      disabled={saving}
                    >
                      <Text style={styles.footerSecondaryText} numberOfLines={1}>
                        {labelForAction(savingAction === "draft" ? "draft" : null) ??
                          t("calling.gamePlan.saveDraft")}
                      </Text>
                    </Pressable>
                  </View>
                  <Pressable
                    style={[styles.btnPrimary, saving && styles.btnDisabled]}
                    onPress={() => void save(true)}
                    disabled={saving}
                  >
                    <Text style={styles.btnPrimaryText}>
                      {labelForAction(savingAction === "publish" ? "publish" : null) ??
                        t("calling.gamePlan.publishUpdate")}
                    </Text>
                  </Pressable>
                </>
              ) : (
                <>
                  <View style={[styles.footerSecondaryRow, keyboardOpen && styles.footerHidden]}>
                    {showPdfPreview ? (
                      <Pressable
                        style={[
                          styles.footerSecondaryBtn,
                          styles.btnPreviewOutline,
                          (saving || previewBusy) && styles.btnDisabled,
                        ]}
                        onPress={() => void previewPdf()}
                        disabled={saving || previewBusy || reportItems.length === 0}
                      >
                        <Text style={styles.btnPreviewText} numberOfLines={1}>
                          {previewBusy
                            ? t("calling.gamePlan.previewBuilding")
                            : t("calling.gamePlan.previewPdf")}
                        </Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      style={[styles.footerSecondaryBtn, saving && styles.btnDisabled]}
                      onPress={() => void save(false)}
                      disabled={saving}
                    >
                      <Text style={styles.footerSecondaryText} numberOfLines={1}>
                        {labelForAction(savingAction === "draft" ? "draft" : null) ??
                          t("calling.gamePlan.saveDraft")}
                      </Text>
                    </Pressable>
                    <Pressable
                      style={[styles.footerSecondaryBtn, saving && styles.btnDisabled]}
                      onPress={() => void save(true, false)}
                      disabled={saving}
                    >
                      <Text style={styles.footerSecondaryText} numberOfLines={1}>
                        {labelForAction(savingAction === "publish" ? "publish" : null) ??
                          t("calling.gamePlan.publishLocker")}
                      </Text>
                    </Pressable>
                  </View>
                  <Pressable
                    style={[styles.btnPrimary, saving && styles.btnDisabled]}
                    onPress={() => void save(true, true)}
                    disabled={saving}
                  >
                    <Text style={styles.btnPrimaryText}>
                      {labelForAction(
                        savingAction === "publish_notify" ? "publish_notify" : null
                      ) ?? t("calling.gamePlan.publishNotify")}
                    </Text>
                  </Pressable>
                </>
              )}
            </View>
          </View>
        </TouchableWithoutFeedback>
      </View>

      <ReportImageCropModal
        visible={cropIndex !== null && !!cropUri}
        imageUri={cropUri ?? ""}
        onClose={() => {
          setCropIndex(null);
          setCropUri(null);
        }}
        onCropped={(uri) => {
          const idx = cropIndex;
          const oldFile = idx !== null ? reportItems[idx]?.imageUrl : null;
          if (idx === null || !oldFile) return;
          void (async () => {
            try {
              await uploadCroppedFrame(idx, oldFile, uri);
            } catch (e: unknown) {
              const msg = e instanceof Error ? e.message : t("calling.gamePlan.cropFailedDefault");
              Alert.alert(t("calling.gamePlan.cropFailed"), msg);
            } finally {
              setCropIndex(null);
              setCropUri(null);
            }
          })();
        }}
      />

      <LockerViewerModal
        visible={!!previewUri}
        uri={previewUri ?? ""}
        title={t("calling.gamePlan.previewTitle")}
        mode="pdf"
        onClose={() => setPreviewUri(null)}
      />
    </Modal>
  );
}
