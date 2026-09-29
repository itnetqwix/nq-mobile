import React, { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { fetchStorageInfo, type StoragePlanInfo } from "../../home/api/homeApi";
import { formatPlanSubtitle } from "../../../lib/locker/planDisplay";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { meetingTheme } from "../meetingTheme";

type Props = {
  visible: boolean;
  onClose: () => void;
  onViewPlans: () => void;
};

export function RecordingUpgradeSheet({ visible, onClose, onViewPlans }: Props) {
  const c = useThemeColors();
  const [info, setInfo] = useState<StoragePlanInfo | null>(null);
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      backdrop: { flex: 1, backgroundColor: meetingTheme.modalBackdrop, justifyContent: "flex-end" },
      sheet: {
        backgroundColor: palette.surfaceElevated,
        borderTopLeftRadius: radii.xl,
        borderTopRightRadius: radii.xl,
        padding: space.lg,
        maxHeight: "82%",
      },
      card: {
        borderWidth: 1,
        borderColor: palette.border,
        borderRadius: radii.lg,
        backgroundColor: palette.surfaceMuted,
        padding: space.md,
        marginTop: space.sm,
      },
      row: { flexDirection: "row", justifyContent: "space-between", gap: space.sm },
      btn: {
        flex: 1,
        minHeight: 44,
        borderRadius: radii.lg,
        alignItems: "center",
        justifyContent: "center",
        marginTop: space.lg,
      },
    })
  );

  useEffect(() => {
    if (!visible) return;
    void fetchStorageInfo().then(setInfo).catch(() => setInfo(null));
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <Text style={[typography.caption, { color: c.textMuted, fontWeight: "700" }]}>
            LOCKER UPGRADE
          </Text>
          <Text style={[typography.titleMd, { color: c.brandNavy, marginTop: 4 }]}>
            Record this lesson with Plus or above
          </Text>
          <Text style={[typography.bodySm, { color: c.textMuted, marginTop: 8 }]}>
            Recordings save privately to Session recordings. Pro unlocks downloads and partner
            sharing. Max extends quality and share duration.
          </Text>
          <ScrollView style={{ marginTop: space.sm }}>
            {(info?.plans ?? [])
              .filter((p) => p.id !== "free")
              .map((plan) => (
                <View key={plan.id} style={styles.card}>
                  <View style={styles.row}>
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.titleSm, { color: c.text }]}>{plan.label}</Text>
                      <Text style={[typography.caption, { color: c.textMuted }]}>
                        {formatPlanSubtitle(plan)}
                      </Text>
                    </View>
                    <Text style={[typography.titleSm, { color: c.brandNavy }]}>
                      ${plan.monthlyPrice.toFixed(2)}/mo
                    </Text>
                  </View>
                  {(plan.marketingFeatures ?? []).slice(0, 3).map((f) => (
                    <Text key={f} style={[typography.bodySm, { color: c.text, marginTop: 6 }]}>
                      • {f}
                    </Text>
                  ))}
                </View>
              ))}
          </ScrollView>
          <View style={{ flexDirection: "row", gap: space.sm }}>
            <Pressable style={[styles.btn, { borderWidth: 1, borderColor: c.border }]} onPress={onClose}>
              <Text style={[typography.label, { color: c.text }]}>Not now</Text>
            </Pressable>
            <Pressable style={[styles.btn, { backgroundColor: c.brandNavy }]} onPress={onViewPlans}>
              <Text style={[typography.label, { color: c.brandTextOn }]}>View plans</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
