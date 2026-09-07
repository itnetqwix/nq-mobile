import React from "react";

import { ClipMiniPip } from "../components/ClipMiniPip";
import type { MeetingCaptureVideoOverlaysProps } from "./MeetingCaptureVideoOverlays";

type MeetingVideoOverlaysProps = MeetingCaptureVideoOverlaysProps & {
  activeClipUri: string | null;
  clipSyncIsPlaying: boolean;
};

/** Chrome-only overlays that stay outside the recording capture surface. */
export function MeetingVideoOverlays(p: MeetingVideoOverlaysProps) {
  if (p.inLiveFocus && p.inClipMode && p.activeClipUri) {
    return (
      <ClipMiniPip
        uri={p.activeClipUri}
        label="Videos"
        isPlaying={p.clipSyncIsPlaying}
        bottomOffset={p.pipReservedBottom}
        onPress={() => {
          if (p.isTrainer) p.meetingLayout.clearFocus();
        }}
      />
    );
  }

  return null;
}

export { MeetingCaptureVideoOverlays } from "./MeetingCaptureVideoOverlays";
