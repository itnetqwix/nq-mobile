import { Ionicons } from "@expo/vector-icons";
import React, { useEffect } from "react";
import { ClipThumbnailImage } from "../../../components/ui";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import { radii, typography, useThemeColors, useThemedStyles } from "../../../theme";
import type { ClipRow } from "../instantLessonClipsApi";

type Props = {
  clip: ClipRow & {
    file_name?: string;
    thumbnail?: string;
    category?: string;
  };
  selected: boolean;
  onToggle: (id: string) => void;
};

const THUMB = 56;

/**
 * Booking-wizard / waiting-modal clip row that mirrors the web bookings clip tile:
 * shows the locker thumbnail + title + category, with a checkbox indicator.
 */
export function ClipPickerRow({ clip, selected, onToggle }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const reduceMotion = useReduceMotion();
  const bounce = useSharedValue(1);
  const label = clip.title || clip.name || t("instantLesson.untitledClip");

  useEffect(() => {
    if (reduceMotion) {
      bounce.value = selected ? 1.04 : 1;
      return;
    }
    bounce.value = withSpring(selected ? 1.04 : 1, { damping: 12, stiffness: 260 });
  }, [bounce, reduceMotion, selected]);

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ scale: bounce.value }],
  }));

  return (
    <Animated.View style={rowStyle}>
      <Pressable
        style={[styles.row, selected && styles.rowOn]}
        onPress={() => onToggle(clip._id)}
      >
        <View style={styles.thumbBox}>
          <ClipThumbnailImage
            clip={clip}
            width={THUMB}
            height={THUMB}
            borderRadius={radii.sm}
            resizeMode="cover"
            accessibilityLabel={label}
          />
          <View style={styles.playBadge}>
            <Ionicons name="play" size={11} color={c.brandTextOn} />
          </View>
        </View>

        <View style={styles.meta}>
          <Text style={styles.title} numberOfLines={2}>
            {label}
          </Text>
          {!!clip.category && (
            <Text style={styles.category} numberOfLines={1}>
              {clip.category}
            </Text>
          )}
        </View>

        <Ionicons
          name={selected ? "checkbox" : "square-outline"}
          size={22}
          color={selected ? c.brandNavy : c.textMuted}
        />
      </Pressable>
    </Animated.View>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      row: {
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingVertical: 10,
        paddingHorizontal: 10,
        borderRadius: radii.sm,
        borderWidth: 1,
        borderColor: c.border,
        marginBottom: 8,
        backgroundColor: c.surfaceElevated,
      },
      rowOn: { borderColor: c.brandNavy, backgroundColor: c.brandSubtle },
      thumbBox: {
        width: THUMB,
        height: THUMB,
        borderRadius: radii.sm,
        overflow: "hidden",
        position: "relative",
        backgroundColor: c.border,
      },
      playBadge: {
        position: "absolute",
        right: 4,
        bottom: 4,
        width: 18,
        height: 18,
        borderRadius: 9,
        backgroundColor: c.scrim,
        alignItems: "center",
        justifyContent: "center",
      },
      meta: { flex: 1, gap: 2 },
      title: { ...typography.bodyMd, fontWeight: "600", color: c.text },
      category: { ...typography.caption, color: c.textMuted },
    })
  );
}
