import type { CameraOffReason } from "./CallContext";

/** Label shown on PIP when video tile is off. */
export function streamOffHintForTile(args: {
  isStreamOff: boolean;
  isLocal: boolean;
  localCameraOffReason: CameraOffReason;
  remoteCameraOffReason: CameraOffReason;
  videoPausedForNetwork: boolean;
  partnerWeak: boolean;
}): string | undefined {
  if (!args.isStreamOff) return undefined;
  if (args.isLocal) {
    if (args.localCameraOffReason === "network" || args.videoPausedForNetwork) {
      return "Paused";
    }
    return "Camera off";
  }
  if (args.remoteCameraOffReason === "network" || args.partnerWeak) {
    return "Poor connection";
  }
  return "Camera off";
}
