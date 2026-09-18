import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useCall } from "../CallContext";
import {
  bucketizeNetworkQuality,
  type QualityBucket,
} from "../callQualityUtils";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { meetingTheme } from "../meetingTheme";
import { radii, useThemedStyles } from "../../../theme";
import { Icon, type IconName } from "@/components/ui";

type Quality = QualityBucket;

const DETAIL_AUTO_COLLAPSE_MS = 4000;

/**
 * Tiny pill that overlays the in-call chrome and surfaces real-time
 * network quality. Pulls stats from the call engine every two seconds,
 * collapses them into a red/yellow/green bucket, and lets the user tap
 * for the raw RTT/packet-loss numbers. Meet/Zoom-style: icon + label only;
 * no always-on prose hints.
 */
type Props = {
  videoPausedForNetwork?: boolean;
};

export function ConnectionQualityPill({ videoPausedForNetwork }: Props = {}) {
  const { t } = useAppTranslation();
  const { getNetworkStats } = useCall();
  const styles = useStyles();
  const [quality, setQuality] = useState<Quality>("unknown");
  const [showDetail, setShowDetail] = useState(false);
  const collapseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [stats, setStats] = useState<{
    rttMs: number | null;
    jitterMs: number | null;
    packetLossPct: number | null;
    iceConnectionState: string;
    usingRelay?: boolean;
  }>({
    rttMs: null,
    jitterMs: null,
    packetLossPct: null,
    iceConnectionState: "unknown",
  });

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      const next = await getNetworkStats();
      if (cancelled) return;
      setStats(next);
      setQuality(bucketizeNetworkQuality(next));
    };
    void poll();
    const id = setInterval(poll, 2000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [getNetworkStats]);

  useEffect(() => {
    return () => {
      if (collapseTimerRef.current) clearTimeout(collapseTimerRef.current);
    };
  }, []);

  const canShowDetail =
    showDetail && (stats.rttMs != null || stats.packetLossPct != null);

  const toggleDetail = () => {
    if (collapseTimerRef.current) {
      clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
    setShowDetail((open) => {
      const next = !open;
      if (next) {
        collapseTimerRef.current = setTimeout(() => {
          setShowDetail(false);
          collapseTimerRef.current = null;
        }, DETAIL_AUTO_COLLAPSE_MS);
      }
      return next;
    });
  };

  const { dot, label, icon } = qualityVisual(quality, t, videoPausedForNetwork);

  return (
    <Pressable
      onPress={toggleDetail}
      style={[
        styles.pill,
        {
          backgroundColor: canShowDetail
            ? meetingTheme.pillBgExpanded
            : meetingTheme.pillBgCollapsed,
        },
      ]}
      accessibilityRole="button"
      accessibilityLabel={t("callQuality.a11y", { label })}
    >
      <Icon name={icon} size={11} color={meetingTheme.white} />
      <View style={[styles.dot, { backgroundColor: dot }]} />
      <Text style={styles.label}>{label}</Text>
      {canShowDetail ? (
        <View style={styles.detailRow}>
          <Text style={styles.detailText}>
            {t("callQuality.detail", {
              rtt: stats.rttMs ?? "—",
              loss:
                stats.packetLossPct != null
                  ? stats.packetLossPct.toFixed(1)
                  : "—",
            })}
            {stats.jitterMs != null ? ` · jitter ${Math.round(stats.jitterMs)}ms` : ""}
            {stats.usingRelay ? " · relay" : ""}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function qualityVisual(
  quality: Quality,
  t: (k: string) => string,
  videoPausedForNetwork?: boolean
): { dot: string; label: string; icon: IconName } {
  if (videoPausedForNetwork) {
    return {
      dot: meetingTheme.qualityPoor,
      label: t("callQuality.audioOnly"),
      icon: "videocam-off-outline",
    };
  }
  switch (quality) {
    case "good":
      return { dot: meetingTheme.qualityGood, label: t("callQuality.good"), icon: "cellular" };
    case "fair":
      return { dot: meetingTheme.qualityFairDot, label: t("callQuality.fair"), icon: "cellular" };
    case "poor":
      return { dot: meetingTheme.qualityPoor, label: t("callQuality.poor"), icon: "warning" };
    case "unknown":
    default:
      return {
        dot: meetingTheme.qualityUnknown,
        label: t("callQuality.unknown"),
        icon: "help-circle-outline",
      };
  }
}

function useStyles() {
  return useThemedStyles(() =>
    StyleSheet.create({
      pill: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: radii.pill,
      },
      dot: { width: 6, height: 6, borderRadius: 3 },
      label: { fontSize: 10, fontWeight: "800", color: meetingTheme.white, letterSpacing: 0.4 },
      detailRow: { marginLeft: 4 },
      detailText: { fontSize: 9, fontWeight: "700", color: meetingTheme.detailOnDark },
    })
  );
}
