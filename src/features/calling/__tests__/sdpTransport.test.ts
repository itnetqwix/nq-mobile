import { isSameTransportOffer, sdpFingerprints } from "../sdpTransport";

const sdp = (fp: string, ufrag = "abcd") =>
  [
    "v=0",
    "m=video 9 UDP/TLS/RTP/SAVPF 96",
    `a=ice-ufrag:${ufrag}`,
    `a=fingerprint:sha-256 ${fp}`,
    "a=setup:actpass",
  ].join("\r\n");

describe("sdpTransport", () => {
  it("reads fingerprints regardless of case and line endings", () => {
    expect(sdpFingerprints(sdp("aa:bb").replace(/\r\n/g, "\n"))).toBe("sha-256 AA:BB");
    expect(sdpFingerprints(undefined)).toBe("");
    expect(sdpFingerprints("v=0")).toBe("");
  });

  it("treats an ICE restart (new ufrag, same fingerprint) as the same transport", () => {
    expect(isSameTransportOffer(sdp("AA:BB", "new1"), sdp("AA:BB", "old1"))).toBe(true);
  });

  it("treats an offer from a rebuilt peer connection (new fingerprint) as a new transport", () => {
    expect(isSameTransportOffer(sdp("CC:DD"), sdp("AA:BB"))).toBe(false);
  });

  it("never claims the same transport when a fingerprint is missing", () => {
    expect(isSameTransportOffer("v=0", sdp("AA:BB"))).toBe(false);
    expect(isSameTransportOffer(sdp("AA:BB"), null)).toBe(false);
    expect(isSameTransportOffer("v=0", "v=0")).toBe(false);
  });
});
