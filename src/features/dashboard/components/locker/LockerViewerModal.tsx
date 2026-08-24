import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import { resolvePdfForViewing } from "../../../../lib/resolvePdfForViewing";
import { LockerAudioPlayer } from "./LockerAudioPlayer";
import { MeetingWatermark } from "../../../calling/components/MeetingWatermark";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";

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
  onDeleteClip?: () => void;
  deleteBusy?: boolean;
  deleteAccessibilityLabel?: string;
  onRemoveFromLocker?: () => void;
  removeBusy?: boolean;
  removeAccessibilityLabel?: string;
  onShareExternal?: () => void;
  shareAccessibilityLabel?: string;
  onShareFriends?: () => void;
  shareFriendsAccessibilityLabel?: string;
  /** Game-plan / report id → https://netqwix.com/game-plans/{id} in Open/Share. */
  planId?: string;
  /** Capture library: require explicit play tap instead of auto-playing on open. */
  videoStartPaused?: boolean;
  /** Session recording playback — watermark overlay. */
  watermarkSessionId?: string | null;
  watermarkEmail?: string | null;
};

type LockerVideoSurfaceProps = Omit<NativeMediaSurfaceProps, "mode" | "onError"> & {
  onError?: () => void;
};

/** Video surface that retries the alternate S3/CDN host before surfacing an error. */
function LockerVideoSurface({ uri, onError, ...rest }: LockerVideoSurfaceProps) {
  const [activeUri, setActiveUri] = useState(uri);

  useEffect(() => {
    setActiveUri(uri);
  }, [uri]);

  const handleError = useCallback(() => {
    const alt = getAlternatePlaybackUrl(activeUri);
    if (alt && alt !== activeUri) {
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
  shareAccessibilityLabel,
  onShareFriends,
  shareFriendsAccessibilityLabel,
  planId,
  videoStartPaused = false,
  watermarkSessionId,
  watermarkEmail,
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
  const [mediaHeight, setMediaHeight] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [pdfLocalUri, setPdfLocalUri] = useState<string | null>(null);
  const [pdfAccessUrl, setPdfAccessUrl] = useState<string | null>(null);
  const [pdfFileUri, setPdfFileUri] = useState<string | null>(null);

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

  const nativeMode = resolvedMode === "video" ? "video" : "image";

  useEffect(() => {
    if (visible) {
      const next = Math.min(Math.max(0, initialIndex), Math.max(0, items.length - 1));
      setActiveIndex(next);
      pagerRef.current?.setPageWithoutAnimation?.(next);
      setError(false);
      setErrorDetail(null);
      setLoading(currentMode !== "audio" && !isLikelyAudio(currentUri));
    }
  }, [visible, initialIndex, items.length, currentUri, currentMode]);

  useEffect(() => {
    if (!visible) return;
    setError(false);
    setLoading(currentMode !== "audio" && !isLikelyAudio(currentUri));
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
        const resolved = await resolvePdfForViewing(currentUri);
        if (cancelled) return;
        setPdfLocalUri(resolved.localUri);
        setPdfAccessUrl(resolved.accessUrl);
        setPdfFileUri(resolved.fileUri);
        setLoading(false);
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
    Alert.alert(
      t("locker.viewer.saveToLibraryTitle"),
      t("locker.viewer.saveToLibraryBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("locker.viewer.download"),
          onPress: () => {
            setDownloading(true);
            void downloadVideoToLibrary({
              uri: currentUri,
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
            }).finally(() => setDownloading(false));
          },
        },
      ]
    );
  }, [currentUri, currentTitle, t]);

  const confirmDelete = useCallback(() => {
    if (!onDeleteClip) return;
    Alert.alert(t("locker.viewer.deleteClipTitle"), t("locker.viewer.deleteClipBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("locker.viewer.delete"), style: "destructive", onPress: onDeleteClip },
    ]);
  }, [onDeleteClip, t]);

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
      onRequestClose={onClose}
    >
      <StatusBar barStyle="light-content" />
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <MediaViewerChrome
          title={currentTitle ?? t("locker.viewer.previewTitle")}
          subtitle={positionLabel ? `${positionLabel}${subtitle ? ` · ${subtitle}` : ""}` : subtitle}
          onClose={onClose}
          onOpenExternal={resolvedMode === "pdf" ? openExternally : undefined}
          rightSlot={
            <View style={styles.actions}>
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
                    <Ionicons name="download-outline" size={22} color={c.brandTextOn} />
                  )}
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
                  <Ionicons name="people-outline" size={22} color={c.brandTextOn} />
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
                  <Ionicons name="share-outline" size={22} color={c.brandTextOn} />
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
                    <Ionicons name="trash-outline" size={22} color={c.dangerTextOn} />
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
                    <Ionicons name="trash-outline" size={22} color={c.dangerTextOn} />
                  )}
                </Pressable>
              ) : null}
            </View>
          }
        />

        <View
          style={styles.mediaHost}
          onLayout={(e) => setMediaHeight(e.nativeEvent.layout.height)}
        >
          {error ? (
            <View style={styles.center}>
              <Ionicons name="alert-circle-outline" size={44} color={c.danger} />
              <Text style={styles.errTitle}>{t("locker.viewer.loadErrorTitle")}</Text>
              <Text style={styles.errBody}>
                {errorDetail || t("locker.viewer.loadErrorBody")}
              </Text>
              <Pressable onPress={openExternally} style={styles.primaryBtn}>
                <Ionicons name="open-outline" size={18} color={c.brandTextOn} />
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
                    onError={() => {
                      // Keep Open PDF available — in-app render can fail offline (CDN).
                      setLoading(false);
                    }}
                  />
                  <View style={styles.pdfIosOpenRow} pointerEvents="box-none">
                    <Pressable
                      onPress={() => void openExternally()}
                      style={styles.primaryBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Open or share PDF"
                    >
                      <Ionicons name="share-outline" size={18} color={c.brandTextOn} />
                      <Text style={styles.primaryBtnText}>Open / Share</Text>
                    </Pressable>
                  </View>
                </View>
              ) : pdfLocalUri ? (
                // content:// without a file copy — open with the system viewer.
                <View style={styles.center}>
                  <Ionicons name="document-text-outline" size={52} color={c.brand} />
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
                    <Ionicons name="open-outline" size={18} color={c.brandTextOn} />
                    <Text style={styles.primaryBtnText}>Open PDF</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ) : canSwipe && mediaHeight > 0 ? (
            <PagerView
              ref={pagerRef}
              style={styles.fill}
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
              uri={currentUri}
              width={screenWidth}
              height={mediaHeight}
              isActive={visible}
              startPaused={videoStartPaused}
              loadingMode="parent"
              loadingOverlayVariant="minimal"
              onLoadingChange={setLoading}
              useNativeVideoControls={false}
              showCustomControls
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

          {canSwipe ? (
            <>
              {activeIndex > 0 ? (
                <Pressable
                  style={[styles.navBtn, styles.navBtnLeft]}
                  onPress={() => goToIndex(activeIndex - 1)}
                  accessibilityRole="button"
                  accessibilityLabel={t("locker.viewer.previousVideoA11y")}
                >
                  <Ionicons name="chevron-back" size={28} color={c.brandTextOn} />
                </Pressable>
              ) : null}
              {activeIndex < items.length - 1 ? (
                <Pressable
                  style={[styles.navBtn, styles.navBtnRight]}
                  onPress={() => goToIndex(activeIndex + 1)}
                  accessibilityRole="button"
                  accessibilityLabel={t("locker.viewer.nextVideoA11y")}
                >
                  <Ionicons name="chevron-forward" size={28} color={c.brandTextOn} />
                </Pressable>
              ) : null}
            </>
          ) : null}

          {loading && !error && resolvedMode !== "audio" ? (
            <MediaLoadingOverlay
              message={
                resolvedMode === "video"
                  ? t("locker.viewer.loadingVideo")
                  : t("locker.viewer.loadingPreview")
              }
              variant={resolvedMode === "video" ? "minimal" : "branded"}
            />
          ) : null}
          {(resolvedMode === "video" || resolvedMode === "audio") &&
          watermarkSessionId ? (
            <MeetingWatermark
              email={watermarkEmail}
              sessionId={watermarkSessionId}
            />
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: palette.overlayVideo },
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
        fontWeight: "700",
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
        fontWeight: "700",
        fontSize: 15,
      },
      pdfIosOpenRow: {
        position: "absolute",
        left: 0,
        right: 0,
        bottom: space.lg,
        alignItems: "center",
      },
      actions: { flexDirection: "row", gap: 2, alignItems: "center" },
      iconBtn: { padding: 4 },
      navBtn: {
        position: "absolute",
        top: "45%",
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: palette.mediaScrim,
        alignItems: "center",
        justifyContent: "center",
      },
      navBtnLeft: { left: space.sm },
      navBtnRight: { right: space.sm },
    })
  );
}
