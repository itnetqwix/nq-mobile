import { isBenignWebRtcSignalingError } from "../webrtcSignalingErrors";

describe("isBenignWebRtcSignalingError", () => {
  it("suppresses peer connection not found / closed races", () => {
    expect(isBenignWebRtcSignalingError("Peer connection not found")).toBe(true);
    expect(isBenignWebRtcSignalingError("peerconnection not found")).toBe(true);
    expect(isBenignWebRtcSignalingError("No PeerConnection")).toBe(true);
    expect(isBenignWebRtcSignalingError("PeerConnection is closed")).toBe(true);
    expect(isBenignWebRtcSignalingError("pc is closed")).toBe(true);
  });

  it("still suppresses classic SDP / state races", () => {
    expect(isBenignWebRtcSignalingError("InvalidStateError: setRemoteDescription")).toBe(
      true
    );
    expect(
      isBenignWebRtcSignalingError("Failed to set remote answer sdp")
    ).toBe(true);
  });

  it("suppresses the native 'object is in an invalid state' wording", () => {
    expect(isBenignWebRtcSignalingError("The object is in an invalid state.")).toBe(true);
    expect(isBenignWebRtcSignalingError("The object is in an invalid state")).toBe(true);
    expect(isBenignWebRtcSignalingError("INVALID_STATE")).toBe(true);
    expect(isBenignWebRtcSignalingError("Error: InvalidState")).toBe(true);
  });

  it("suppresses missing transceiver.receiver races from react-native-webrtc", () => {
    expect(
      isBenignWebRtcSignalingError(
        "Cannot read property 'receiver' of undefined"
      )
    ).toBe(true);
    expect(
      isBenignWebRtcSignalingError("Cannot read properties of undefined (reading 'receiver')")
    ).toBe(true);
    // Truncated Hermes/redbox copy sometimes drops the end of "undefined".
    expect(
      isBenignWebRtcSignalingError("Cannot read property 'receiver' of under")
    ).toBe(true);
  });

  it("keeps real user-facing failures visible", () => {
    expect(
      isBenignWebRtcSignalingError("This lesson is already active on another device.")
    ).toBe(false);
    expect(isBenignWebRtcSignalingError("Failed to start call")).toBe(false);
    expect(isBenignWebRtcSignalingError("Camera permission denied")).toBe(false);
  });
});
