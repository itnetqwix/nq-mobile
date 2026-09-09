import { useNavigation } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { fetchStorageInfo } from "../../../home/api/homeApi";
import { queryKeys } from "../../../../lib/queryKeys";
import { storageUsageWarning } from "../../../../lib/locker/planDisplay";
import { formatStorageGb } from "../../../../lib/storageLimits";
import { openHomeStackScreen } from "../../../../navigation/openShellSurface";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../../theme";

/**
 * Compact plan / usage strip on the locker clips first page — opens StoragePlan (no duplicate checkout).
 */
export function LockerPlanUpgradeStrip() {
  const c = useThemeColors();
  const navigation = useNavigation();
  const q = useQuery({
    queryKey: queryKeys.storage.info,
    queryFn: fetchStorageInfo,
    staleTime: 60_000,
  });

  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      root: {
        borderWidth: 1,
        borderColor: palette.border,
        borderRadius: radii.lg,
        padding: space.md,
        backgroundColor: palette.surfaceElevated,
        marginBottom: space.sm,
        gap: space.sm,
      },
      row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
      badge: {
        backgroundColor: palette.brandNavy,
        paddingHorizontal: 10,
        paddingVertical: 3,
        borderRadius: 999,
        overflow: "hidden",
      },
      badgeFree: {
        backgroundColor: palette.surfaceMuted,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
      },
      barTrack: {
        height: 8,
        borderRadius: radii.pill,
        backgroundColor: palette.surfaceMuted,
        overflow: "hidden",
        marginTop: 6,
      },
      barFill: { height: "100%", backgroundColor: palette.brandNavy },
      cta: {
        minHeight: 40,
        paddingHorizontal: 14,
        borderRadius: radii.md,
        backgroundColor: palette.brandNavy,
        alignItems: "center",
        justifyContent: "center",
      },
    })
  );

  if (q.isError && !q.data) return null;

  const info = q.data;
  const used = info?.usedBytes ?? 0;
  const quota = info?.quotaBytes ?? 2 * 1024 * 1024 * 1024;
  const pct = quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0;
  const warn = info?.fairUse?.message || storageUsageWarning(pct);
  const critical = info?.fairUse?.level === "critical" || pct >= 95;
  const planLabel = info?.planLabel ?? "Free";
  const planId = String(info?.planId || "free");
  const isFree = planId === "free";
  const ctaLabel = planId === "max_25gb" ? "View plans" : isFree ? "Upgrade" : "View plans";

  return (
    <View style={styles.root}>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <View style={[styles.badge, isFree && styles.badgeFree]}>
              <Text
                style={[
                  typography.caption,
                  {
                    color: isFree ? c.textMuted : c.brandTextOn,
                    fontWeight: "700",
                    textTransform: "uppercase",
                    fontSize: 10,
                  },
                ]}
              >
                {planLabel}
              </Text>
            </View>
            <Text style={[typography.caption, { color: c.textMuted, fontWeight: "600" }]}>
              Locker plan
            </Text>
          </View>
          <Text style={[typography.titleSm, { color: c.text }]}>
            {formatStorageGb(used)} / {formatStorageGb(quota)}
          </Text>
          <View style={styles.barTrack}>
            <View style={[styles.barFill, { width: `${pct}%` }]} />
          </View>
          {warn ? (
            <Text
              style={[
                typography.caption,
                { color: critical ? c.danger : c.warning, marginTop: 6, fontWeight: "600" },
              ]}
            >
              {warn}
            </Text>
          ) : (
            <Text style={[typography.caption, { color: c.textMuted, marginTop: 6 }]}>
              Record lessons and keep clips in your locker.
            </Text>
          )}
        </View>
        <Pressable
          style={styles.cta}
          onPress={() => openHomeStackScreen(navigation as any, "StoragePlan")}
          accessibilityRole="button"
          accessibilityLabel={ctaLabel}
        >
          <Text style={[typography.label, { color: c.brandTextOn, fontWeight: "700" }]}>
            {ctaLabel}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
