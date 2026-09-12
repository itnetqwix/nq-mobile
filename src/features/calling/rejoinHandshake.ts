export type PeerJoinAction = "ignore" | "renegotiate" | "handshake";

export type PeerJoinDecisionInput = {
  reason?: string;
  joinGeneration: number;
  lastHandledJoinGeneration: number;
  joinPeerId: string | null;
  lastHandledJoinPeerId: string | null;
  status: string;
  remoteJoined: boolean;
  /** Old offer/answer is still on the peer connection. */
  hasDescription: boolean;
};

/**
 * A second rejoin often arrives while the staying phone is still "connected".
 * That must rebuild. A fresh joiner receiving the partner's echo must not
 * tear down the peer connection it just created.
 */
export function peerJoinAction(input: PeerJoinDecisionInput): PeerJoinAction {
  const samePeer =
    !!input.joinPeerId && input.joinPeerId === input.lastHandledJoinPeerId;
  const incomingRejoin =
    input.reason === "reconnect" ||
    input.joinGeneration > input.lastHandledJoinGeneration;

  if (
    samePeer &&
    !incomingRejoin &&
    input.remoteJoined &&
    input.status !== "reconnecting"
  ) {
    return "ignore";
  }

  const peerChanged =
    !!input.joinPeerId &&
    !!input.lastHandledJoinPeerId &&
    input.joinPeerId !== input.lastHandledJoinPeerId;

  // Staying phone still on a live description. A fresh joiner (no prior peer,
  // status joining/connecting) must handshake only — rebuilding here loops.
  if (
    input.hasDescription &&
    (input.status === "reconnecting" ||
      (incomingRejoin && (input.status === "connected" || peerChanged)))
  ) {
    return "renegotiate";
  }

  return "handshake";
}
