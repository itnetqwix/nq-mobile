import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { radii, space, typography, useThemedStyles } from "../../theme";
import { fetchReceivedTips, formatMinor } from "./tipsApi";
import { queryKeys } from "../../lib/queryKeys";

/** Trainer view: tips received, who sent them and totals. Hidden until the first tip. */
export function TrainerTipsCard() {
  const styles = useThemedStyles((c) =>
    StyleSheet.create({
      card: {
        backgroundColor: c.surfaceElevated,
        borderRadius: radii.lg,
        padding: space.lg,
        borderWidth: 1,
        borderColor: c.border,
        gap: space.sm,
      },
      head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
      title: { ...typography.subtitle, color: c.text },
      total: { ...typography.caption, color: c.brandNavy, fontWeight: "700" },
      row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 },
      name: { ...typography.bodySm, color: c.text },
      date: { ...typography.caption, color: c.textMuted },
      amount: { ...typography.bodySm, color: c.success, fontWeight: "700" },
      refunded: { color: c.textMuted, textDecorationLine: "line-through" },
    })
  );
  const { data } = useQuery({
    queryKey: queryKeys.wallet.sessionTipsReceived,
    queryFn: () => fetchReceivedTips(1, 10),
    staleTime: 30_000,
  });
  if (!data || data.total === 0) return null;

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title}>Tips received</Text>
        {data.totals.map((t) => (
          <Text key={t.currency} style={styles.total}>
            {formatMinor(t.netMinor, t.currency)} · {t.count}
          </Text>
        ))}
      </View>
      {data.items.map((t) => (
        <View key={t.id} style={styles.row}>
          <View>
            <Text style={styles.name}>{t.traineeName}</Text>
            <Text style={styles.date}>{new Date(t.createdAt).toLocaleDateString()}</Text>
          </View>
          <Text style={[styles.amount, t.status === "refunded" && styles.refunded]}>
            +{formatMinor(t.trainerNetMinor, t.currency)}
          </Text>
        </View>
      ))}
    </View>
  );
}
