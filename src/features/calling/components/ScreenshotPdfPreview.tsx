import { Image } from "expo-image";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Icon } from "@/components/ui";
import { space, typography, useThemeColors } from "../../../theme";
import { PREVIEW_RETRY_DELAYS_MS, buildPreviewSources } from "../screenshotPreviewSources";

type Props = {
  uri: string;
  /** Second URL (e.g. direct S3) when CDN GET fails. */
  fallbackUri?: string;
  /** The photo as captured on this device — tried first, so the tile is never blank. */
  localUri?: string | null;
  style?: StyleProp<ViewStyle>;
  resizeMode?: "contain" | "cover";
  /** Natural size once decoded, so callers can give the tile its real aspect ratio. */
  onSize?: (width: number, height: number) => void;
  /** Small tiles: hide the retry copy and show just the icon. */
  compact?: boolean;
};

type Status = "loading" | "loaded" | "failed";

/**
 * Screenshot tile that matches the PDF layout. New dual captures are already side-by-side;
 * never invent a split from aspect alone (that sliced single 3:4 clips).
 *
 * Never leaves a bare black box: it shows a spinner while loading, walks local → CDN → bucket,
 * retries the remote copy a few times (the CDN can lag just after upload), and finally shows a
 * tap-to-retry placeholder.
 */
export function ScreenshotPdfPreview({
  uri,
  fallbackUri,
  localUri,
  style,
  resizeMode = "contain",
  onSize,
  compact = false,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const [attempt, setAttempt] = useState(0);
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState<Status>("loading");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const sources = useMemo(
    () => buildPreviewSources({ localUri, uri, fallbackUri, attempt }),
    [localUri, uri, fallbackUri, attempt]
  );

  const clearTimer = () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };

  useEffect(() => {
    clearTimer();
    setAttempt(0);
    setIndex(0);
    setStatus("loading");
    return clearTimer;
  }, [uri, fallbackUri, localUri]);

  const onError = useCallback(() => {
    if (index < sources.length - 1) {
      setIndex(index + 1);
      return;
    }
    const delay = PREVIEW_RETRY_DELAYS_MS[attempt];
    if (delay == null) {
      setStatus("failed");
      return;
    }
    clearTimer();
    timer.current = setTimeout(() => {
      setAttempt((n) => n + 1);
      setIndex(0);
      setStatus("loading");
    }, delay);
  }, [attempt, index, sources.length]);

  const retryNow = () => {
    clearTimer();
    setAttempt(0);
    setIndex(0);
    setStatus("loading");
  };

  const active = sources[index] ?? "";

  return (
    <View
      style={[
        styles.wrap,
        { backgroundColor: c.surfaceMuted, borderColor: c.border },
        style,
      ]}
    >
      {active && status !== "failed" ? (
        <Image
          key={`${attempt}-${index}`}
          source={{ uri: active }}
          style={StyleSheet.absoluteFillObject}
          contentFit={resizeMode}
          cachePolicy={attempt > 0 ? "none" : "disk"}
          transition={140}
          onLoad={(e) => {
            setStatus("loaded");
            const { width, height } = e?.source ?? ({} as { width?: number; height?: number });
            if (width && height) onSize?.(width, height);
          }}
          onError={onError}
        />
      ) : null}

      {status === "loading" ? (
        <View style={styles.center} pointerEvents="none">
          <ActivityIndicator color={c.textMuted} />
        </View>
      ) : null}

      {status === "failed" || !active ? (
        <Pressable
          style={styles.center}
          onPress={retryNow}
          disabled={!active && status !== "failed"}
          accessibilityRole="button"
          accessibilityLabel={t("calling.gamePlan.imageRetry", {
            defaultValue: "Screenshot didn't load. Tap to retry.",
          })}
        >
          <Icon name={active ? "refresh" : "image-outline"} size={compact ? 20 : 26} color={c.textMuted} />
          {compact ? null : (
            <>
              <Text style={[styles.title, { color: c.text }]}>
                {t("calling.gamePlan.imageFailedTitle", { defaultValue: "Couldn't load screenshot" })}
              </Text>
              <Text style={[styles.hint, { color: c.textMuted }]}>
                {t("calling.gamePlan.imageFailedHint", { defaultValue: "Tap to try again" })}
              </Text>
            </>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
  },
  center: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    gap: space.xs,
    padding: space.sm,
  },
  title: { ...typography.label, textAlign: "center" },
  hint: { ...typography.caption, textAlign: "center" },
});
