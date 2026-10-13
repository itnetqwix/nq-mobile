/** Benign WebRTC signaling races — do not show these as user-facing call errors. */
export function isBenignWebRtcSignalingError(message: string | null | undefined): boolean {
  const m = String(message ?? "").toLowerCase();
  if (!m) return false;
  if (
    m.includes("setremote") ||
    m.includes("setlocal") ||
    m.includes("remote answer") ||
    m.includes("remote description") ||
    m.includes("called in wrong state") ||
    m.includes("invalidstateerror") ||
    // Native libwebrtc / DOMException wording: "The object is in an invalid state."
    // Spaced, so the spaceless token above never matches it.
    m.includes("invalid state") ||
    m.includes("invalid_state") ||
    m.includes("invalidstate") ||
    m.includes("have-local-offer") ||
    (m.includes("sdp") && (m.includes("failed") || m.includes("error")))
  ) {
    return true;
  }
  // react-native-webrtc: pending track event with no matching transceiver
  // ("Cannot read property 'receiver' of undefined").
  if (
    m.includes("receiver") &&
    (m.includes("undefined") || m.includes("null") || m.includes("of under"))
  ) {
    return true;
  }
  // PeerConnection teardown / renegotiation races (ICE after dispose, late answer).
  const peerConn =
    m.includes("peer connection") ||
    m.includes("peerconnection") ||
    /\bpc\b/.test(m);
  if (peerConn && (m.includes("not found") || m.includes("is closed") || m.includes("closed"))) {
    return true;
  }
  if (m.includes("no peerconnection") || m.includes("no peer connection")) {
    return true;
  }
  return false;
}
