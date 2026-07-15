/**
 * In-call screenshot gallery — vertical 2-up grid (full listing at game plan wrap-up).
 */

import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { getS3ImageUrl } from "../../../lib/imageUtils";
import { meetingTheme } from "../meetingTheme";
import {
  parseReportScreenshotItems,
  type ReportScreenshotItem,
} from "../reportDataUtils";
import { fetchSessionReport } from "../meetingReportApi";

type Props = {
  visible: boolean;
  sessionId: string;
  trainerId: string;
  traineeId: string;
  onClose: () => void;
  /** Keys already known locally (e.g. after a fresh capture). */
  extraKeys?: string[];
};

export function SessionScreenshotSheet({
  visible,
  sessionId,
  trainerId,
  traineeId,
  onClose,
  extraKeys = [],
}: Props) {
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<ReportScreenshotItem[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchSessionReport({
        sessions: sessionId,
        trainer: trainerId,
        trainee: traineeId,
      });
      const data = res?.data ?? res;
      const fromApi = parseReportScreenshotItems(data?.reportData);
      const known = new Set(fromApi.map((i) => i.imageUrl));
      const extras = extraKeys
        .filter((k) => k && !known.has(k))
        .map((imageUrl) => ({ imageUrl, title: "", description: "" }));
      setItems([...fromApi, ...extras]);
    } catch {
      setItems(
        [...new Set(extraKeys)].map((imageUrl) => ({
          imageUrl,
          title: "",
          description: "",
        }))
      );
    } finally {
      setLoading(false);
    }
  }, [extraKeys, sessionId, traineeId, trainerId]);

  useEffect(() => {
    if (visible) void load();
  }, [visible, load]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <View style={styles.root}>
        <View style={styles.header}>
          <Text style={styles.title}>Session screenshots</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Close gallery">
            <Ionicons name="close" size={26} color={meetingTheme.sheetCloseIcon} />
          </Pressable>
        </View>
        <Text style={styles.sub}>
          Captures are saved for the post-call game plan. Edit titles and notes there at
          wrap-up.
        </Text>

        {loading ? (
          <ActivityIndicator style={{ marginTop: 32 }} />
        ) : items.length === 0 ? (
          <Text style={styles.empty}>
            No screenshots yet. Use the camera button during the call.
          </Text>
        ) : (
          <ScrollView
            contentContainerStyle={styles.grid}
            showsVerticalScrollIndicator={false}
          >
            {items.map((item, index) => (
              <View key={`${item.imageUrl}-${index}`} style={styles.card}>
                <Image
                  source={{ uri: getS3ImageUrl(item.imageUrl) }}
                  style={styles.thumb}
                  resizeMode="contain"
                />
                <Text style={styles.frameLabel}>Frame {index + 1}</Text>
                {item.title ? (
                  <Text style={styles.itemTitle} numberOfLines={2}>
                    {item.title}
                  </Text>
                ) : null}
                {item.description ? (
                  <Text style={styles.itemNotes} numberOfLines={3}>
                    {item.description}
                  </Text>
                ) : null}
              </View>
            ))}
          </ScrollView>
        )}

        <Pressable style={styles.doneBtn} onPress={onClose}>
          <Text style={styles.doneText}>Continue lesson</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingTop: 56,
    paddingHorizontal: 20,
    backgroundColor: meetingTheme.sheetSurface,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  title: { fontSize: 20, fontWeight: "700", color: meetingTheme.sheetTitle },
  sub: {
    fontSize: 14,
    color: meetingTheme.sheetBody,
    lineHeight: 20,
    marginBottom: 16,
  },
  empty: { marginTop: 24, color: meetingTheme.sheetMuted, fontSize: 15 },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 10,
    paddingBottom: 24,
  },
  card: {
    width: "48%",
    backgroundColor: meetingTheme.sheetThumbBg,
    borderRadius: 12,
    padding: 8,
    gap: 4,
  },
  thumb: {
    width: "100%",
    aspectRatio: 16 / 10,
    borderRadius: 8,
    backgroundColor: meetingTheme.sheetThumbBg,
  },
  frameLabel: {
    marginTop: 4,
    fontSize: 11,
    fontWeight: "700",
    color: meetingTheme.sheetPrimary,
  },
  itemTitle: {
    fontSize: 13,
    fontWeight: "600",
    color: meetingTheme.sheetTitle,
  },
  itemNotes: {
    fontSize: 12,
    color: meetingTheme.sheetBody,
    lineHeight: 16,
  },
  doneBtn: {
    marginTop: "auto",
    marginBottom: 32,
    backgroundColor: meetingTheme.sheetPrimary,
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  doneText: { color: meetingTheme.white, fontWeight: "600", fontSize: 16 },
});
