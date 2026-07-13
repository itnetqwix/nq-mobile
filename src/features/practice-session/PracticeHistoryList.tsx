/**
 * Past practice sessions — date, clips, frames, open PDF. Practice-scoped only.
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Image,
  Linking,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";
import {
  deletePracticeHistoryRecord,
  listPracticeHistory,
  type PracticeHistoryRecord,
} from "./practiceHistoryStorage";

type Props = {
  userId: string | null | undefined;
  refreshKey?: number;
};

function formatWhen(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function PracticeHistoryList({ userId, refreshKey = 0 }: Props) {
  const c = useThemeColors();
  const styles = useStyles();
  const [rows, setRows] = useState<PracticeHistoryRecord[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setRows(await listPracticeHistory(userId));
  }, [userId]);

  useEffect(() => {
    void reload();
  }, [reload, refreshKey]);

  const openPdf = async (row: PracticeHistoryRecord) => {
    if (!row.pdfUri) {
      Alert.alert("No PDF", "This practice run has no saved PDF plan.");
      return;
    }
    try {
      await Share.share({ url: row.pdfUri, message: row.planTitle });
    } catch {
      try {
        await Linking.openURL(row.pdfUri);
      } catch {
        Alert.alert("Could not open PDF");
      }
    }
  };

  const remove = (row: PracticeHistoryRecord) => {
    Alert.alert("Delete practice run?", row.planTitle, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          void deletePracticeHistoryRecord(userId, row.id).then(reload);
        },
      },
    ]);
  };

  if (rows.length === 0) {
    return (
      <View style={[styles.wrap, { backgroundColor: c.surfaceElevated, borderColor: c.border }]}>
        <Text style={[styles.heading, { color: c.text }]}>Past practice</Text>
        <Text style={[styles.empty, { color: c.textMuted }]}>
          Finished practice plans appear here with the timer, clips you loaded, frame notes, and the
          PDF you created — separate from Game Plans.
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.wrap, { backgroundColor: c.surfaceElevated, borderColor: c.border }]}>
      <Text style={[styles.heading, { color: c.text }]}>Past practice</Text>
      {rows.map((row) => {
        const clipLabel =
          row.clips.length > 0
            ? row.clips.map((x) => x.title).join(" · ")
            : "No clips selected";
        const open = expandedId === row.id;
        return (
          <View key={row.id} style={[styles.card, { borderColor: c.border }]}>
            <Pressable
              onPress={() => setExpandedId(open ? null : row.id)}
              accessibilityRole="button"
            >
              <Text style={[styles.title, { color: c.text }]}>{row.planTitle}</Text>
              <Text style={[styles.meta, { color: c.textMuted }]}>
                {formatWhen(row.createdAt)} · {row.durationMin} min · {row.shots.length} frame
                {row.shots.length === 1 ? "" : "s"}
              </Text>
              <Text style={[styles.meta, { color: c.textMuted }]} numberOfLines={2}>
                Clips: {clipLabel}
              </Text>
              {row.planNotes ? (
                <Text style={[styles.notes, { color: c.textMuted }]} numberOfLines={open ? 8 : 2}>
                  {row.planNotes}
                </Text>
              ) : null}
            </Pressable>

            {open ? (
              <View style={styles.frames}>
                {row.shots.map((shot, i) => (
                  <View key={`${row.id}_${i}`} style={styles.frameRow}>
                    <Image source={{ uri: shot.uri }} style={styles.thumb} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.frameTitle, { color: c.text }]} numberOfLines={1}>
                        {shot.title.trim() || `Frame ${i + 1}`}
                      </Text>
                      {shot.description.trim() ? (
                        <Text style={[styles.meta, { color: c.textMuted }]} numberOfLines={3}>
                          {shot.description}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                ))}
              </View>
            ) : null}

            <View style={styles.actions}>
              <Pressable
                onPress={() => void openPdf(row)}
                style={[styles.btn, { backgroundColor: c.brandNavy }]}
                accessibilityRole="button"
              >
                <Ionicons name="document-text-outline" size={16} color={c.brandTextOn} />
                <Text style={[styles.btnText, { color: c.brandTextOn }]}>
                  {row.pdfUri ? "PDF plan" : "No PDF"}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setExpandedId(open ? null : row.id)}
                style={[styles.btnGhost, { borderColor: c.border }]}
                accessibilityRole="button"
              >
                <Text style={{ color: c.textMuted, fontWeight: "700" }}>
                  {open ? "Hide frames" : "Frames"}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => remove(row)}
                style={[styles.btnGhost, { borderColor: c.border }]}
                accessibilityRole="button"
              >
                <Text style={{ color: c.textMuted, fontWeight: "700" }}>Delete</Text>
              </Pressable>
            </View>
          </View>
        );
      })}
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
      empty: { ...typography.bodyMd, lineHeight: 22 },
      card: {
        borderTopWidth: StyleSheet.hairlineWidth,
        paddingTop: space.md,
        gap: 6,
      },
      title: { ...typography.bodyMd, fontWeight: "800" },
      meta: { ...typography.bodySm, lineHeight: 18 },
      notes: { ...typography.bodySm, lineHeight: 18, marginTop: 2 },
      frames: { gap: 10, marginTop: 8 },
      frameRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
      thumb: {
        width: 56,
        height: 56,
        borderRadius: radii.sm,
        backgroundColor: "#ddd",
      },
      frameTitle: { ...typography.bodySm, fontWeight: "700" },
      actions: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 8 },
      btn: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: radii.md,
      },
      btnText: { fontWeight: "800", fontSize: 13 },
      btnGhost: {
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: radii.md,
        borderWidth: 1,
        justifyContent: "center",
      },
    })
  );
}
