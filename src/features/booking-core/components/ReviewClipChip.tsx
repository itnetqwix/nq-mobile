import { space } from "../../../theme";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { ClipThumbnailImage } from "../../../components/ui";
import { radii, typography, useThemedStyles } from "../../../theme";
import type { ClipRow } from "../../instant-lesson/instantLessonClipsApi";

const THUMB = 60;

/** Web `ReviewClipChip` parity: 60px thumbnail + truncated label on booking review steps. */
export function ReviewClipChip({ clip }: { clip: ClipRow }) {
  const styles = useStyles();
  const label = clip.title || clip.name || "Clip";
  return (
    <View style={styles.chip} accessible accessibilityLabel={label}>
      <View style={styles.thumb}>
        <ClipThumbnailImage
          clip={clip}
          width={THUMB}
          height={THUMB}
          borderRadius={radii.sm}
          resizeMode="cover"
        />
      </View>
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** Row of attached clips; `null` when nothing is selected. */
export function AttachedClipsRow({ clips }: { clips: ClipRow[] }) {
  const styles = useStyles();
  if (clips.length === 0) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.heading}>ATTACHED CLIPS</Text>
      <View style={styles.row}>
        {clips.map((clip) => (
          <ReviewClipChip key={String(clip._id)} clip={clip} />
        ))}
      </View>
    </View>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      chip: { width: THUMB + 8, alignItems: "center", gap: space.xs },
      thumb: {
        width: THUMB,
        height: THUMB,
        borderRadius: radii.sm,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: c.surfaceMuted,
        overflow: "hidden",
      },
      label: { ...typography.micro, color: c.textMuted, maxWidth: THUMB + 8 },
      section: {
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: c.border,
        paddingTop: space.smd,
        marginTop: space.xs,
        gap: space.sm,
      },
      heading: { ...typography.micro, letterSpacing: 0.8, color: c.textMuted },
      row: { flexDirection: "row", flexWrap: "wrap", gap: space.smd },
    })
  );
}
