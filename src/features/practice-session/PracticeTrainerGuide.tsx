/**
 * Scrollable pre-session guide: what each Live Lesson trainer control does.
 */

import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";

type GuideItem = {
  id: string;
  title: string;
  body: string;
  ion?: keyof typeof Ionicons.glyphMap;
  mci?: React.ComponentProps<typeof MaterialCommunityIcons>["name"];
};

const GUIDE: GuideItem[] = [
  {
    id: "timer",
    title: "Timer",
    body: "Pick 15 or 30 minutes before you start. Pause or resume just like a live lesson timer.",
    ion: "time-outline",
  },
  {
    id: "video",
    title: "Live video",
    body: "Your camera fills the stage so you can rehearse annotation and screenshots before a real lesson.",
    ion: "videocam-outline",
  },
  {
    id: "clips",
    title: "Videos",
    body: "Open your locker and load up to two videos. Each video has its own play/pause timeline. Expand a video from its timeline control.",
    mci: "play-box-multiple-outline",
  },
  {
    id: "zoom",
    title: "No pinch-zoom in practice",
    body: "Pinch zoom and pan are live-lesson only (synced with your Enthusiast). In practice, videos stay framed — use the bottom-bar lock for synced scrub.",
    ion: "search-outline",
  },
  {
    id: "lock",
    title: "Lock videos",
    body: "With two videos loaded, tap the lock icon on the bottom bar so they scrub and play together — same as a live lesson.",
    ion: "lock-closed-outline",
  },
  {
    id: "annotate",
    title: "Annotate",
    body: "Open drawing tools and draw directly on the video or live feed you touch — no need to select a video first.",
    mci: "gesture",
  },
  {
    id: "camera-strip",
    title: "Camera strip",
    body: "While reviewing videos, your live camera stays as a PIP. Toggle it from the bottom bar.",
    ion: "videocam-outline",
  },
  {
    id: "screenshot",
    title: "Screenshot & practice PDF",
    body: "Capture the stage, then create a practice PDF plan (title + notes). Saved plans appear under Past practice on this screen — not in the Game Plans tab.",
    ion: "camera-outline",
  },
  {
    id: "end",
    title: "End session",
    body: "The red hang-up button ends practice — same exit control as leaving a live lesson.",
    mci: "phone-hangup",
  },
];

export function PracticeTrainerGuide() {
  const c = useThemeColors();
  const styles = useStyles();

  return (
    <View style={[styles.wrap, { backgroundColor: c.surfaceElevated, borderColor: c.border }]}>
      <Text style={[styles.heading, { color: c.text }]}>Live lesson controls</Text>
      <Text style={[styles.intro, { color: c.textMuted }]}>
        This practice room mirrors a live lesson for trainers — except pinch zoom, which only
        works in a real call with an Enthusiast. Use the controls below the same way you would on a live
        lesson.
      </Text>
      {GUIDE.map((item) => (
        <View key={item.id} style={styles.row}>
          <View style={[styles.iconBox, { backgroundColor: c.surfaceMuted }]}>
            {item.mci ? (
              <MaterialCommunityIcons name={item.mci} size={18} color={c.brandNavy} />
            ) : (
              <Ionicons name={item.ion!} size={18} color={c.brandNavy} />
            )}
          </View>
          <View style={styles.copy}>
            <Text style={[styles.title, { color: c.text }]}>{item.title}</Text>
            <Text style={[styles.body, { color: c.textMuted }]}>{item.body}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function useStyles() {
  return useThemedStyles(() =>
    StyleSheet.create({
      wrap: {
        marginTop: space.lg,
        borderRadius: radii.lg,
        borderWidth: 1,
        padding: space.md,
        gap: space.md,
        width: "100%",
      },
      heading: { ...typography.titleSm, fontWeight: "800" },
      intro: { ...typography.bodyMd, lineHeight: 22 },
      row: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
      iconBox: {
        width: 36,
        height: 36,
        borderRadius: 10,
        alignItems: "center",
        justifyContent: "center",
      },
      copy: { flex: 1, gap: 2 },
      title: { fontSize: 14, fontWeight: "700" },
      body: { ...typography.bodySm, lineHeight: 20 },
    })
  );
}
