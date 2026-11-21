import React, { useState } from "react";
import { ClipThumbnailImage } from "../../../components/ui";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, typography, useThemeColors, useThemedStyles } from "../../../theme";
import type { ClipRow } from "../instantLessonClipsApi";
import { formatClipCreatedAt } from "../../clips/sortClipsByCreatedAt";
import { Icon } from "@/components/ui";

type Props = {
  clip: ClipRow & {
    file_name?: string;
    thumbnail?: string;
    category?: string;
  };
  selected: boolean;
  disabled?: boolean;
  onToggle: (id: string) => void;
};

/**
 * Web InstantClipsStep / LockerClipTile parity: thumbnail grid card with
 * navy check badge only when selected (no default X/square).
 */
export function LockerClipTile({ clip, selected, disabled, onToggle }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const label = clip.title || clip.name || t("instantLesson.untitledClip");
  const createdLabel = formatClipCreatedAt(clip);
  const [thumbW, setThumbW] = useState(0);

  return (
    <Pressable
      style={[styles.tile, selected && styles.tileOn, disabled && styles.tileDisabled]}
      onPress={() => onToggle(clip._id)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled: !!disabled }}
      accessibilityLabel={createdLabel ? `${label}, ${createdLabel}` : label}
    >
      <View
        style={styles.thumbBox}
        onLayout={(e) => {
          const w = Math.round(e.nativeEvent.layout.width);
          if (w > 0 && w !== thumbW) setThumbW(w);
        }}
      >
        {thumbW > 0 ? (
          <ClipThumbnailImage
            clip={clip}
            width={thumbW}
            height={Math.round((thumbW * 3) / 4)}
            borderRadius={0}
            resizeMode="cover"
            accessibilityLabel={label}
          />
        ) : null}
        {selected ? (
          <View style={styles.checkBadge}>
            <Icon name="checkmark" size={12} color={c.brandTextOn} />
          </View>
        ) : null}
      </View>
      <View style={styles.meta}>
        <Text style={styles.title} numberOfLines={1}>
          {label}
        </Text>
        {createdLabel ? (
          <Text style={styles.createdAt} numberOfLines={2}>
            {createdLabel}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      tile: {
        width: "31%",
        overflow: "hidden",
        borderRadius: radii.md,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: c.surfaceElevated,
      },
      tileOn: {
        borderColor: c.brandNavy,
        borderWidth: 2,
      },
      tileDisabled: { opacity: 0.5 },
      thumbBox: {
        width: "100%",
        aspectRatio: 4 / 3,
        backgroundColor: c.border,
        overflow: "hidden",
        position: "relative",
      },
      checkBadge: {
        position: "absolute",
        top: 6,
        right: 6,
        width: 20,
        height: 20,
        borderRadius: 10,
        backgroundColor: c.brandNavy,
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1,
      },
      meta: {
        paddingHorizontal: 6,
        paddingVertical: 6,
        gap: 2,
      },
      title: {
        ...typography.captionStrong,
        color: c.text,
      },
      createdAt: {
        ...typography.caption,
        color: c.textMuted,
      },
    })
  );
}
