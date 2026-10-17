import { useEffect } from "react";
import {
  setLessonCaptureSecureDesired,
  subscribeScreenCaptureChanged,
} from "netqwix-meeting-native";

/**
 * Same Android FLAG_SECURE / iOS isCaptured pattern already proven in
 * MeetingSurface.tsx, extracted for screens outside the live lesson (clip
 * playback). Any future local export/share feature on these screens must
 * wrap its capture with `withLessonCaptureInsecure`/`acquireLessonCaptureInsecureHold`
 * (from "netqwix-meeting-native"), mirroring useInstantLessonRecording.ts,
 * so it isn't mistaken for a third-party recorder.
 */
export function useScreenCaptureSecure(
  enabled: boolean,
  onCaptureDetected?: (captured: boolean) => void
) {
  useEffect(() => {
    if (!enabled) return;
    setLessonCaptureSecureDesired(true);
    const unsubscribe = subscribeScreenCaptureChanged((captured) => {
      onCaptureDetected?.(captured);
    });
    return () => {
      setLessonCaptureSecureDesired(false);
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);
}
