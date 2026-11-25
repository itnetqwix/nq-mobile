import React, { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { fetchStorageInfo, type StoragePlanInfo } from "../../home/api/homeApi";
import { formatPlanSubtitle } from "../../../lib/locker/planDisplay";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { canPurchaseLockerPlans } from "../../../config/storePolicy";
import { meetingTheme } from "../meetingTheme";

type Props = {
  visible: boolean;
  onClose: () => void;
  onViewPlans: () => void;
};

export function RecordingUpgradeSheet({ visible, onClose, onViewPlans }: Props) {
  const c = useThemeColors();
  const canBuy = canPurchaseLockerPlans();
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
    if (!canBuy) return;
    void fetchStorageInfo().then(setInfo).catch(() => setInfo(null));
  }, [visible, canBuy]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <Text style={[typography.caption, { color: c.textMuted, fontWeight: "700" }]}>
            {canBuy ? "LOCKER UPGRADE" : "LOCKER"}
          </Text>
          <Text style={[typography.titleMd, { color: c.brandNavy, marginTop: 4 }]}>
            {canBuy ? "Record this lesson with Plus or above" : "Recording isn't available on your plan"}
          </Text>
          <Text style={[typography.bodySm, { color: c.textMuted, marginTop: 8 }]}>
            {canBuy
              ? "Recordings save privately to Session recordings. Pro unlocks downloads and partner sharing. Max extends quality and share duration."
              : "Lesson recording isn't available on your current Locker plan."}
          </Text>
          <ScrollView style={{ marginTop: space.sm }}>
            {(canBuy ? info?.plans ?? [] : [])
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
            {canBuy ? (
              <Pressable style={[styles.btn, { backgroundColor: c.brandNavy }]} onPress={onViewPlans}>
                <Text style={[typography.label, { color: c.brandTextOn }]}>View plans</Text>
              </Pressable>
            ) : null}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
