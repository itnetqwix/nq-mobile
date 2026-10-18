import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as VideoThumbnails from "expo-video-thumbnails";
import React, { useCallback, useState } from "react";
import {
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import { layout, radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { useAuth } from "../../auth/context/AuthContext";
import { saveCapturedClip } from "../capturedClipsStorage";
import { CaptureQuickLabelModal } from "../components/CaptureQuickLabelModal";
import {
  ClipUploadPrepareModal,
  type PreparedClipUpload,
} from "../../dashboard/components/locker/ClipUploadPrepareModal";
import { haptics } from "../../../lib/haptics";
import { Icon } from "@/components/ui";

async function resolveFileSize(uri: string, reported?: number | null): Promise<number | undefined> {
  if (typeof reported === "number" && reported > 0) return reported;
  try {
    const info = await FileSystem.getInfoAsync(uri, { size: true });
    if (info.exists && "size" in info && typeof info.size === "number" && info.size > 0) {
      return info.size;
    }
  } catch {
    /* size unknown */
  }
  return undefined;
}

function defaultClipLabel(): string {
  return `Clip ${new Date().toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}

export function CaptureScreen() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: palette.background ?? palette.surface },
      topBar: {
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: palette.border,
        backgroundColor: palette.surfaceElevated,
      },
      backBtn: {
        width: layout.minTapTarget,
        height: layout.minTapTarget,
        alignItems: "center",
        justifyContent: "center",
      },
      topSpacer: { width: layout.minTapTarget },
      title: {
        flex: 1,
        ...typography.subtitle,
        marginLeft: space.sm,
        textAlign: "center",
        color: palette.brandNavy ?? palette.text,
        fontWeight: "800",
      },
      body: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        padding: space.xl,
        gap: space.md,
      },
      studioCard: {
        width: "100%",
        maxWidth: 360,
        backgroundColor: palette.brandNavy,
        borderRadius: radii.xl,
        padding: space.lg,
        alignItems: "center",
        gap: space.md,
      },
      iconCircle: {
        width: 100,
        height: 100,
        borderRadius: 50,
        backgroundColor: "rgba(255,255,255,0.14)",
        borderWidth: 2,
        borderColor: "rgba(255,255,255,0.22)",
        alignItems: "center",
        justifyContent: "center",
      },
      heading: {
        ...typography.titleMd,
        fontWeight: "800",
        color: palette.brandTextOn,
        textAlign: "center",
      },
      sub: {
        ...typography.bodySm,
        color: palette.brandTextOn,
        opacity: 0.88,
        textAlign: "center",
        lineHeight: 22,
        maxWidth: 300,
      },
      recordBtnWrap: { marginTop: space.xs, alignSelf: "stretch", alignItems: "center" },
      shutterOuter: {
        width: "100%",
        borderRadius: radii.md,
        overflow: "hidden",
      },
      shutterBtn: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        height: 52,
        borderRadius: radii.md,
        backgroundColor: palette.brandAccent,
      },
      shutterLabel: {
        ...typography.button,
        color: palette.brandTextOn,
        fontWeight: "700",
      },
      flashOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: "#fff",
        pointerEvents: "none",
      },
    })
  );

  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const reduceMotion = useReduceMotion();
  const shutterScale = useSharedValue(1);
  const flashOpacity = useSharedValue(0);
  const shutterStyle = useAnimatedStyle(() => ({
    transform: [{ scale: shutterScale.value }],
  }));
  const flashStyle = useAnimatedStyle(() => ({ opacity: flashOpacity.value }));
  const userId = user?._id != null ? String(user._id) : null;
  const [saving, setSaving] = useState(false);
  const [labelModalVisible, setLabelModalVisible] = useState(false);
  const [prepareVisible, setPrepareVisible] = useState(false);
  const [thumbUri, setThumbUri] = useState<string | null>(null);
  const [thumbBusy, setThumbBusy] = useState(false);
  const [pendingAsset, setPendingAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [defaultLabel, setDefaultLabel] = useState(defaultClipLabel());

  const saveLabeledClip = useCallback(
    async (label: string) => {
      if (!pendingAsset?.uri) return;
      setSaving(true);
      try {
        const id = `capture_${Date.now()}`;
        const durationSecs =
          pendingAsset.duration != null ? Math.round(pendingAsset.duration) : undefined;
        const fileSizeBytes = await resolveFileSize(pendingAsset.uri, pendingAsset.fileSize);
        await saveCapturedClip(userId, {
          id,
          uri: pendingAsset.uri,
          createdAt: new Date().toISOString(),
          label,
          durationSecs,
          fileSizeBytes,
          mimeType: pendingAsset.mimeType ?? "video/mp4",
        });
        setLabelModalVisible(false);
        setPrepareVisible(false);
        setPendingAsset(null);
        setThumbUri(null);
        haptics.success();
        navigation.goBack();
      } catch {
        Alert.alert(t("common.error"), t("capture.record.saveErrorBody"));
      } finally {
        setSaving(false);
      }
    },
    [navigation, pendingAsset, t, userId]
  );

  const recordVideo = useCallback(async () => {
    haptics.tap();
    if (!reduceMotion) {
      flashOpacity.value = withSequence(
        withTiming(0.75, { duration: 70 }),
        withTiming(0, { duration: 220 })
      );
    }
    const { status: camStatus } = await ImagePicker.requestCameraPermissionsAsync();
    if (camStatus !== "granted") {
      haptics.error();
      Alert.alert(
        t("capture.record.cameraPermissionTitle"),
        t("capture.record.cameraPermissionBody"),
        [{ text: t("common.ok") }]
      );
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ["videos"],
      videoMaxDuration: 120,
      allowsEditing: Platform.OS === "ios",
      quality: 1,
    });

    if (result.canceled || !result.assets?.length) return;

    const asset = result.assets[0];
    if (!asset?.uri) return;

    haptics.success();
    setPendingAsset(asset);
    setDefaultLabel(defaultClipLabel());
    setThumbUri(null);
    setThumbBusy(true);
    try {
      const durationSec = asset.duration ?? 2;
      const timeMs = Math.min(60_000, Math.max(250, Math.floor((durationSec / 2) * 1000)));
      const { uri } = await VideoThumbnails.getThumbnailAsync(asset.uri, {
        time: timeMs,
        quality: 0.85,
      });
      setThumbUri(uri);
    } catch {
      /* thumbnail optional */
    } finally {
      setThumbBusy(false);
    }
    setPrepareVisible(true);
  }, [flashOpacity, reduceMotion, t]);

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.topBar}>
        <Pressable
          style={styles.backBtn}
          onPress={() => {
            haptics.tap();
            navigation.goBack();
          }}
          accessibilityRole="button"
          accessibilityLabel={t("common.back")}
        >
          <Icon name="arrow-back" size={24} color={c.brand} />
        </Pressable>
        <Text style={styles.title}>{t("capture.record.title")}</Text>
        <View style={styles.topSpacer} />
      </View>

      <View style={styles.body}>
        <View style={styles.studioCard}>
          <View style={styles.iconCircle}>
            <Icon name="videocam" size={56} color="#fff" />
          </View>

          <Text style={styles.heading}>{t("capture.record.heading")}</Text>
          <Text style={styles.sub}>{t("capture.record.description")}</Text>

          <View style={styles.recordBtnWrap}>
            <Animated.View style={[styles.shutterOuter, shutterStyle]}>
              <Pressable
                style={styles.shutterBtn}
                disabled={saving}
                onPressIn={() => {
                  if (!reduceMotion) shutterScale.value = withSpring(0.94, { damping: 14, stiffness: 320 });
                }}
                onPressOut={() => {
                  if (!reduceMotion) shutterScale.value = withSpring(1, { damping: 12, stiffness: 260 });
                }}
                onPress={() => void recordVideo()}
                accessibilityRole="button"
                accessibilityLabel={t("capture.record.recordVideoA11y")}
              >
                <Icon name="videocam-outline" size={20} color={c.brandTextOn} />
                <Text style={styles.shutterLabel}>{t("capture.record.startRecording")}</Text>
              </Pressable>
              <Animated.View style={[styles.flashOverlay, flashStyle]} />
            </Animated.View>
          </View>
        </View>
      </View>

      <CaptureQuickLabelModal
        visible={labelModalVisible}
        defaultLabel={defaultLabel}
        busy={saving}
        onCancel={() => {
          if (saving) return;
          setLabelModalVisible(false);
          setPendingAsset(null);
          setThumbUri(null);
        }}
        onSave={(label) => void saveLabeledClip(label)}
      />

      <ClipUploadPrepareModal
        visible={prepareVisible && !!pendingAsset}
        video={pendingAsset}
        thumbUri={thumbUri}
        thumbBusy={thumbBusy}
        onClose={() => {
          setPrepareVisible(false);
          setPendingAsset(null);
          setThumbUri(null);
        }}
        onReplaceVideo={recordVideo}
        onThumbChange={setThumbUri}
        onConfirm={({ video }: PreparedClipUpload) => {
          setPendingAsset(video);
          setPrepareVisible(false);
          setLabelModalVisible(true);
          haptics.success();
        }}
      />
    </SafeAreaView>
  );
}
