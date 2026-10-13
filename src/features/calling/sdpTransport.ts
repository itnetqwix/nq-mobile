/**
 * Decide whether an incoming offer can be answered on the existing peer
 * connection (ICE restart / plain renegotiation) or needs a fresh one.
 *
 * An ICE restart keeps the DTLS identity: only the ICE credentials change. An
 * offer from a peer connection the partner has rebuilt carries a new DTLS
 * fingerprint, which cannot be applied to the old transport.
 */

/** The set of DTLS fingerprints in an SDP, order-independent; "" when none. */
export function sdpFingerprints(sdp?: string | null): string {
  if (!sdp) return "";
  const found = new Set<string>();
  for (const line of sdp.split(/\r?\n/)) {
    const m = /^a=fingerprint:(\S+)\s+(\S+)/i.exec(line.trim());
    if (m) found.add(`${m[1].toLowerCase()} ${m[2].toUpperCase()}`);
  }
  return [...found].sort().join("|");
}

/** True when `offer` continues the same DTLS session as the current remote description. */
export function isSameTransportOffer(
  offerSdp?: string | null,
  currentRemoteSdp?: string | null
): boolean {
  const next = sdpFingerprints(offerSdp);
  const current = sdpFingerprints(currentRemoteSdp);
  return next !== "" && next === current;
}
