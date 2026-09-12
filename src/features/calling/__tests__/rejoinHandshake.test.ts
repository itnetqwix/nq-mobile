import { peerJoinAction } from "../rejoinHandshake";

describe("peerJoinAction", () => {
  it("rebuilds when a higher join generation arrives while still connected", () => {
    expect(
      peerJoinAction({
        reason: "reconnect",
        joinGeneration: 2,
        lastHandledJoinGeneration: 0,
        joinPeerId: "peer-b",
        lastHandledJoinPeerId: "peer-a",
        status: "connected",
        remoteJoined: true,
        hasDescription: true,
      })
    ).toBe("renegotiate");
  });

  it("rebuilds a second rejoin even if the staying phone never entered reconnecting", () => {
    expect(
      peerJoinAction({
        reason: "reconnect",
        joinGeneration: 0,
        lastHandledJoinGeneration: 0,
        joinPeerId: "peer-new",
        lastHandledJoinPeerId: "peer-old",
        status: "connected",
        remoteJoined: true,
        hasDescription: true,
      })
    ).toBe("renegotiate");
  });

  it("does not rebuild a fresh offerer that only received the partner echo", () => {
    expect(
      peerJoinAction({
        reason: "reconnect",
        joinGeneration: 1,
        lastHandledJoinGeneration: 0,
        joinPeerId: "peer-stayer",
        lastHandledJoinPeerId: null,
        status: "connecting",
        remoteJoined: true,
        hasDescription: true,
      })
    ).toBe("handshake");
  });

  it("does not tear down a fresh joiner that only received the partner echo", () => {
    expect(
      peerJoinAction({
        reason: "reconnect",
        joinGeneration: 1,
        lastHandledJoinGeneration: 0,
        joinPeerId: "peer-stayer",
        lastHandledJoinPeerId: null,
        status: "joining",
        remoteJoined: false,
        hasDescription: false,
      })
    ).toBe("handshake");
  });

  it("ignores a duplicate join for the same peer while the call is up", () => {
    expect(
      peerJoinAction({
        reason: "initial",
        joinGeneration: 0,
        lastHandledJoinGeneration: 0,
        joinPeerId: "peer-a",
        lastHandledJoinPeerId: "peer-a",
        status: "connected",
        remoteJoined: true,
        hasDescription: true,
      })
    ).toBe("ignore");
  });
});
