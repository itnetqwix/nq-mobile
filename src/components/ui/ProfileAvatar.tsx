import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  pickProfileImageKey,
  resolveProfileImageFallback,
  resolveProfileImageUrl,
} from "../../lib/profileImage";
import { useThemeColors } from "../../theme";
import { ImageWithSkeleton } from "./ImageWithSkeleton";

type Props = {
  uri?: string;
  user?: Record<string, unknown> | null;
  name?: string;
  size?: number;
  onlineStatus?: "online" | "offline";
  /** Append to URL as ?t=<value> to bust the expo-image disk cache after an upload. */
  cacheBust?: string | number;
};

/**
 * Circular profile photo with S3/CDN resolution, host fallback, and initials.
 */
export function ProfileAvatar({
  uri,
  user,
  name,
  size = 48,
  onlineStatus,
  cacheBust,
}: Props) {
  const c = useThemeColors();
  const storageKey = useMemo(
    () => uri ?? pickProfileImageKey(user) ?? null,
    [uri, user]
  );
  const primaryUrl = useMemo(() => {
    const base = resolveProfileImageUrl(storageKey ?? undefined);
    if (!base || !cacheBust) return base;
    return `${base}${base.includes("?") ? "&" : "?"}t=${cacheBust}`;
  }, [storageKey, cacheBust]);
  const fallbackUrl = useMemo(
    () => resolveProfileImageFallback(storageKey ?? undefined),
    [storageKey]
  );

  const [activeUrl, setActiveUrl] = useState(primaryUrl);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setActiveUrl(primaryUrl);
    setFailed(false);
  }, [primaryUrl]);

  const handleError = () => {
    if (fallbackUrl && activeUrl !== fallbackUrl) {
      setActiveUrl(fallbackUrl);
      return;
    }
    setFailed(true);
  };

  const ringWidth = onlineStatus === "online" ? 3 : 2;
  const avatarSize = onlineStatus ? size - ringWidth * 2 : size;

  const inner =
    !activeUrl || failed ? (
      <View
        style={{
          width: avatarSize,
          height: avatarSize,
          borderRadius: avatarSize / 2,
          backgroundColor: c.brandNavy,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text style={{ fontSize: avatarSize * 0.38, color: c.brandTextOn, fontWeight: "700" }}>
          {(name ?? "?")[0]?.toUpperCase()}
        </Text>
      </View>
    ) : (
      <ImageWithSkeleton
        uri={activeUrl}
        width={avatarSize}
        height={avatarSize}
        borderRadius={avatarSize / 2}
        resizeMode="cover"
        cachePolicy="disk"
        onLoadError={handleError}
        accessibilityLabel={name ? `Photo of ${name}` : "Profile photo"}
      />
    );

  if (!onlineStatus) return inner;

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: ringWidth,
        borderColor: onlineStatus === "online" ? c.success : c.danger,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: c.surface,
      }}
    >
      {inner}
    </View>
  );
}
