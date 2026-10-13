/**
 * Shared WebRTC quality bucketing + socket payload (web `callQualityMonitor` parity).
 */

export type QualityBucket = "good" | "fair" | "poor" | "unknown";

export type NetworkStatsSnapshot = {
  rttMs: number | null;
  jitterMs: number | null;
  packetLossPct: number | null;
  iceConnectionState: string;
  /** True when media path uses TURN relay (web `callQualityMonitor` parity). */
  usingRelay?: boolean;
};

export function bucketizeNetworkQuality(stats: NetworkStatsSnapshot): QualityBucket {
  if (stats.iceConnectionState === "failed") return "poor";
  if (stats.iceConnectionState === "disconnected") return "poor";
  if (stats.rttMs == null && stats.packetLossPct == null) {
    return stats.iceConnectionState === "connected" ? "good" : "unknown";
  }
  const rtt = stats.rttMs ?? 0;
  const loss = stats.packetLossPct ?? 0;
  if (rtt > 280 || loss > 5) return "poor";
  if (rtt > 140 || loss > 1.5) return "fair";
  return "good";
}

export function qualityLabel(bucket: QualityBucket): string {
  switch (bucket) {
    case "good":
      return "Strong";
    case "fair":
      return "Okay";
    case "poor":
      return "Weak";
    default:
      return "Unknown";
  }
}

/** ICE states where a stats window reflects a healthy, flowing path. */
const SCOREABLE_ICE_STATES = new Set(["connected", "completed"]);

/**
 * Build payload expected by backend `CALL_QUALITY_STATS` handler.
 *
 * While ICE is down or still negotiating (disconnected / failed / checking /
 * new) the interval is a stall, not a quality reading — scoring it produced a
 * 0 that raised "Low call quality" in the middle of a reconnect. Raw loss, rtt
 * and ICE state still go out so the pack can show what happened; only the
 * score is withheld.
 */
export function buildCallQualitySocketPayload(
  stats: NetworkStatsSnapshot,
  role: "trainer" | "trainee"
) {
  const loss = stats.packetLossPct ?? 0;
  const rttMs = stats.rttMs ?? 0;
  const hasStats = stats.rttMs != null || stats.packetLossPct != null;
  const scoreable = hasStats && SCOREABLE_ICE_STATES.has(stats.iceConnectionState);
  const audioScore = scoreable
    ? Math.max(0, Math.min(100, 100 - loss * 8 - Math.max(0, rttMs - 80) * 0.15))
    : undefined;
  const videoScore =
    audioScore == null
      ? undefined
      : Math.max(0, Math.min(100, audioScore - (loss > 2 ? 15 : 0)));
  const overallScore =
    audioScore == null || videoScore == null
      ? undefined
      : Math.round((audioScore + videoScore) / 2);
  return {
    timestamp: Date.now(),
    role,
    quality: {
      audioScore,
      videoScore,
      overallScore,
      rtt: stats.rttMs == null ? null : rttMs / 1000,
      packetLossPct: stats.packetLossPct,
      usingRelay: !!stats.usingRelay,
    },
    connection: {
      rtt: stats.rttMs == null ? null : rttMs / 1000,
      iceConnectionState: stats.iceConnectionState,
    },
    iceConnectionState: stats.iceConnectionState,
  };
}

export function isPoorNetwork(stats: NetworkStatsSnapshot): boolean {
  return bucketizeNetworkQuality(stats) === "poor";
}

export type InboundCounters = { packetsLost: number; packetsReceived: number };

export type ParsedWebRtcStats = {
  rttMs: number | null;
  jitterMs: number | null;
  usingRelay: boolean;
  counters: InboundCounters;
};

/**
 * Reduce an RTCStatsReport to the active candidate pair + inbound counters.
 * Only the selected pair counts — gathered-but-unused relay candidates are not "relay".
 */
export function parseWebRtcStatsReport(
  report: { forEach: (cb: (stat: any) => void) => void }
): ParsedWebRtcStats {
  const byId = new Map<string, any>();
  const pairs: any[] = [];
  let selectedPairId: string | null = null;
  let jitterMs: number | null = null;
  let packetsLost = 0;
  let packetsReceived = 0;

  report.forEach((stat: any) => {
    if (!stat) return;
    if (stat.id != null) byId.set(String(stat.id), stat);
    if (stat.type === "transport" && stat.selectedCandidatePairId) {
      selectedPairId = String(stat.selectedCandidatePairId);
    }
    if (stat.type === "candidate-pair" || stat.type === "candidatepair") {
      pairs.push(stat);
    }
    if (stat.type === "inbound-rtp" && (stat.kind === "audio" || stat.kind === "video")) {
      if (typeof stat.jitter === "number") {
        jitterMs = Math.max(jitterMs ?? 0, Math.round(stat.jitter * 1000));
      }
      if (typeof stat.packetsLost === "number") packetsLost += stat.packetsLost;
      if (typeof stat.packetsReceived === "number") packetsReceived += stat.packetsReceived;
    }
  });

  const pair =
    (selectedPairId ? byId.get(selectedPairId) : undefined) ??
    pairs.find((p) => p.selected) ??
    pairs.find((p) => p.state === "succeeded" && p.nominated) ??
    pairs.find((p) => p.state === "succeeded");

  let rttMs: number | null = null;
  let usingRelay = false;
  if (pair) {
    if (typeof pair.currentRoundTripTime === "number") {
      rttMs = Math.round(pair.currentRoundTripTime * 1000);
    }
    const local = pair.localCandidateId ? byId.get(String(pair.localCandidateId)) : undefined;
    const remote = pair.remoteCandidateId ? byId.get(String(pair.remoteCandidateId)) : undefined;
    usingRelay =
      local?.candidateType === "relay" ||
      remote?.candidateType === "relay" ||
      pair.localCandidateType === "relay" ||
      pair.remoteCandidateType === "relay";
  }

  return { rttMs, jitterMs, usingRelay, counters: { packetsLost, packetsReceived } };
}

/** Loss % over the interval since `prev` — lifetime counters never recover after a burst. */
export function intervalPacketLossPct(
  prev: InboundCounters | null,
  cur: InboundCounters
): number | null {
  const lost = cur.packetsLost - (prev?.packetsLost ?? 0);
  const received = cur.packetsReceived - (prev?.packetsReceived ?? 0);
  // Counters went backwards (new PC / track swap) — no valid interval.
  if (lost < 0 || received < 0) return null;
  const total = lost + received;
  return total > 0 ? Math.min(100, (lost / total) * 100) : null;
}
