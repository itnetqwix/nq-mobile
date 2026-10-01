import { intervalPacketLossPct, parseWebRtcStatsReport } from "../callQualityUtils";

const report = (stats: any[]) => ({ forEach: (cb: (s: any) => void) => stats.forEach(cb) });

describe("parseWebRtcStatsReport", () => {
  it("reads RTT + relay from the selected pair only", () => {
    const parsed = parseWebRtcStatsReport(
      report([
        { id: "T", type: "transport", selectedCandidatePairId: "P1" },
        { id: "P1", type: "candidate-pair", localCandidateId: "L1", remoteCandidateId: "R1", currentRoundTripTime: 0.085 },
        { id: "P2", type: "candidate-pair", localCandidateId: "L2", remoteCandidateId: "R1", currentRoundTripTime: 0.3 },
        { id: "L1", type: "local-candidate", candidateType: "srflx" },
        { id: "L2", type: "local-candidate", candidateType: "relay" },
        { id: "R1", type: "remote-candidate", candidateType: "host" },
        { type: "inbound-rtp", kind: "video", packetsLost: 10, packetsReceived: 990, jitter: 0.012 },
      ])
    );
    expect(parsed.rttMs).toBe(85);
    expect(parsed.usingRelay).toBe(false);
    expect(parsed.jitterMs).toBe(12);
    expect(parsed.counters).toEqual({ packetsLost: 10, packetsReceived: 990 });
  });

  it("falls back to a succeeded pair when nominated/transport are missing (iOS)", () => {
    const parsed = parseWebRtcStatsReport(
      report([
        { id: "P1", type: "candidate-pair", state: "succeeded", localCandidateId: "L1", currentRoundTripTime: 0.12 },
        { id: "L1", type: "local-candidate", candidateType: "relay" },
      ])
    );
    expect(parsed.rttMs).toBe(120);
    expect(parsed.usingRelay).toBe(true);
  });
});

describe("intervalPacketLossPct", () => {
  it("recovers after a loss burst instead of staying high", () => {
    const burst = { packetsLost: 200, packetsReceived: 800 };
    expect(intervalPacketLossPct(null, burst)).toBe(20);
    const clean = { packetsLost: 200, packetsReceived: 1800 };
    expect(intervalPacketLossPct(burst, clean)).toBe(0);
  });

  it("returns null when counters reset (new PC)", () => {
    expect(
      intervalPacketLossPct({ packetsLost: 50, packetsReceived: 5000 }, { packetsLost: 0, packetsReceived: 10 })
    ).toBeNull();
  });
});
