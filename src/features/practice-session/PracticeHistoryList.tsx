/**
 * Past practice sessions — open full PDF plan in-app (LockerViewer), not just frames.
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system/legacy";

import { LockerViewerModal } from "../dashboard/components/locker/LockerViewerModal";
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
  const [pdfViewer, setPdfViewer] = useState<{ uri: string; title: string } | null>(null);

  const reload = useCallback(async () => {
    setRows(await listPracticeHistory(userId));
  }, [userId]);

  useEffect(() => {
    void reload();
  }, [reload, refreshKey]);

  const openPdf = useCallback((row: PracticeHistoryRecord) => {
    if (!row.pdfUri) {
      Alert.alert("No PDF", "This practice run has no saved PDF plan yet.");
      return;
    }
    void (async () => {
      try {
        const info = await FileSystem.getInfoAsync(row.pdfUri!);
        if (!info.exists) {
          Alert.alert(
            "PDF missing",
            "The saved PDF file is no longer on this device. Create the practice plan again."
          );
          return;
        }
        setPdfViewer({ uri: row.pdfUri!, title: row.planTitle || "Practice PDF plan" });
      } catch {
        setPdfViewer({ uri: row.pdfUri!, title: row.planTitle || "Practice PDF plan" });
      }
    })();
  }, []);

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
          Saved practice PDF plans appear here. Open the full PDF (logo, session info, frame titles)
          in the app — separate from Game Plans.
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
        const hasPdf = !!row.pdfUri;
        return (
          <View key={row.id} style={[styles.card, { borderColor: c.border }]}>
            <Pressable
              onPress={() => (hasPdf ? openPdf(row) : setExpandedId(open ? null : row.id))}
              accessibilityRole="button"
              accessibilityLabel={
                hasPdf ? `Open PDF plan ${row.planTitle}` : `Practice ${row.planTitle}`
              }
            >
              <View style={styles.titleRow}>
                <Text style={[styles.title, { color: c.text, flex: 1 }]} numberOfLines={2}>
                  {row.planTitle}
                </Text>
                {hasPdf ? (
                  <View style={[styles.pdfBadge, { backgroundColor: c.brandNavy }]}>
                    <Ionicons name="document-text" size={12} color={c.brandTextOn} />
                    <Text style={[styles.pdfBadgeText, { color: c.brandTextOn }]}>PDF</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.meta, { color: c.textMuted }]}>
                {formatWhen(row.createdAt)} · {row.durationMin} min · {row.shots.length} frame
                {row.shots.length === 1 ? "" : "s"}
              </Text>
              <Text style={[styles.meta, { color: c.textMuted }]} numberOfLines={2}>
                Clips: {clipLabel}
              </Text>
              {row.planNotes ? (
                <Text style={[styles.notes, { color: c.textMuted }]} numberOfLines={2}>
                  {row.planNotes}
                </Text>
              ) : null}
              {hasPdf ? (
                <Text style={[styles.openHint, { color: c.brandNavy }]}>
                  Tap to open full PDF plan
                </Text>
              ) : null}
            </Pressable>

            {open ? (
              <View style={styles.frames}>
                <Text style={[styles.framesLabel, { color: c.textMuted }]}>
                  Frame notes (PDF has full layout)
                </Text>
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
                onPress={() => openPdf(row)}
                disabled={!hasPdf}
                style={[
                  styles.btn,
                  {
                    backgroundColor: hasPdf ? c.brandNavy : c.surfaceMuted,
                    opacity: hasPdf ? 1 : 0.6,
                  },
                ]}
                accessibilityRole="button"
              >
                <Ionicons
                  name="document-text-outline"
                  size={16}
                  color={hasPdf ? c.brandTextOn : c.textMuted}
                />
                <Text
                  style={[
                    styles.btnText,
                    { color: hasPdf ? c.brandTextOn : c.textMuted },
                  ]}
                >
                  {hasPdf ? "Open PDF plan" : "No PDF"}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setExpandedId(open ? null : row.id)}
                style={[styles.btnGhost, { borderColor: c.border }]}
                accessibilityRole="button"
              >
                <Text style={{ color: c.textMuted, fontWeight: "700" }}>
                  {open ? "Hide notes" : "Frame notes"}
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

      <LockerViewerModal
        visible={!!pdfViewer}
        uri={pdfViewer?.uri ?? ""}
        title={pdfViewer?.title ?? "Practice PDF plan"}
        mode="pdf"
        onClose={() => setPdfViewer(null)}
      />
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
      titleRow: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 8,
      },
      title: { ...typography.bodyMd, fontWeight: "800" },
      pdfBadge: {
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: radii.sm,
      },
      pdfBadgeText: { fontSize: 11, fontWeight: "800" },
      meta: { ...typography.bodySm, lineHeight: 18 },
      notes: { ...typography.bodySm, lineHeight: 18, marginTop: 2 },
      openHint: {
        ...typography.bodySm,
        fontWeight: "700",
        marginTop: 4,
      },
      frames: { gap: 10, marginTop: 8 },
      framesLabel: { ...typography.caption, fontWeight: "700" },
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
