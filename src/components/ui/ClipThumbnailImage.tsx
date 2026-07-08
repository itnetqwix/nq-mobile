import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  getClipThumbnailUrl,
  getClipThumbnailUrlFallback,
} from "../../lib/clipMediaUrl";
import { useThemeColors } from "../../theme";
import { ImageWithSkeleton, type ImageWithSkeletonProps } from "./ImageWithSkeleton";

export type ClipThumbnailImageProps = Omit<ImageWithSkeletonProps, "uri" | "onLoadError"> & {
  clip: unknown;
  /** Shown when no thumbnail key exists or both hosts fail. */
  placeholderIcon?: keyof typeof Ionicons.glyphMap;
};

/**
 * Locker / clip list thumbnail with S3-primary URL and CDN fallback on load error.
 */
export function ClipThumbnailImage({
  clip,
  width,
  height,
  borderRadius = 0,
  placeholderIcon = "film-outline",
  accessibilityLabel,
  ...rest
}: ClipThumbnailImageProps) {
  const c = useThemeColors();
  const primaryUrl = useMemo(() => getClipThumbnailUrl(clip), [clip]);
  const fallbackUrl = useMemo(() => getClipThumbnailUrlFallback(clip), [clip]);

  const [activeUrl, setActiveUrl] = useState(primaryUrl);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setActiveUrl(primaryUrl);
    setImageFailed(false);
  }, [primaryUrl]);

  const handleError = () => {
    if (fallbackUrl && activeUrl !== fallbackUrl) {
      setActiveUrl(fallbackUrl);
      return;
    }
    setImageFailed(true);
  };

  if (!activeUrl || imageFailed) {
    const iconSize = Math.round(Math.min(width, height) * 0.38);
    return (
      <View
        style={[
          styles.placeholder,
          { width, height, borderRadius, backgroundColor: c.surfaceMuted },
          rest.style,
        ]}
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="image"
      >
        <Ionicons
          name={placeholderIcon}
          size={Math.max(14, iconSize)}
          color={c.textMuted}
        />
      </View>
    );
  }

  return (
    <ImageWithSkeleton
      uri={activeUrl}
      width={width}
      height={height}
      borderRadius={borderRadius}
      accessibilityLabel={accessibilityLabel}
      onLoadError={handleError}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  placeholder: {
    alignItems: "center",
    justifyContent: "center",
  },
});
