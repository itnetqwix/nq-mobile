import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useMemo, useState } from "react";
import { FlashList } from "@shopify/flash-list";
import {
  Alert,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Button, EmptyState } from "../../../components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useAuth } from "../../auth/context/AuthContext";
import { useGuestMode } from "../../auth/hooks/useGuestMode";
import { useRequireAuth } from "../../auth/hooks/useRequireAuth";
import { LockerViewerModal } from "../../dashboard/components/locker/LockerViewerModal";
import {
  CapturedShareSheet,
  type CapturedShareTarget,
} from "../components/CapturedShareSheet";
import { CaptureQuickLabelModal } from "../components/CaptureQuickLabelModal";
import { useInlineClipRecording } from "../useInlineClipRecording";
import {
  getCapturedClips,
  deleteCapturedClip,
  saveCapturedClip,
  backfillCapturedClipThumbnails,
  type CapturedClip,
  capturedClipFileExists,
} from "../capturedClipsStorage";
import type * as ImagePicker from "expo-image-picker";
import { promptImportCapturedVideos } from "../pickCapturedVideo";
import * as VideoThumbnails from "expo-video-thumbnails";
import { floatingTabBarBottomInset } from "../../../navigation/FloatingTabBar";
import type { CaptureStackParamList } from "../../../navigation/CaptureNavigator";
import { brandImages } from "../../../constants/images";
import { FLASHLIST_PERF_DEFAULTS } from "../../../lib/lists/flatListPerf";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { haptics } from "../../../lib/haptics";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";

export function CapturedLibraryScreen() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: palette.background ?? palette.surface },
      header: {
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: palette.border,
        backgroundColor: palette.surfaceElevated,
      },
      backBtn: { padding: 4, width: 32 },
      title: {
        flex: 1,
        ...typography.subtitle,
        marginLeft: space.sm,
        color: palette.brandNavy ?? palette.text,
        fontWeight: "800",
      },
      headerAction: { padding: 6 },
      headerActions: { flexDirection: "row", alignItems: "center" },
      cancelText: { color: palette.brand, fontWeight: "600", fontSize: 15 },
      recordHero: {
        marginHorizontal: space.md,
        marginTop: space.md,
        marginBottom: space.sm,
        padding: space.md,
        borderRadius: radii.xl,
        backgroundColor: palette.brandNavy,
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
      },
      recordHeroText: { flex: 1 },
      recordHeroTitle: {
        ...typography.label,
        fontWeight: "800",
        color: palette.brandTextOn,
        fontSize: 16,
      },
      recordHeroBody: {
        ...typography.caption,
        color: palette.brandTextOn,
        opacity: 0.85,
        marginTop: 2,
      },
      recordHeroCta: {
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: palette.brandAccent,
        alignItems: "center",
        justifyContent: "center",
      },
      selectBar: {
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        backgroundColor: palette.surfaceMuted,
        gap: space.sm,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: palette.border,
      },
      selectBarText: { ...typography.bodySm, color: palette.textSecondary, fontWeight: "600" },
      selectActions: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
      selectAction: {
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: 10,
        paddingVertical: 7,
        borderRadius: radii.pill,
        backgroundColor: palette.surfaceElevated,
        borderWidth: 1,
        borderColor: palette.border,
      },
      selectActionTextDark: { color: palette.brand, fontWeight: "700", fontSize: 12 },
      listHeading: {
        marginHorizontal: space.md,
        marginTop: space.sm,
        marginBottom: space.xs,
        fontSize: 13,
        fontWeight: "700",
        color: palette.textMuted,
        textTransform: "uppercase",
        letterSpacing: 0.4,
      },
      list: { paddingHorizontal: space.md },
      clipRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        paddingVertical: 12,
        paddingHorizontal: space.sm,
        borderRadius: radii.xl,
        marginBottom: 8,
        backgroundColor: palette.surfaceElevated,
        borderWidth: 1,
        borderColor: palette.border,
      },
      clipRowSelected: {
        borderColor: palette.brand,
        backgroundColor: palette.brandSubtle,
      },
      check: {
        width: 22,
        height: 22,
        borderRadius: 11,
        borderWidth: 2,
        borderColor: palette.borderStrong,
        alignItems: "center",
        justifyContent: "center",
      },
      checkOn: { backgroundColor: palette.brand, borderColor: palette.brand },
      shareArrow: {
        width: 34,
        height: 34,
        borderRadius: 17,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.brandSubtle,
        borderWidth: 1,
        borderColor: palette.brandAccentSubtle,
      },
      shareArrowPressed: { backgroundColor: palette.brandAccentSubtle },
      selectHintBar: {
        marginHorizontal: space.md,
        marginBottom: space.sm,
        padding: space.sm,
        borderRadius: radii.md,
        backgroundColor: palette.brandSubtle,
      },
      selectHintText: { ...typography.bodySm, color: palette.brand },
      thumb: {
        width: 56,
        height: 56,
        marginLeft: space.xs,
        borderRadius: radii.md,
        backgroundColor: palette.overlayVideo,
        overflow: "hidden",
        position: "relative",
      },
      thumbImage: {
        ...StyleSheet.absoluteFillObject,
      },
      thumbPlay: {
        ...StyleSheet.absoluteFillObject,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.scrim,
      },
      clipMeta: { flex: 1 },
      clipDate: { fontSize: 14, fontWeight: "600", color: palette.text },
      clipDur: { fontSize: 12, color: palette.textMuted, marginTop: 2 },
      emptyActions: {
        alignSelf: "stretch",
        maxWidth: 320,
        gap: space.sm,
        marginTop: space.md,
      },
      emptyWrap: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: space.xl,
      },
      emptyFeatures: {
        gap: 8,
        marginTop: space.sm,
        alignItems: "center",
      },
      emptyFeatureRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
      },
      emptyFeatureText: { fontSize: 13, color: palette.textSecondary, fontWeight: "500" },
      fab: {
        position: "absolute",
        width: 64,
        height: 64,
        borderRadius: 32,
        backgroundColor: palette.brandNavy ?? palette.brand,
        alignItems: "center",
        justifyContent: "center",
        shadowColor: palette.text,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.28,
        shadowRadius: 10,
        elevation: 8,
      },
    })
  );

  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<CaptureStackParamList>>();
  const route = useRoute<RouteProp<CaptureStackParamList, "CapturedLibrary">>();
  const uploadForFriend = route.params?.uploadForFriend;
  const { user } = useAuth();
  const isGuest = useGuestMode();
  const { requireAuth } = useRequireAuth();
  const userId = user?._id != null ? String(user._id) : null;
  const [clips, setClips] = useState<CapturedClip[]>([]);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [viewerClip, setViewerClip] = useState<CapturedClip | null>(null);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [shareSheetVisible, setShareSheetVisible] = useState(false);
  const [shareClip, setShareClip] = useState<CapturedClip | null>(null);
  const [labelModalVisible, setLabelModalVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pendingThumbUri, setPendingThumbUri] = useState<string | null>(null);
  const [pendingAsset, setPendingAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [defaultLabel, setDefaultLabel] = useState("");

  const load = useCallback(async () => {
    const c = await backfillCapturedClipThumbnails(userId);
    setClips(c);
    setViewerClip((prev) => {
      if (prev && c.some((clip) => clip.id === prev.id)) return prev;
      return null;
    });
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const canGoBack = navigation.canGoBack();
  const fabBottom = floatingTabBarBottomInset(insets.bottom) + 8;

  const onInlineCaptured = useCallback(
    (capture: { asset: ImagePicker.ImagePickerAsset; thumbUri: string | null }) => {
      setPendingAsset(capture.asset);
      setPendingThumbUri(capture.thumbUri);
      setDefaultLabel("");
      setLabelModalVisible(true);
    },
    []
  );

  const onImportVideo = useCallback(() => {
    promptImportCapturedVideos((assets) => {
      void (async () => {
        if (assets.length === 1) {
          const asset = assets[0]!;
          let thumbUri: string | null = null;
          try {
            const thumb = await VideoThumbnails.getThumbnailAsync(asset.uri, { time: 500 });
            thumbUri = thumb.uri;
          } catch {
            /* no thumb */
          }
          setPendingAsset(asset);
          setPendingThumbUri(thumbUri);
          setDefaultLabel("");
          setLabelModalVisible(true);
          return;
        }

        // Multi-import: save each with a default label so share/upload can pick
        // them up without a sequential labeling loop (web multi-pick parity).
        try {
          for (let i = 0; i < assets.length; i += 1) {
            const asset = assets[i]!;
            let thumbUri: string | undefined;
            try {
              const thumb = await VideoThumbnails.getThumbnailAsync(asset.uri, { time: 500 });
              thumbUri = thumb.uri;
            } catch {
              /* no thumb */
            }
            const label =
              asset.fileName?.replace(/\.[^/.]+$/, "").trim() ||
              t("capture.library.importedLabel", {
                defaultValue: "Imported video {{n}}",
                n: i + 1,
              });
            await saveCapturedClip(userId, {
              id: `capture_${Date.now()}_${i}`,
              uri: asset.uri,
              createdAt: new Date().toISOString(),
              label,
              durationSecs:
                asset.duration != null ? Math.round(asset.duration) : undefined,
              fileSizeBytes: asset.fileSize,
              mimeType: asset.mimeType ?? "video/mp4",
              thumbUri,
            });
          }
          haptics.success();
          void load();
          Alert.alert(
            t("capture.library.importDoneTitle", { defaultValue: "Videos imported" }),
            t("capture.library.importDoneBody", {
              defaultValue:
                "{{count}} videos ready. Select them to upload or share with friends.",
              count: assets.length,
            })
          );
        } catch {
          Alert.alert(t("common.error"), t("capture.library.saveErrorBody"));
        }
      })();
    });
  }, [load, t, userId]);

  const { startRecording, busy: recordingBusy } = useInlineClipRecording({
    onCaptured: onInlineCaptured,
  });

  const saveLabeledClip = useCallback(
    async (label: string) => {
      if (!pendingAsset?.uri) return;
      setSaving(true);
      try {
        const id = `capture_${Date.now()}`;
        const durationSecs =
          pendingAsset.duration != null ? Math.round(pendingAsset.duration) : undefined;
        await saveCapturedClip(userId, {
          id,
          uri: pendingAsset.uri,
          createdAt: new Date().toISOString(),
          label,
          durationSecs,
          fileSizeBytes: pendingAsset.fileSize,
          mimeType: pendingAsset.mimeType ?? "video/mp4",
          thumbUri: pendingThumbUri ?? undefined,
        });
        setLabelModalVisible(false);
        setPendingAsset(null);
        setPendingThumbUri(null);
        haptics.success();
        void load();
      } catch {
        Alert.alert(t("common.error"), t("capture.library.saveErrorBody"));
      } finally {
        setSaving(false);
      }
    },
    [load, pendingAsset, pendingThumbUri, t, userId]
  );

  const selectedClips = useMemo(
    () => clips.filter((c) => selected.has(c.id)),
    [clips, selected]
  );

  const capturePlaylist = useMemo(
    () =>
      clips.map((clip) => ({
        uri: clip.uri,
        title: clip.label?.trim() || t("capture.library.clipDefault"),
        mode: "video" as const,
      })),
    [clips, t]
  );

  const openViewer = useCallback((clip: CapturedClip) => {
    void (async () => {
      const exists = await capturedClipFileExists(clip.uri);
      if (!exists) {
        Alert.alert(
          t("capture.library.clipUnavailableTitle"),
          t("capture.library.clipUnavailableBody")
        );
        return;
      }
      const idx = clips.findIndex((row) => row.id === clip.id);
      setViewerIndex(idx >= 0 ? idx : 0);
      setViewerClip(clip);
    })();
  }, [clips, t]);

  const toggleSelect = (id: string) => {
    haptics.select();
    setSelected((s) => {
      const next = new Set(s);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const exitSelectMode = () => {
    haptics.tap();
    setSelectMode(false);
    setSelected(new Set());
  };

  const confirmDelete = (ids: string[]) => {
    if (ids.length === 0) return;
    haptics.warning();
    Alert.alert(
      t("capture.library.deleteTitle"),
      ids.length === 1
        ? t("capture.library.deleteBodyOne")
        : t("capture.library.deleteBodyMany", { count: ids.length }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("capture.library.delete"),
          style: "destructive",
          onPress: async () => {
            for (const id of ids) {
              await deleteCapturedClip(userId, id);
            }
            if (viewerClip && ids.includes(viewerClip.id)) setViewerClip(null);
            exitSelectMode();
            void load();
            haptics.success();
            Alert.alert(
              t("capture.library.deletedTitle"),
              ids.length === 1
                ? t("capture.library.deletedBodyOne")
                : t("capture.library.deletedBodyMany", { count: ids.length })
            );
          },
        },
      ]
    );
  };

  const pickClipsForShare = (): CapturedClip[] => {
    if (selectMode && selectedClips.length > 0) return selectedClips;
    if (shareClip) return [shareClip];
    if (viewerClip) return [viewerClip];
    return [];
  };

  const navigateToUpload = (target: CapturedShareTarget, clipList: CapturedClip[]) => {
    if (clipList.length === 0) {
      Alert.alert(t("capture.library.selectClipTitle"), t("capture.library.selectClipBody"));
      return;
    }
    if (isGuest) {
      requireAuth(undefined, {
        intent: "capture_upload",
        messageKey: "guest.signInToContinue",
        screen: "SignUp",
      });
      return;
    }
    haptics.tap();
    navigation.navigate("CapturedClipUpload", {
      clips: clipList,
      shareTarget: target,
      showPrepareStep: clipList.length === 1,
      uploadForFriend,
    });
    setShareSheetVisible(false);
    setShareClip(null);
    exitSelectMode();
  };

  const openShareTarget = (target: CapturedShareTarget) => {
    navigateToUpload(target, pickClipsForShare());
  };

  const openUploadForClip = (clip: CapturedClip) => {
    haptics.tap();
    if (uploadForFriend) {
      navigateToUpload("my-clips", [clip]);
      return;
    }
    setShareClip(clip);
    setShareSheetVisible(true);
  };

  const formatDuration = (secs?: number) => {
    if (!secs) return "";
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return m > 0 ? `${m}:${s.toString().padStart(2, "0")}` : `0:${s.toString().padStart(2, "0")}`;
  };

  const renderItem = ({ item, index }: { item: CapturedClip; index: number }) => {
    const isSelected = selected.has(item.id);
    return (
      <FadeInView index={index} direction="scale">
        <Pressable
          style={[styles.clipRow, isSelected && styles.clipRowSelected]}
          onPress={() => {
            if (selectMode) {
              toggleSelect(item.id);
              return;
            }
            haptics.tap();
            openViewer(item);
          }}
          onLongPress={() => {
            haptics.impact();
            if (!selectMode) setSelectMode(true);
            toggleSelect(item.id);
          }}
          accessibilityRole="button"
          accessibilityLabel={
            selectMode ? t("capture.library.toggleSelectionA11y") : t("capture.library.playClipA11y")
          }
        >
          {selectMode ? (
            <View style={[styles.check, isSelected && styles.checkOn]}>
              {isSelected && <Ionicons name="checkmark" size={12} color={c.brandTextOn} />}
            </View>
          ) : (
            <Pressable
              style={({ pressed }) => [styles.shareArrow, pressed && styles.shareArrowPressed]}
              onPress={() => openUploadForClip(item)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t("capture.library.openSharingA11y")}
            >
              <Ionicons name="chevron-forward" size={18} color={c.brand} />
            </Pressable>
          )}
          <View style={styles.thumb}>
            {item.thumbUri ? (
              <Image source={{ uri: item.thumbUri }} style={styles.thumbImage} resizeMode="cover" />
            ) : (
              <Image source={brandImages.defaultVideoThumb} style={styles.thumbImage} resizeMode="cover" />
            )}
            <View style={styles.thumbPlay}>
              <Ionicons name="play" size={16} color={c.brandTextOn} />
            </View>
          </View>
          <View style={styles.clipMeta}>
            <Text style={styles.clipDate} numberOfLines={1}>
              {item.label?.trim() ||
                new Date(item.createdAt).toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
            </Text>
            {item.durationSecs ? (
              <Text style={styles.clipDur}>{formatDuration(item.durationSecs)}</Text>
            ) : null}
          </View>
          {!selectMode ? (
            <Ionicons name="play-circle-outline" size={22} color={c.iconMuted} />
          ) : null}
        </Pressable>
      </FadeInView>
    );
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        {canGoBack ? (
          <Pressable
            style={styles.backBtn}
            onPress={() => {
              haptics.tap();
              navigation.goBack();
            }}
            accessibilityRole="button"
            accessibilityLabel={t("common.back")}
          >
            <Ionicons name="arrow-back" size={24} color={c.brand} />
          </Pressable>
        ) : (
          <View style={styles.backBtn} />
        )}
        <Text style={styles.title}>{t("capture.library.title")}</Text>
        {selectMode ? (
          <Pressable style={styles.headerAction} onPress={exitSelectMode}>
            <Text style={styles.cancelText}>{t("common.cancel")}</Text>
          </Pressable>
        ) : (
          <View style={styles.headerActions}>
            <Pressable
              style={styles.headerAction}
              onPress={onImportVideo}
              accessibilityRole="button"
              accessibilityLabel={t("capture.library.importVideoA11y")}
            >
              <Ionicons name="cloud-upload-outline" size={22} color={c.brand} />
            </Pressable>
            <Pressable
              style={styles.headerAction}
              onPress={() => {
                haptics.tap();
                setSelectMode(true);
              }}
              disabled={clips.length === 0}
              accessibilityRole="button"
              accessibilityLabel={t("capture.library.selectClipsA11y")}
            >
              <Ionicons name="checkbox-outline" size={22} color={c.brand} />
            </Pressable>
          </View>
        )}
      </View>

      {!selectMode ? (
        <Pressable
          style={({ pressed }) => [styles.recordHero, pressed && { opacity: 0.94 }]}
          onPress={() => void startRecording()}
          disabled={recordingBusy}
          accessibilityRole="button"
          accessibilityLabel={t("capture.library.recordNewClipA11y")}
        >
          <View style={styles.recordHeroText}>
            <Text style={styles.recordHeroTitle}>
              {recordingBusy
                ? t("capture.library.openingCamera")
                : t("capture.library.recordClip", { defaultValue: "Record New Clip" })}
            </Text>
            <Text style={styles.recordHeroBody}>
              {t("capture.library.recordHeroBody", {
                defaultValue: "Capture practice footage and label it for your locker.",
              })}
            </Text>
          </View>
          <View style={styles.recordHeroCta}>
            <Ionicons name="videocam" size={22} color="#fff" />
          </View>
        </Pressable>
      ) : null}

      {selectMode && selected.size === 0 ? (
        <View style={styles.selectHintBar}>
          <Text style={styles.selectHintText}>{t("capture.library.selectHint")}</Text>
        </View>
      ) : null}

      {selectMode && selected.size > 0 ? (
        <View style={styles.selectBar}>
          <Text style={styles.selectBarText}>
            {t("capture.library.selectedCount", { count: selected.size })}
          </Text>
          <View style={styles.selectActions}>
            <Button
              label={t("capture.library.delete")}
              variant="danger"
              size="sm"
              leftIcon="trash-outline"
              fullWidth={false}
              onPress={() => confirmDelete([...selected])}
            />
            <Pressable
              style={styles.selectAction}
              onPress={() => openShareTarget("my-clips")}
            >
              <Ionicons name="folder-outline" size={16} color={c.brand} />
              <Text style={styles.selectActionTextDark}>{t("capture.library.myClips")}</Text>
            </Pressable>
            <Pressable
              style={styles.selectAction}
              onPress={() => openShareTarget("friends")}
            >
              <Ionicons name="people-outline" size={16} color={c.brand} />
              <Text style={styles.selectActionTextDark}>{t("capture.library.friends")}</Text>
            </Pressable>
            <Pressable
              style={styles.selectAction}
              onPress={() => openShareTarget("email")}
            >
              <Ionicons name="mail-outline" size={16} color={c.brand} />
              <Text style={styles.selectActionTextDark}>{t("capture.library.email")}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {clips.length === 0 ? (
        <View style={styles.emptyWrap}>
          <EmptyState
            icon="videocam"
            title={t("capture.library.emptyTitle")}
            description={t("capture.library.emptyDescription")}
          />
          <View style={styles.emptyFeatures}>
            <View style={styles.emptyFeatureRow}>
              <Ionicons name="lock-closed-outline" size={16} color={c.success} />
              <Text style={styles.emptyFeatureText}>{t("capture.library.emptyFeaturePrivate")}</Text>
            </View>
            <View style={styles.emptyFeatureRow}>
              <Ionicons name="cloud-upload-outline" size={16} color={c.brand} />
              <Text style={styles.emptyFeatureText}>{t("capture.library.emptyFeatureImport")}</Text>
            </View>
          </View>
          <View style={styles.emptyActions}>
            <Button
              label={
                recordingBusy
                  ? t("capture.library.openingCamera")
                  : t("capture.library.recordClip")
              }
              leftIcon="videocam"
              loading={recordingBusy}
              disabled={recordingBusy}
              onPress={() => void startRecording()}
              accessibilityLabel={t("capture.library.recordFirstClipA11y")}
            />
            <Button
              label={t("capture.library.importFromGallery")}
              variant="secondary"
              leftIcon="cloud-upload-outline"
              onPress={onImportVideo}
            />
          </View>
        </View>
      ) : (
        <>
          <Text style={styles.listHeading}>
            {t("capture.library.listHeading", { count: clips.length })}
          </Text>
          <FlashList
            data={clips}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            contentContainerStyle={[styles.list, { paddingBottom: fabBottom + 72 }]}
            showsVerticalScrollIndicator={false}
            {...FLASHLIST_PERF_DEFAULTS}
          />
        </>
      )}

      {clips.length > 0 ? (
        <Pressable
          style={[styles.fab, { bottom: fabBottom, left: space.lg }]}
          onPress={() => void startRecording()}
          disabled={recordingBusy}
          accessibilityRole="button"
          accessibilityLabel={t("capture.library.recordNewClipA11y")}
        >
          <Ionicons name="videocam" size={28} color={c.brandTextOn} />
        </Pressable>
      ) : null}

      <CaptureQuickLabelModal
        visible={labelModalVisible}
        defaultLabel={defaultLabel}
        busy={saving}
        onCancel={() => {
          if (saving) return;
          setLabelModalVisible(false);
          setPendingAsset(null);
          setPendingThumbUri(null);
        }}
        onSave={(label) => void saveLabeledClip(label)}
      />

      <LockerViewerModal
        visible={!!viewerClip && !selectMode}
        videoStartPaused
        onClose={() => setViewerClip(null)}
        uri={viewerClip?.uri ?? ""}
        title={viewerClip?.label?.trim() || t("capture.library.clipDefault")}
        mode="video"
        playlist={capturePlaylist}
        initialIndex={viewerIndex}
        onIndexChange={(idx) => {
          setViewerIndex(idx);
          const next = clips[idx];
          if (next) setViewerClip(next);
        }}
        onDeleteClip={
          viewerClip
            ? async () => {
                await deleteCapturedClip(userId, viewerClip.id);
                setViewerClip(null);
                void load();
                haptics.success();
                Alert.alert(
                  t("capture.library.deletedTitle"),
                  t("capture.library.deletedFromDevice")
                );
              }
            : undefined
        }
        onShareExternal={
          viewerClip
            ? () => {
                haptics.tap();
                setShareSheetVisible(true);
              }
            : undefined
        }
        shareAccessibilityLabel={t("capture.library.shareClipA11y")}
      />

      <CapturedShareSheet
        visible={shareSheetVisible}
        onClose={() => {
          setShareSheetVisible(false);
          setShareClip(null);
        }}
        onSelect={openShareTarget}
      />
    </View>
  );
}
