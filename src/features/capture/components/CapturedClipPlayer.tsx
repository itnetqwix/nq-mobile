import { useEventListener } from "expo";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Button } from "../../../components/ui";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { NetQwixVideoControls } from "../../../components/media/NetQwixVideoControls";
import { CaptureBlackoutOverlay } from "./CaptureBlackoutOverlay";
import { useScreenCaptureSecure } from "../hooks/useScreenCaptureSecure";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import {
  createScrubThumbnailPump,
  createUriScrubThumbFallback,
  scrubThumbImageSource,
  type ScrubThumb,
  type ScrubThumbnailPump,
} from "../../calling/clipScrubThumbnailPump";
import type { CapturedClip } from "../screens/CaptureScreen";
import { Icon } from "@/components/ui";

type Props = {
  clip: CapturedClip | null;
  onDelete: () => void;
  onShare: () => void;
};

export function CapturedClipPlayer({ clip, onDelete, onShare }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      shell: {
        backgroundColor: palette.neutral900,
        borderRadius: radii.lg,
        overflow: "hidden",
        marginHorizontal: space.md,
        marginBottom: space.sm,
        borderWidth: 1,
        borderColor: palette.neutral700,
      },
      emptyPlayer: {
        aspectRatio: 16 / 9,
        marginHorizontal: space.md,
        marginBottom: space.md,
        borderRadius: radii.lg,
        backgroundColor: palette.surface,
        alignItems: "center",
        justifyContent: "center",
        gap: space.sm,
        borderWidth: 1,
        borderColor: palette.border,
        paddingHorizontal: space.lg,
      },
      emptyIconWrap: {
        width: 64,
        height: 64,
        borderRadius: 32,
        backgroundColor: palette.brandSubtle,
        alignItems: "center",
        justifyContent: "center",
      },
      emptyTitle: { ...typography.bodyMd, fontWeight: "700", color: palette.text },
      emptyText: { ...typography.bodySm, color: palette.textMuted, textAlign: "center" },
      videoWrap: {
        aspectRatio: 16 / 9,
        backgroundColor: palette.overlayVideo,
        position: "relative",
      },
      video: { width: "100%", height: "100%" },
      scrubPreview: {
        ...StyleSheet.absoluteFillObject,
        zIndex: 3,
        backgroundColor: palette.overlayVideo,
      },
      centerTap: {
        ...StyleSheet.absoluteFillObject,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.mediaScrimLight,
        zIndex: 4,
      },
      centerPlay: {
        width: 72,
        height: 72,
        borderRadius: 36,
        backgroundColor: palette.brand,
        opacity: 0.85,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 2,
        borderColor: palette.brandTextOn,
      },
      centerPlayIcon: { marginLeft: 4 },
      metaRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingHorizontal: space.md,
        paddingVertical: space.md,
        gap: space.sm,
        backgroundColor: palette.neutral800,
      },
      meta: { flex: 1 },
      metaLabel: {
        fontSize: 11,
        fontWeight: "600",
        color: palette.textMuted,
        textTransform: "uppercase",
        letterSpacing: 0.6,
        marginBottom: 2,
      },
      metaDate: { fontSize: 14, fontWeight: "600", color: palette.textInverse },
      toolbar: { flexDirection: "row", alignItems: "center", gap: 8 },
    })
  );

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [positionSec, setPositionSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [scrubbing, setScrubbing] = useState(false);
  const [scrubThumb, setScrubThumb] = useState<ScrubThumb | null>(null);
  const [screenCaptured, setScreenCaptured] = useState(false);
  const scrubbingRef = useRef(false);
  const scrubThumbPumpRef = useRef<ScrubThumbnailPump | null>(null);
  const uri = clip?.uri ?? "";

  useScreenCaptureSecure(!!clip, setScreenCaptured);

  const player = useVideoPlayer(uri ? { uri } : null, (p) => {
    p.loop = false;
    p.timeUpdateEventInterval = 0.25;
  });

  useEffect(() => {
    scrubbingRef.current = scrubbing;
  }, [scrubbing]);

  useEffect(() => {
    setIsPlaying(false);
    setPositionSec(0);
    setDurationSec(0);
    setScrubbing(false);
    setScrubThumb(null);
    setScreenCaptured(false);
    try {
      player.pause();
      player.currentTime = 0;
    } catch {
      /* ignore */
    }
  }, [clip?.id, player]);

  useEffect(() => {
    const pump = createScrubThumbnailPump({
      player,
      fallbackFetch: createUriScrubThumbFallback(uri || null),
      mediaUri: uri || null,
      isActive: () => scrubbingRef.current,
      onThumb: (thumb) => {
        if (!scrubbingRef.current) {
          setScrubThumb(null);
          return;
        }
        setScrubThumb(thumb);
      },
    });
    scrubThumbPumpRef.current = pump;
    try {
      const d = Number(player.duration);
      if (Number.isFinite(d) && d > 0) pump.prewarm(d);
    } catch {
      /* ignore */
    }
    return () => {
      pump.dispose();
      scrubThumbPumpRef.current = null;
      setScrubThumb(null);
    };
  }, [player, uri]);

  const enableScrubMode = useCallback(
    (enabled: boolean) => {
      try {
        player.scrubbingModeOptions = {
          scrubbingModeEnabled: enabled,
          increaseCodecOperatingRate: true,
          enableDynamicScheduling: true,
          useDecodeOnlyFlag: true,
          allowSkippingMediaCodecFlush: true,
        };
      } catch {
        /* older native builds */
      }
    },
    [player]
  );

  useEventListener(player, "statusChange", ({ status }) => {
    setIsLoading(status === "loading");
    if (status === "readyToPlay" && player.duration > 0) {
      setDurationSec(player.duration);
      scrubThumbPumpRef.current?.prewarm(player.duration);
    }
  });

  useEventListener(player, "playingChange", ({ isPlaying: playing }) => {
    setIsPlaying(playing);
  });

  useEventListener(player, "timeUpdate", ({ currentTime }) => {
    if (scrubbingRef.current) return;
    setPositionSec(currentTime || 0);
    if (player.duration > 0) setDurationSec(player.duration);
  });

  useEventListener(player, "playToEnd", () => {
    try {
      player.currentTime = 0;
      player.pause();
    } catch {
      /* ignore */
    }
    setIsPlaying(false);
    setPositionSec(0);
  });

  const togglePlay = useCallback(() => {
    if (!clip) return;
    try {
      if (player.playing) player.pause();
      else player.play();
    } catch {
      /* ignore */
    }
  }, [clip, player]);

  const seekTo = useCallback(
    (seconds: number, commit = true) => {
      const next = Math.max(0, seconds);
      setPositionSec(next);
      if (!commit) {
        if (!scrubbingRef.current) {
          scrubbingRef.current = true;
          setScrubbing(true);
          enableScrubMode(true);
          try {
            player.pause();
          } catch {
            /* ignore */
          }
        }
        scrubThumbPumpRef.current?.request(next);
        try {
          player.currentTime = next;
        } catch {
          /* ignore */
        }
        return;
      }
      scrubbingRef.current = false;
      setScrubbing(false);
      enableScrubMode(false);
      scrubThumbPumpRef.current?.clear();
      try {
        player.currentTime = next;
      } catch {
        /* ignore */
      }
    },
    [enableScrubMode, player]
  );

  if (!clip) {
    return (
      <View style={styles.emptyPlayer}>
        <View style={styles.emptyIconWrap}>
          <Icon name="film-outline" size={36} color={c.brandNavy} />
        </View>
        <Text style={styles.emptyTitle}>{t("capture.player.emptyTitle")}</Text>
        <Text style={styles.emptyText}>{t("capture.player.emptyText")}</Text>
      </View>
    );
  }

  const displayDuration =
    durationSec > 0 ? durationSec : clip.durationSecs ?? 0;
  const scrubSrc = scrubThumbImageSource(scrubThumb);

  return (
    <FadeInView key={clip.id} direction="scale" style={styles.shell}>
      <View style={styles.videoWrap}>
        {screenCaptured ? (
          <CaptureBlackoutOverlay />
        ) : (
          <VideoView
            player={player}
            style={styles.video}
            contentFit="contain"
            nativeControls={false}
            surfaceType={Platform.OS === "android" ? "textureView" : undefined}
          />
        )}
        {!screenCaptured && scrubSrc ? (
          <Image
            source={scrubSrc as never}
            style={styles.scrubPreview}
            contentFit="contain"
            recyclingKey={`capture-scrub-${scrubThumb?.atSec ?? 0}`}
            pointerEvents="none"
          />
        ) : null}

        {isLoading && clip.thumbUri ? (
          <Image
            source={{ uri: clip.thumbUri }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            blurRadius={16}
            transition={120}
            pointerEvents="none"
          />
        ) : null}
        {(isLoading || (!isPlaying && !scrubbing)) && (
          <Pressable style={styles.centerTap} onPress={togglePlay}>
            {isLoading ? (
              <ActivityIndicator size={clip.thumbUri ? "small" : "large"} color={c.brandTextOn} />
            ) : (
              <View style={styles.centerPlay}>
                <Icon
                  name="play"
                  size={34}
                  color={c.brandTextOn}
                  style={styles.centerPlayIcon}
                />
              </View>
            )}
          </Pressable>
        )}
      </View>

      <NetQwixVideoControls
        variant="dock"
        size="large"
        isPlaying={isPlaying}
        progressSeconds={positionSec}
        durationSeconds={displayDuration}
        isBuffering={isLoading}
        onTogglePlay={() => void togglePlay()}
        onSeek={seekTo}
      />

      <View style={styles.metaRow}>
        <View style={styles.meta}>
          <Text style={styles.metaLabel}>{t("capture.player.capturedLabel")}</Text>
          <Text style={styles.metaDate}>
            {new Date(clip.createdAt).toLocaleDateString(undefined, {
              weekday: "short",
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </Text>
        </View>
        <View style={styles.toolbar}>
          <Button
            label={t("capture.player.share")}
            variant="secondary"
            size="sm"
            fullWidth={false}
            leftIcon="share-social-outline"
            onPress={onShare}
            accessibilityLabel={t("capture.player.shareA11y")}
          />
          <Button
            label={t("capture.player.delete")}
            variant="danger"
            size="sm"
            fullWidth={false}
            leftIcon="trash-outline"
            onPress={onDelete}
            accessibilityLabel={t("capture.player.deleteA11y")}
          />
        </View>
      </View>
    </FadeInView>
  );
}
