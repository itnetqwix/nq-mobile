import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  PanResponder,
  Linking,
  Modal,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import PagerView from "react-native-pager-view";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  MediaLoadingOverlay,
  MediaViewerChrome,
  NativeMediaSurface,
  InAppPdfWebView,
  type NativeMediaSurfaceProps,
} from "../../../../components/media";
import { getAlternatePlaybackUrl, isLikelyAudio, isLikelyPdf } from "../../../../lib/clipMediaUrl";
import { downloadVideoToLibrary } from "../../../../lib/media/downloadVideoToLibrary";
import { openPdfWithSystemFallback } from "../../../../lib/openPdfExternally";
import { gamePlanShareUrl } from "../../../../lib/publicPdfShareUrl";
import { WEB_APP_ORIGIN } from "../../../../config/env";
import { resolvePdfForViewingWithTimeout } from "../../../../lib/resolvePdfForViewing";
import { LockerAudioPlayer } from "./LockerAudioPlayer";
import { CaptureBlackoutOverlay } from "../../../capture/components/CaptureBlackoutOverlay";
import { useScreenCaptureSecure } from "../../../capture/hooks/useScreenCaptureSecure";
import { nextViewerPlaybackRate } from "../../../../components/media/NetQwixVideoControls";
import {
  resolveSessionRecordingDownloadUrl,
  resolveSessionRecordingPlaybackUrl,
  type RecordingQuality,
  type RecordingRendition,
} from "../../../calling/sessionRecordingApi";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { isPortraitPhone, type RecordingFraming } from "../../../../components/media/videoZoom";
import { FLAGS, useFeatureFlag } from "../../../../lib/featureFlags";
import { fetchStorageInfo } from "../../../home/api/homeApi";
import { getApiErrorMessage } from "../../../../lib/http/getApiErrorMessage";
import { layout, radii, space, typography, useThemeColors, useThemedStyles } from "../../../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Icon } from "@/components/ui";
import { viewerTopBarHidden } from "./viewerChrome";

/** Lazy load — avoids startup crash when Android dev client predates expo-screen-orientation. */
const AUTO_FRAME_KEY = "nq.recordingAutoFrame";
const ZOOM_HINT_KEY = "nq.recordingZoomHintSeen";

async function lockScreenOrientation(landscape: boolean): Promise<void> {
  try {
    const ScreenOrientation = await import("expo-screen-orientation");
    await ScreenOrientation.lockAsync(
      landscape
        ? ScreenOrientation.OrientationLock.LANDSCAPE
        : ScreenOrientation.OrientationLock.PORTRAIT_UP,
    );
  } catch {
    // Native module missing until Android dev client is rebuilt.
  }
}

export type LockerViewerMode = "video" | "pdf" | "image" | "audio";

export type LockerViewerPlaylistItem = {
  uri: string;
  title?: string;
  clipId?: string;
  sharedBy?: string;
  canRemove?: boolean;
  mode?: LockerViewerMode;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  uri: string;
  title?: string;
  mode: LockerViewerMode;
  sharedBy?: string;
  clipId?: string;
  playlist?: LockerViewerPlaylistItem[];
  initialIndex?: number;
  onIndexChange?: (index: number) => void;
  /** Receives the clip currently on screen (it changes as the user swipes the playlist). */
  onDeleteClip?: (clipId?: string) => void;
  deleteBusy?: boolean;
  deleteAccessibilityLabel?: string;
  onRemoveFromLocker?: () => void;
  removeBusy?: boolean;
  removeAccessibilityLabel?: string;
  onShareExternal?: () => void;
  /** Owner-only: opens the edit sheet (name, sport, subcategory). */
  onEdit?: () => void;
  /** Trainee: book a trainer using this video. Gets the clip id currently on screen. */
  onBook?: (activeClipId?: string) => void;
  bookLabel?: string;
  /** Rendered inside the viewer's Modal so sheets can stack above it (iOS can't present a sibling Modal over this one). */
  overlay?: React.ReactNode;
  editAccessibilityLabel?: string;
  shareAccessibilityLabel?: string;
  onShareFriends?: () => void;
  shareFriendsAccessibilityLabel?: string;
  /** Game-plan / report id → https://netqwix.com/game-plans/{id} in Open/Share. */
  planId?: string;
  /** Capture library: require explicit play tap instead of auto-playing on open. */
  videoStartPaused?: boolean;
  /** Session id for recording quality switch / download API (no on-screen watermark). */
  recordingSessionId?: string | null;
  /** Session recording quality picker — omitted/empty hides the quality button. */
  recordingRenditions?: RecordingRendition[];
  recordingQuality?: RecordingQuality | null;
  recordingTakeId?: string | null;
  /** Password for shared recordings (needed for attachment download). */
  recordingSharePassword?: string | null;
  /** Where the recording's content sits over time — enables auto-framing on phones. */
  recordingFraming?: RecordingFraming | null;
};

type LockerVideoSurfaceProps = Omit<NativeMediaSurfaceProps, "mode" | "onError"> & {
  onError?: () => void;
};

/** Video surface that retries the alternate S3/CDN host before surfacing an error. */
function LockerVideoSurface({ uri, onError, ...rest }: LockerVideoSurfaceProps) {
  const [activeUri, setActiveUri] = useState(uri);
  const fallbackAttemptedRef = useRef(false);

  useEffect(() => {
    setActiveUri(uri);
    fallbackAttemptedRef.current = false;
  }, [uri]);

  const handleError = useCallback(() => {
    const alt = getAlternatePlaybackUrl(activeUri);
    if (!fallbackAttemptedRef.current && alt && alt !== activeUri) {
      fallbackAttemptedRef.current = true;
      setActiveUri(alt);
      return;
    }
    onError?.();
  }, [activeUri, onError]);

  return (
    <NativeMediaSurface
      {...rest}
      uri={activeUri}
      mode="video"
      onError={handleError}
    />
  );
}

export function LockerViewerModal({
  visible,
  onClose,
  uri,
  title,
  mode,
  sharedBy,
  clipId,
  playlist,
  initialIndex = 0,
  onIndexChange,
  onDeleteClip,
  deleteBusy,
  deleteAccessibilityLabel,
  onRemoveFromLocker,
  removeBusy,
  removeAccessibilityLabel,
  onShareExternal,
  onEdit,
  onBook,
  bookLabel,
  overlay,
  editAccessibilityLabel,
  shareAccessibilityLabel,
  onShareFriends,
  shareFriendsAccessibilityLabel,
  planId,
  videoStartPaused = false,
  recordingSessionId,
  recordingRenditions,
  recordingQuality,
  recordingTakeId = null,
  recordingSharePassword = null,
  recordingFraming = null,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const deleteA11y = deleteAccessibilityLabel ?? t("locker.viewer.deleteClipTitle");
  const removeA11y = removeAccessibilityLabel ?? t("locker.viewer.removeFromLockerTitle");
  const shareA11y = shareAccessibilityLabel ?? t("locker.shareExternal");
  const shareFriendsA11y = shareFriendsAccessibilityLabel ?? t("locker.viewer.shareWithFriendsTitle");
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const pagerRef = useRef<PagerView>(null);
  // Swipe down anywhere on the video to close it and return to the screen it was opened from.
  const dismissY = useRef(new Animated.Value(0)).current;
  const scrubbingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const dismissEnabledRef = useRef(true);
  const dismissResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) =>
          dismissEnabledRef.current &&
          !scrubbingRef.current &&
          g.dy > 12 &&
          g.dy > Math.abs(g.dx) * 1.5,
        onPanResponderMove: (_e, g) => dismissY.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_e, g) => {
          if (g.dy > 120 || g.vy > 0.9) {
            Animated.timing(dismissY, { toValue: 900, duration: 180, useNativeDriver: true }).start(() => {
              onCloseRef.current();
              dismissY.setValue(0);
            });
          } else {
            Animated.spring(dismissY, { toValue: 0, useNativeDriver: true, bounciness: 6 }).start();
          }
        },
        onPanResponderTerminate: () =>
          Animated.spring(dismissY, { toValue: 0, useNativeDriver: true }).start(),
      }),
    [dismissY]
  );
  // Scrubbing the timeline must not also swipe the pager to the next/previous video.
  const [scrubbing, setScrubbing] = useState(false);
  scrubbingRef.current = scrubbing;
  // Zoomed-in picture: one finger pans the video, so the pager and swipe-to-close stand down.
  const [videoZoomed, setVideoZoomed] = useState(false);
  // Gallery arrows fade out ~1s after playback starts and return when controls are shown.
  const [navVisible, setNavVisible] = useState(true);
  const navTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleChromeChange = useCallback(({ visible: shown, playing }: { visible: boolean; playing: boolean }) => {
    if (navTimer.current) clearTimeout(navTimer.current);
    setTopHidden(playing && !shown);
    setNavVisible(true);
    if (playing && shown) {
      navTimer.current = setTimeout(() => setNavVisible(false), 1000);
    } else if (playing && !shown) {
      setNavVisible(false);
    }
  }, []);
  useEffect(() => () => {
    if (navTimer.current) clearTimeout(navTimer.current);
  }, []);
  // Top bar + Book strip follow the player controls: they fade away while a video plays
  // untouched and come back on tap, on pause, and whenever something needs attention.
  const topFade = useRef(new Animated.Value(1)).current;
  const [topHidden, setTopHidden] = useState(false);
  const [mediaHeight, setMediaHeight] = useState(0);
  const autoFrameFlag = useFeatureFlag(FLAGS.recordingAutoFrame);
  const framing = autoFrameFlag ? recordingFraming : null;
  const [autoFrame, setAutoFrame] = useState(true);
  const [manualZoom, setManualZoom] = useState(false);
  const [zoomResetKey, setZoomResetKey] = useState(0);
  const [showZoomHint, setShowZoomHint] = useState(false);
  const phonePortrait = isPortraitPhone(screenWidth, mediaHeight);
  useEffect(() => {
    void AsyncStorage.getItem(AUTO_FRAME_KEY)
      .then((v) => setAutoFrame(v !== "off"))
      .catch(() => undefined);
  }, []);
  const toggleAutoFrame = useCallback(() => {
    setAutoFrame((on) => {
      void AsyncStorage.setItem(AUTO_FRAME_KEY, on ? "off" : "on").catch(() => undefined);
      return !on;
    });
  }, []);
  // Recordings without framing: say once that the picture can be zoomed.
  const wantsZoomHint = visible && !!recordingSessionId && !framing && phonePortrait;
  useEffect(() => {
    if (!wantsZoomHint) {
      setShowZoomHint(false);
      return;
    }
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;
    void AsyncStorage.getItem(ZOOM_HINT_KEY)
      .then((seen) => {
        if (seen || cancelled) return;
        setShowZoomHint(true);
        timer = setTimeout(() => {
          setShowZoomHint(false);
          void AsyncStorage.setItem(ZOOM_HINT_KEY, "1").catch(() => undefined);
        }, 5000);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [wantsZoomHint]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const topBarHidden = viewerTopBarHidden({ controlsHidden: topHidden, loading, error });
  useEffect(() => {
    Animated.timing(topFade, {
      toValue: topBarHidden ? 0 : 1,
      duration: topBarHidden ? 260 : 160,
      useNativeDriver: true,
    }).start();
  }, [topBarHidden, topFade]);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  /** null = not a session recording (clips stay downloadable). */
  const [canDownloadRecording, setCanDownloadRecording] = useState<boolean | null>(
    null
  );
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [pdfLocalUri, setPdfLocalUri] = useState<string | null>(null);
  const [pdfAccessUrl, setPdfAccessUrl] = useState<string | null>(null);
  const [pdfFileUri, setPdfFileUri] = useState<string | null>(null);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isLandscape, setIsLandscape] = useState(false);
  const [qualityOverrideUri, setQualityOverrideUri] = useState<string | null>(null);
  const [selectedQuality, setSelectedQuality] = useState<RecordingQuality | null>(
    recordingQuality ?? null
  );
  const [qualitySwitching, setQualitySwitching] = useState(false);
  const [screenCaptured, setScreenCaptured] = useState(false);

  const items = useMemo<LockerViewerPlaylistItem[]>(() => {
    if (playlist?.length) return playlist;
    if (!uri) return [];
    return [{ uri, title, clipId, sharedBy, mode }];
  }, [playlist, uri, title, clipId, sharedBy, mode]);

  const current = items[activeIndex] ?? items[0];
  const currentUri = current?.uri ?? uri;
  const currentTitle = current?.title ?? title;
  const currentMode = current?.mode ?? mode;
  const currentSharedBy = current?.sharedBy ?? sharedBy;
  const currentClipId = current?.clipId ?? clipId;
  const canSwipe = items.length > 1 && currentMode === "video";

  const resolvedMode: LockerViewerMode = useMemo(() => {
    if (currentMode === "audio" || isLikelyAudio(currentUri)) return "audio";
    if (currentMode === "pdf") return "pdf";
    if (currentMode === "image" && isLikelyPdf(currentUri)) return "pdf";
    if (currentMode === "video") return "video";
    if (isLikelyPdf(currentUri)) return "pdf";
    return currentMode;
  }, [currentMode, currentUri]);

  // Reset blackout whenever the viewer closes or the open item changes mode.
  useEffect(() => {
    if (!visible || resolvedMode !== "video") setScreenCaptured(false);
  }, [visible, resolvedMode]);

  useScreenCaptureSecure(visible && resolvedMode === "video", setScreenCaptured);

  useEffect(() => {
    if (!visible || !recordingSessionId) {
      setCanDownloadRecording(null);
      return;
    }
    void fetchStorageInfo()
      .then((info) => {
        setCanDownloadRecording(
          (info.entitlements as { recordingDownloadEnabled?: boolean } | undefined)
            ?.recordingDownloadEnabled === true
        );
      })
      .catch(() => setCanDownloadRecording(false));
  }, [visible, recordingSessionId]);

  const nativeMode = resolvedMode === "video" ? "video" : "image";
  // PDFs scroll vertically inside a web view, so a downward drag must stay with the document.
  dismissEnabledRef.current = resolvedMode !== "pdf" && !videoZoomed;
  const playbackUri = qualityOverrideUri ?? currentUri;
  const availableQualities = useMemo(
    () => (recordingRenditions ?? []).map((r) => String(r.quality)).filter(Boolean),
    [recordingRenditions]
  );

  // Reset per-take viewer state whenever a different item opens.
  useEffect(() => {
    setQualityOverrideUri(null);
    setSelectedQuality(recordingQuality ?? null);
    setPlaybackRate(1);
  }, [activeIndex, uri, recordingQuality]);

  // Landscape is a temporary runtime override on top of the app's portrait-locked
  // orientation (app.json) — always restore portrait on toggle-off or modal close.
  useEffect(() => {
    if (!visible) return;
    void lockScreenOrientation(isLandscape);
  }, [visible, isLandscape]);

  useEffect(() => {
    if (!visible) {
      setIsLandscape(false);
      void lockScreenOrientation(false);
    }
  }, [visible]);

  // Presigned recording URLs expire, so a plain re-render can't fix a failed
  // load: fetch a fresh URL for the current quality, then clear the error.
  const retryPlayback = useCallback(async () => {
    setError(false);
    setErrorDetail(null);
    setLoading(true);
    if (!recordingSessionId) return;
    try {
      const result = await resolveSessionRecordingPlaybackUrl(
        recordingSessionId,
        selectedQuality ??
          (availableQualities[availableQualities.length - 1] as RecordingQuality | undefined) ??
          ("360p" as RecordingQuality),
        recordingTakeId ? { takeId: recordingTakeId } : undefined
      );
      setSelectedQuality(result.quality ?? selectedQuality);
      setQualityOverrideUri(result.url);
    } catch {
      setLoading(false);
      setError(true);
    }
  }, [recordingSessionId, selectedQuality, availableQualities, recordingTakeId]);

  const toggleLandscape = useCallback(() => {
    setIsLandscape((v) => !v);
  }, []);

  const cyclePlaybackRate = useCallback(() => {
    setPlaybackRate((r) => nextViewerPlaybackRate(r));
  }, []);

  const cycleQuality = useCallback(async () => {
    if (!recordingSessionId || availableQualities.length < 2 || qualitySwitching) return;
    const order: RecordingQuality[] = ["360p", "720p", "1080p", "2k"];
    const present = order.filter((q) => availableQualities.includes(q));
    if (present.length < 2) return;
    const idx = selectedQuality ? present.indexOf(selectedQuality) : present.length - 1;
    const next = present[(idx + 1) % present.length]!;
    setQualitySwitching(true);
    try {
      const result = await resolveSessionRecordingPlaybackUrl(
        recordingSessionId,
        next,
        recordingTakeId ? { takeId: recordingTakeId } : undefined
      );
      setSelectedQuality(result.quality ?? next);
      setQualityOverrideUri(result.url);
    } catch {
      Alert.alert(
        t("locker.viewer.loadErrorTitle"),
        "Couldn't switch quality. Try again."
      );
    } finally {
      setQualitySwitching(false);
    }
  }, [recordingSessionId, availableQualities, qualitySwitching, selectedQuality, t, recordingTakeId]);

  useEffect(() => {
    if (visible) {
      const next = Math.min(Math.max(0, initialIndex), Math.max(0, items.length - 1));
      setActiveIndex(next);
      pagerRef.current?.setPageWithoutAnimation?.(next);
      setError(false);
      setErrorDetail(null);
      // Video surfaces own their loading flag (see NativeMediaSurface); forcing
      // `true` here runs after the child's effects and would stick the overlay
      // on an already-ready player.
      if (currentMode !== "video") {
        setLoading(currentMode !== "audio" && !isLikelyAudio(currentUri));
      }
    }
  }, [visible, initialIndex, items.length, currentUri, currentMode]);

  useEffect(() => {
    if (!visible) return;
    setError(false);
    if (currentMode !== "video") {
      setLoading(currentMode !== "audio" && !isLikelyAudio(currentUri));
    }
  }, [activeIndex, visible, currentUri, currentMode]);

  useEffect(() => {
    if (!visible || resolvedMode !== "pdf" || !currentUri) {
      setPdfLocalUri(null);
      setPdfAccessUrl(null);
      setPdfFileUri(null);
      return;
    }

    let cancelled = false;
    setPdfLocalUri(null);
    setPdfAccessUrl(null);
    setPdfFileUri(null);
    setLoading(true);
    setError(false);
    setErrorDetail(null);

    void (async () => {
      try {
        const resolved = await resolvePdfForViewingWithTimeout(currentUri);
        if (cancelled) return;
        setPdfLocalUri(resolved.localUri);
        setPdfAccessUrl(resolved.accessUrl);
        setPdfFileUri(resolved.fileUri);
        const canRenderInApp =
          !!resolved.fileUri || resolved.localUri.startsWith("file://");
        setLoading(canRenderInApp);
      } catch (e) {
        if (!cancelled) {
          setLoading(false);
          setError(true);
          setErrorDetail(e instanceof Error ? e.message : null);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [visible, resolvedMode, currentUri]);

  const goToIndex = useCallback(
    (next: number) => {
      const clamped = Math.min(Math.max(0, next), items.length - 1);
      setActiveIndex(clamped);
      onIndexChange?.(clamped);
      pagerRef.current?.setPage(clamped);
    },
    [items.length, onIndexChange]
  );

  const openExternally = useCallback(async () => {
    if (resolvedMode === "pdf") {
      const opened = await openPdfWithSystemFallback(
        pdfLocalUri,
        pdfAccessUrl,
        currentUri,
        pdfFileUri,
        {
          title: currentTitle,
          planIdShareUrl: planId ? gamePlanShareUrl(planId, WEB_APP_ORIGIN) : null,
        }
      );
      if (opened) return;
      Alert.alert(
        t("locker.viewer.failedOpenTitle"),
        t("locker.viewer.failedOpenPdf")
      );
      return;
    }

    const webUrl = currentClipId
      ? `https://netqwix.com/clips/${encodeURIComponent(currentClipId)}`
      : currentUri;
    try {
      const can = await Linking.canOpenURL(webUrl);
      if (!can) {
        Alert.alert(
          t("locker.viewer.cannotOpenLinkTitle"),
          t("locker.viewer.cannotOpenLinkBody")
        );
        return;
      }
      await Linking.openURL(webUrl);
    } catch {
      Alert.alert(
        t("locker.viewer.failedOpenTitle"),
        t("locker.viewer.failedOpenBrowser")
      );
    }
  }, [
    resolvedMode,
    pdfLocalUri,
    pdfAccessUrl,
    pdfFileUri,
    currentUri,
    currentClipId,
    currentTitle,
    planId,
    t,
  ]);

  const confirmDownload = useCallback(() => {
    if (recordingSessionId && canDownloadRecording === false) {
      Alert.alert(
        t("locker.viewer.downloadFailedTitle"),
        t("locker.viewer.downloadRequiresPro", {
          defaultValue:
            "Downloading session recordings requires Pro or Max. Upgrade your locker plan.",
        })
      );
      return;
    }

    Alert.alert(
      t("locker.viewer.saveToLibraryTitle"),
      t("locker.viewer.saveToLibraryBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("locker.viewer.download"),
          onPress: () => {
            setDownloading(true);
            void (async () => {
              let uri = currentUri;
              try {
                if (recordingSessionId) {
                  uri = await resolveSessionRecordingDownloadUrl(
                    recordingSessionId,
                    {
                      ...(recordingTakeId ? { takeId: recordingTakeId } : {}),
                      ...(recordingSharePassword
                        ? { sharePassword: recordingSharePassword }
                        : {}),
                    }
                  );
                }
              } catch (e: unknown) {
                Alert.alert(
                  t("locker.viewer.downloadFailedTitle"),
                  getApiErrorMessage(
                    e,
                    t("locker.viewer.downloadRequiresPro", {
                      defaultValue:
                        "Downloading session recordings requires Pro or Max. Upgrade your locker plan.",
                    })
                  )
                );
                return;
              }
              await downloadVideoToLibrary({
                uri,
                title: currentTitle,
                onSuccess: () => {
                  Alert.alert(
                    t("locker.viewer.savedTitle"),
                    t("locker.viewer.savedBody")
                  );
                },
                onError: (message) => {
                  Alert.alert(t("locker.viewer.downloadFailedTitle"), message);
                },
              });
            })().finally(() => setDownloading(false));
          },
        },
      ]
    );
  }, [
    currentUri,
    currentTitle,
    t,
    recordingSessionId,
    recordingTakeId,
    recordingSharePassword,
    canDownloadRecording,
  ]);

  const confirmDelete = useCallback(() => {
    if (!onDeleteClip) return;
    Alert.alert(t("locker.viewer.deleteClipTitle"), t("locker.viewer.deleteClipBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("locker.viewer.delete"),
        style: "destructive",
        onPress: () => onDeleteClip(current?.clipId ?? clipId),
      },
    ]);
  }, [onDeleteClip, current?.clipId, clipId, t]);

  const confirmRemove = useCallback(() => {
    if (!onRemoveFromLocker) return;
    Alert.alert(
      t("locker.viewer.removeFromLockerTitle"),
      t("locker.viewer.removeFromLockerBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("locker.viewer.remove"), style: "destructive", onPress: onRemoveFromLocker },
      ]
    );
  }, [onRemoveFromLocker, t]);

  const confirmShareFriends = useCallback(() => {
    if (!onShareFriends) return;
    Alert.alert(
      t("locker.viewer.shareWithFriendsTitle"),
      t("locker.viewer.shareWithFriendsBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("locker.viewer.continue"), onPress: onShareFriends },
      ]
    );
  }, [onShareFriends, t]);

  if (!visible || !currentUri) return null;

  const subtitle = currentSharedBy
    ? t("locker.viewer.sharedBy", { name: currentSharedBy })
    : undefined;
  const positionLabel =
    canSwipe ? `${activeIndex + 1} / ${items.length}` : undefined;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      presentationStyle="fullScreen"
      supportedOrientations={["portrait", "landscape", "landscape-left", "landscape-right"]}
      onRequestClose={onClose}
    >
      <StatusBar barStyle="light-content" />
      <Animated.View
        {...dismissResponder.panHandlers}
        style={[
          styles.root,
          {
            paddingTop: insets.top,
            paddingLeft: insets.left,
            paddingRight: insets.right,
            transform: [{ translateY: dismissY }],
            opacity: dismissY.interpolate({ inputRange: [0, 400], outputRange: [1, 0.55], extrapolate: "clamp" }),
          },
        ]}
      >
        <Animated.View
          style={{ opacity: topFade }}
          pointerEvents={topBarHidden ? "none" : "auto"}
        >
        <MediaViewerChrome
          titleBelow
          title={currentTitle ?? t("locker.viewer.previewTitle")}
          subtitle={positionLabel ? `${positionLabel}${subtitle ? ` · ${subtitle}` : ""}` : subtitle}
          onClose={onClose}
          onOpenExternal={resolvedMode === "pdf" ? openExternally : undefined}
          rightSlot={
            <View style={styles.actions}>
              {resolvedMode === "video" && availableQualities.length > 1 ? (
                <Pressable
                  onPress={() => void cycleQuality()}
                  style={styles.qualityBtn}
                  hitSlop={10}
                  disabled={qualitySwitching}
                  accessibilityRole="button"
                  accessibilityLabel={`Video quality ${selectedQuality ?? ""}`}
                >
                  {qualitySwitching ? (
                    <ActivityIndicator size="small" color={c.brandTextOn} />
                  ) : (
                    <Text style={styles.qualityBtnText}>
                      {(selectedQuality ?? "auto").toUpperCase()}
                    </Text>
                  )}
                </Pressable>
              ) : null}
              {resolvedMode === "video" ? (
                <Pressable
                  onPress={confirmDownload}
                  style={styles.iconBtn}
                  hitSlop={10}
                  disabled={downloading}
                  accessibilityRole="button"
                  accessibilityLabel={t("locker.viewer.downloadVideoA11y")}
                >
                  {downloading ? (
                    <ActivityIndicator size="small" color={c.brandTextOn} />
                  ) : (
                    <Icon name="download-outline" size={22} color={c.brandTextOn} />
                  )}
                </Pressable>
              ) : null}
              {onEdit ? (
                <Pressable
                  onPress={onEdit}
                  style={styles.iconBtn}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={editAccessibilityLabel ?? "Edit video"}
                >
                  <Icon name="create-outline" size={22} color={c.brandTextOn} />
                </Pressable>
              ) : null}
              {onShareFriends ? (
                <Pressable
                  onPress={confirmShareFriends}
                  style={styles.iconBtn}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={shareFriendsA11y}
                >
                  <Icon name="people-outline" size={22} color={c.brandTextOn} />
                </Pressable>
              ) : null}
              {onShareExternal ? (
                <Pressable
                  onPress={onShareExternal}
                  style={styles.iconBtn}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={shareA11y}
                >
                  <Icon name="share-outline" size={22} color={c.brandTextOn} />
                </Pressable>
              ) : null}
              {onDeleteClip ? (
                <Pressable
                  onPress={confirmDelete}
                  style={styles.iconBtn}
                  hitSlop={10}
                  disabled={deleteBusy}
                  accessibilityRole="button"
                  accessibilityLabel={deleteA11y}
                >
                  {deleteBusy ? (
                    <ActivityIndicator size="small" color={c.brandTextOn} />
                  ) : (
                    <Icon name="trash-outline" size={22} color={c.dangerTextOn} />
                  )}
                </Pressable>
              ) : null}
              {onRemoveFromLocker ? (
                <Pressable
                  onPress={confirmRemove}
                  style={styles.iconBtn}
                  hitSlop={10}
                  disabled={removeBusy}
                  accessibilityRole="button"
                  accessibilityLabel={removeA11y}
                >
                  {removeBusy ? (
                    <ActivityIndicator size="small" color={c.brandTextOn} />
                  ) : (
                    <Icon name="trash-outline" size={22} color={c.dangerTextOn} />
                  )}
                </Pressable>
              ) : null}
            </View>
          }
        />
        {onBook && resolvedMode === "video" ? (
          <Pressable
            onPress={() => onBook(current?.clipId ?? clipId)}
            style={({ pressed }) => [styles.bookStrip, pressed && { opacity: 0.9 }]}
            accessibilityRole="button"
            accessibilityLabel={bookLabel ?? "Book a lesson with this video"}
          >
            <Icon name="calendar-outline" size={18} color={c.brandNavy} />
            <Text style={styles.bookStripText} numberOfLines={1}>
              {bookLabel ?? "Book a lesson with this video"}
            </Text>
            <Icon name="chevron-forward" size={18} color={c.brandNavy} />
          </Pressable>
        ) : null}
        </Animated.View>

        <View
          style={styles.mediaHost}
          onLayout={(e) => setMediaHeight(e.nativeEvent.layout.height)}
        >
          {error ? (
            <View style={styles.center}>
              <Icon name="alert-circle-outline" size={44} color={c.danger} />
              <Text style={styles.errTitle}>{t("locker.viewer.loadErrorTitle")}</Text>
              <Text style={styles.errBody}>
                {errorDetail || t("locker.viewer.loadErrorBody")}
              </Text>
              <Pressable onPress={() => void retryPlayback()} style={styles.primaryBtn}>
                <Icon name="refresh-outline" size={18} color={c.brandTextOn} />
                <Text style={styles.primaryBtnText}>{t("locker.viewer.retry")}</Text>
              </Pressable>
              <Pressable onPress={openExternally} style={styles.primaryBtn}>
                <Icon name="open-outline" size={18} color={c.brandTextOn} />
                <Text style={styles.primaryBtnText}>{t("locker.viewer.openInBrowser")}</Text>
              </Pressable>
            </View>
          ) : resolvedMode === "audio" ? (
            <View style={styles.audioWrap}>
              <LockerAudioPlayer uri={currentUri} title={currentTitle} />
            </View>
          ) : resolvedMode === "pdf" ? (
            <View style={styles.fill}>
              {pdfFileUri || (pdfLocalUri && pdfLocalUri.startsWith("file://")) ? (
                <View style={styles.fill}>
                  <InAppPdfWebView
                    fileUri={pdfFileUri || pdfLocalUri!}
                    onReady={() => setLoading(false)}
                    onError={(message) => {
                      setLoading(false);
                      setError(true);
                      setErrorDetail(
                        message || "The PDF preview could not be rendered."
                      );
                    }}
                  />
                  <View style={styles.pdfIosOpenRow} pointerEvents="box-none">
                    <Pressable
                      onPress={() => void openExternally()}
                      style={styles.primaryBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Open or share PDF"
                    >
                      <Icon name="share-outline" size={18} color={c.brandTextOn} />
                      <Text style={styles.primaryBtnText}>Open / Share</Text>
                    </Pressable>
                  </View>
                </View>
              ) : pdfLocalUri ? (
                // content:// without a file copy — open with the system viewer.
                <View style={styles.center}>
                  <Icon name="document-text-outline" size={52} color={c.brand} />
                  <Text style={styles.errTitle}>{currentTitle || "PDF"}</Text>
                  <Text style={styles.errBody}>
                    Open with your device PDF viewer to read this plan.
                  </Text>
                  <Pressable
                    onPress={() => void openExternally()}
                    style={styles.primaryBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Open PDF"
                  >
                    <Icon name="open-outline" size={18} color={c.brandTextOn} />
                    <Text style={styles.primaryBtnText}>Open PDF</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ) : screenCaptured ? (
            <CaptureBlackoutOverlay />
          ) : canSwipe && mediaHeight > 0 ? (
            <PagerView
              ref={pagerRef}
              style={styles.fill}
              scrollEnabled={!scrubbing && !videoZoomed}
              initialPage={activeIndex}
              onPageSelected={(e) => {
                const next = e.nativeEvent.position;
                setActiveIndex(next);
                onIndexChange?.(next);
              }}
            >
              {items.map((item, pageIndex) => (
                <View key={`${item.uri}-${pageIndex}`} style={styles.fill}>
                  <LockerVideoSurface
                    uri={item.uri}
                    width={screenWidth}
                    height={mediaHeight}
                    isActive={visible && activeIndex === pageIndex}
                    startPaused={videoStartPaused}
                    loadingMode="parent"
                    loadingOverlayVariant="minimal"
                    onLoadingChange={pageIndex === activeIndex ? setLoading : undefined}
                    useNativeVideoControls={false}
                    showCustomControls
                    playbackRate={playbackRate}
                    onCyclePlaybackRate={cyclePlaybackRate}
                    isLandscape={isLandscape}
                    onToggleLandscape={toggleLandscape}
                    onScrubbingChange={setScrubbing}
                    onChromeChange={pageIndex === activeIndex ? handleChromeChange : undefined}
                    onZoomChange={pageIndex === activeIndex ? setVideoZoomed : undefined}
                    onReady={() => {
                      if (pageIndex === activeIndex) setLoading(false);
                    }}
                    onError={() => {
                      if (pageIndex === activeIndex) {
                        setLoading(false);
                        setError(true);
                      }
                    }}
                  />
                </View>
              ))}
            </PagerView>
          ) : mediaHeight > 0 && nativeMode === "video" ? (
            <LockerVideoSurface
              uri={playbackUri}
              width={screenWidth}
              height={mediaHeight}
              isActive={visible}
              startPaused={videoStartPaused}
              loadingMode="parent"
              loadingOverlayVariant="minimal"
              onLoadingChange={setLoading}
              useNativeVideoControls={false}
              showCustomControls
              playbackRate={playbackRate}
              onCyclePlaybackRate={cyclePlaybackRate}
              isLandscape={isLandscape}
              onToggleLandscape={toggleLandscape}
              onScrubbingChange={setScrubbing}
              onChromeChange={handleChromeChange}
              onZoomChange={setVideoZoomed}
              framing={framing}
              autoFrame={autoFrame}
              onToggleAutoFrame={toggleAutoFrame}
              onManualZoomChange={setManualZoom}
              zoomResetKey={zoomResetKey}
              onReady={() => setLoading(false)}
              onError={() => {
                setLoading(false);
                setError(true);
              }}
            />
          ) : mediaHeight > 0 ? (
            <NativeMediaSurface
              uri={currentUri}
              mode={nativeMode}
              width={screenWidth}
              height={mediaHeight}
              isActive={visible}
              startPaused={videoStartPaused}
              loadingMode="parent"
              loadingOverlayVariant="minimal"
              onLoadingChange={setLoading}
              useNativeVideoControls={false}
              showCustomControls={false}
              onReady={() => setLoading(false)}
              onError={() => {
                setLoading(false);
                setError(true);
              }}
            />
          ) : null}

          {framing && !canSwipe && nativeMode === "video" && phonePortrait && !topHidden && !loading && !error ? (
            <Pressable
              style={styles.frameBtn}
              onPress={manualZoom ? () => setZoomResetKey((k) => k + 1) : toggleAutoFrame}
              accessibilityRole="button"
              accessibilityState={{ selected: autoFrame && !manualZoom }}
            >
              <Text style={styles.frameBtnText}>
                {manualZoom
                  ? t("locker.viewer.resetZoom")
                  : autoFrame
                    ? t("locker.viewer.fullView")
                    : t("locker.viewer.autoFrame")}
              </Text>
            </Pressable>
          ) : null}

          {showZoomHint && !loading && !error ? (
            <View style={styles.zoomHint} pointerEvents="none">
              <Text style={styles.frameBtnText}>{t("locker.viewer.zoomHint")}</Text>
            </View>
          ) : null}

          {canSwipe && navVisible && !scrubbing ? (
            <>
              {activeIndex > 0 ? (
                <Pressable
                  style={[styles.navBtn, styles.navBtnLeft]}
                  onPress={() => goToIndex(activeIndex - 1)}
                  accessibilityRole="button"
                  accessibilityLabel={t("locker.viewer.previousVideoA11y")}
                >
                  <Icon name="chevron-back" size={28} color={c.brandTextOn} />
                </Pressable>
              ) : null}
              {activeIndex < items.length - 1 ? (
                <Pressable
                  style={[styles.navBtn, styles.navBtnRight]}
                  onPress={() => goToIndex(activeIndex + 1)}
                  accessibilityRole="button"
                  accessibilityLabel={t("locker.viewer.nextVideoA11y")}
                >
                  <Icon name="chevron-forward" size={28} color={c.brandTextOn} />
                </Pressable>
              ) : null}
            </>
          ) : null}

          {loading && !error && resolvedMode !== "audio" ? (
            <MediaLoadingOverlay
              message={
                resolvedMode === "video"
                  ? recordingSessionId
                    ? t("locker.viewer.loadingSessionRecording", {
                        defaultValue: "Loading your session recording…",
                      })
                    : t("locker.viewer.loadingVideo", { defaultValue: "Loading video…" })
                  : resolvedMode === "pdf"
                    ? t("locker.viewer.loadingGamePlan", {
                        defaultValue: "Opening your NetQwix game plan…",
                      })
                    : t("locker.viewer.loadingPreview")
              }
              variant="branded"
            />
          ) : null}
        </View>
      </Animated.View>
      {overlay}
    </Modal>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: palette.overlayVideo },
      bookStrip: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginHorizontal: space.md,
        marginBottom: space.sm,
        minHeight: layout.minTapTarget,
        paddingHorizontal: space.md,
        borderRadius: radii.pill,
        backgroundColor: palette.brandTextOn,
      },
      bookStripText: { ...typography.labelStrong, color: palette.brandNavy, flex: 1 },
      fill: { flex: 1, backgroundColor: palette.overlayVideo },
      mediaHost: {
        flex: 1,
        position: "relative",
        justifyContent: "center",
        backgroundColor: palette.overlayVideo,
      },
      audioWrap: {
        flex: 1,
        justifyContent: "center",
        paddingHorizontal: space.lg,
      },
      center: {
        flex: 1,
        justifyContent: "center",
        alignItems: "center",
        padding: space.lg,
        gap: space.sm,
      },
      errTitle: {
        ...typography.titleSm,
        color: palette.brandTextOn,
        textAlign: "center",
      },
      errBody: {
        ...typography.bodySm,
        color: palette.textMuted,
        textAlign: "center",
        lineHeight: 20,
      },
      primaryBtn: {
        marginTop: space.md,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        backgroundColor: palette.brandNavy,
        paddingHorizontal: 20,
        paddingVertical: 12,
        borderRadius: radii.md,
      },
      primaryBtnText: {
        color: palette.brandTextOn,
        ...typography.button,
      },
      pdfIosOpenRow: {
        position: "absolute",
        left: 0,
        right: 0,
        bottom: space.lg,
        alignItems: "center",
      },
      actions: { flexDirection: "row", gap: 2, alignItems: "center" },
      iconBtn: {
        width: layout.minTapTarget,
        height: layout.minTapTarget,
        alignItems: "center",
        justifyContent: "center",
      },
      qualityBtn: {
        minWidth: layout.minTapTarget,
        minHeight: layout.minTapTarget,
        paddingHorizontal: 8,
        paddingVertical: 5,
        borderRadius: radii.sm,
        backgroundColor: "rgba(255,255,255,0.14)",
        alignItems: "center",
        justifyContent: "center",
      },
      qualityBtnText: {
        color: palette.brandTextOn,
        ...typography.micro,
      },
      frameBtn: {
        position: "absolute",
        top: 12,
        right: 12,
        minHeight: 36,
        justifyContent: "center",
        paddingHorizontal: 14,
        borderRadius: 18,
        backgroundColor: "rgba(0,0,0,0.6)",
      },
      frameBtnText: { color: "#fff", fontSize: 13, fontWeight: "700" },
      zoomHint: {
        position: "absolute",
        top: 12,
        alignSelf: "center",
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: 18,
        backgroundColor: "rgba(0,0,0,0.6)",
      },
      navBtn: {
        position: "absolute",
        top: "45%",
        width: layout.minTapTarget,
        height: layout.minTapTarget,
        borderRadius: layout.minTapTarget / 2,
        backgroundColor: palette.mediaScrim,
        alignItems: "center",
        justifyContent: "center",
      },
      navBtnLeft: { left: space.sm },
      navBtnRight: { right: space.sm },
    })
  );
}
