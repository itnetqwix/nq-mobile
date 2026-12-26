import { useEffect, useRef, useState } from "react";
import type { MediaStream } from "react-native-webrtc";

import {
  startSpeakingLevelMonitor,
  type SpeakingLevels,
} from "./speakingLevels";

const ZERO: SpeakingLevels = { local: 0, remote: 0 };

/**
 * Speaking levels for Meet-style rings.
 * Prefers engine-pushed LiveKit levels when present; otherwise AnalyserNode poll.
 */
export function useSpeakingLevels(opts: {
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  micEnabled: boolean;
  remoteMicMuted?: boolean;
  /** LiveKit / engine callback levels (0–1). */
  engineLevels?: SpeakingLevels | null;
}): SpeakingLevels {
  const [levels, setLevels] = useState<SpeakingLevels>(ZERO);
  const localRef = useRef(opts.localStream);
  const remoteRef = useRef(opts.remoteStream);
  const micRef = useRef(opts.micEnabled);
  const remoteMutedRef = useRef(!!opts.remoteMicMuted);
  localRef.current = opts.localStream;
  remoteRef.current = opts.remoteStream;
  micRef.current = opts.micEnabled;
  remoteMutedRef.current = !!opts.remoteMicMuted;

  useEffect(() => {
    if (opts.engineLevels) return;
    return startSpeakingLevelMonitor({
      // react-native-webrtc's MediaStream stands in for the DOM one the monitor is typed against.
      getLocalStream: () => localRef.current as unknown as globalThis.MediaStream | null,
      getRemoteStream: () => remoteRef.current as unknown as globalThis.MediaStream | null,
      isLocalMuted: () => !micRef.current,
      isRemoteMuted: () => remoteMutedRef.current,
      onLevels: setLevels,
    });
  }, [opts.engineLevels]);

  if (opts.engineLevels) {
    return {
      local: opts.micEnabled ? opts.engineLevels.local : 0,
      remote: opts.remoteMicMuted ? 0 : opts.engineLevels.remote,
    };
  }
  return levels;
}
