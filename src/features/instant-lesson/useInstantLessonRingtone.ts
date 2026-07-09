/**
 * Loops bundled caller-tune (dual-tone ring-ring) for incoming instant-lesson requests.
 */

import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
} from "expo-audio";
import { useCallback, useEffect, useRef } from "react";

const RING_SOURCE = require("../../../assets/sounds/instant_lesson_ring.wav");

export function useInstantLessonRingtone() {
  const playerRef = useRef<AudioPlayer | null>(null);
  const ringingRef = useRef(false);

  useEffect(() => {
    return () => {
      ringingRef.current = false;
      const player = playerRef.current;
      playerRef.current = null;
      if (player) {
        try {
          player.pause();
          player.remove();
        } catch {
          /* ignore */
        }
      }
    };
  }, []);

  const stopRinging = useCallback(async () => {
    ringingRef.current = false;
    const player = playerRef.current;
    playerRef.current = null;
    if (!player) return;
    try {
      player.pause();
      player.remove();
    } catch {
      /* ignore */
    }
  }, []);

  const startRinging = useCallback(async () => {
    if (ringingRef.current) return;
    ringingRef.current = true;
    try {
      await stopRinging();
      ringingRef.current = true;
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
        shouldPlayInBackground: false,
      });
      const player = createAudioPlayer(RING_SOURCE);
      player.loop = true;
      player.volume = 0.72;
      if (!ringingRef.current) {
        player.remove();
        return;
      }
      playerRef.current = player;
      player.play();
    } catch {
      ringingRef.current = false;
    }
  }, [stopRinging]);

  return { startRinging, stopRinging };
}
