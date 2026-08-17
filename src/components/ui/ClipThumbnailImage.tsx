import React, { useEffect, useMemo, useState } from "react";
import { brandImages } from "../../constants/images";
import {
  getClipThumbnailUrl,
  getClipThumbnailUrlFallback,
} from "../../lib/clipMediaUrl";
import { ImageWithSkeleton, type ImageWithSkeletonProps } from "./ImageWithSkeleton";

export type ClipThumbnailImageProps = Omit<ImageWithSkeletonProps, "uri" | "source" | "onLoadError"> & {
  clip: unknown;
};

/**
 * Locker / clip list thumbnail with S3-primary URL, CDN fallback, then branded default.
 */
export function ClipThumbnailImage({
  clip,
  width,
  height,
  borderRadius = 0,
  accessibilityLabel,
  ...rest
}: ClipThumbnailImageProps) {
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
    return (
      <ImageWithSkeleton
        source={brandImages.defaultVideoThumb}
        width={width}
        height={height}
        borderRadius={borderRadius}
        accessibilityLabel={accessibilityLabel}
        {...rest}
      />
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
