import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useThemeColors } from "../../../theme";
import { claimVoicePlayback, releaseVoicePlayback } from "../lib/voicePlaybackManager";
import {
  VOICE_WAVEFORM_BARS,
  formatVoiceDuration,
  placeholderWaveform,
  waveformFromMeta,
} from "../lib/voiceWaveform";

const WAVE_WIDTH = 150;
const WAVE_HEIGHT = 28;
const SPEEDS = [1, 1.5, 2] as const;
const SEEK_STEP_MS = 5000;

type Props = {
  uri: string;
  isMine: boolean;
  /** Message meta: `durationMs` and `waveform` let the note render fully before it is played. */
  meta?: Record<string, unknown> | null;
};

/** expo-audio's `AudioPlayer` extends a SharedObject whose `addListener` is missing from its types. */
type PlayerWithEvents = {
  addListener(
    event: "playbackStatusUpdate",
    cb: (status: { currentTime?: number; duration?: number; playing?: boolean; didJustFinish?: boolean }) => void
  ): { remove: () => void };
};

/**
 * Chat voice note: play/pause, waveform with progress, drag-to-seek, 1x/1.5x/2x speed.
 * One note plays at a time (see `voicePlaybackManager`). The player is created lazily and
 * released whenever `uri` changes, so list-cell recycling can't play the wrong audio.
 */
export const VoicePlayer = React.memo(function VoicePlayer({ uri, isMine, meta }: Props) {
  const c = useThemeColors();
  const { t } = useAppTranslation();
  const metaDurationMs = typeof meta?.durationMs === "number" ? meta.durationMs : 0;
  const bars = useMemo(
    () => waveformFromMeta(meta?.waveform) ?? placeholderWaveform(uri),
    [meta?.waveform, uri]
  );

  const playerRef = useRef<AudioPlayer | null>(null);
  const subRef = useRef<{ remove: () => void } | null>(null);
  const speedRef = useRef<number>(1);
  const [playing, setPlaying] = useState(false);
  const [posMs, setPosMs] = useState(0);
  const [durMs, setDurMs] = useState(metaDurationMs);
  const [speed, setSpeed] = useState<number>(1);
  const [failed, setFailed] = useState(false);
  const [scrub, setScrub] = useState<number | null>(null);
  const durRef = useRef(durMs);
  durRef.current = durMs;
  const playerId = useRef(`vp-${Math.random().toString(36).slice(2)}`).current;

  const pauseSelf = useCallback(() => {
    try {
      playerRef.current?.pause();
    } catch {
      /* released */
    }
    setPlaying(false);
  }, []);

  const release = useCallback(() => {
    subRef.current?.remove();
    subRef.current = null;
    const p = playerRef.current;
    playerRef.current = null;
    if (p) {
      try {
        p.pause();
        p.remove();
      } catch {
        /* already released */
      }
    }
    releaseVoicePlayback(playerId);
  }, [playerId]);

  // New uri (recycled cell) or unmount -> drop the old native player and reset UI state.
  useEffect(() => {
    setPlaying(false);
    setPosMs(0);
    setDurMs(metaDurationMs);
    setFailed(false);
    setScrub(null);
    return release;
  }, [uri, metaDurationMs, release]);

  const ensurePlayer = useCallback(async (): Promise<AudioPlayer> => {
    if (playerRef.current) return playerRef.current;
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    const p = createAudioPlayer({ uri });
    subRef.current = (p as unknown as PlayerWithEvents).addListener("playbackStatusUpdate", (st) => {
      if (typeof st.currentTime === "number") setPosMs(st.currentTime * 1000);
      if (typeof st.duration === "number" && st.duration > 0) setDurMs(st.duration * 1000);
      setPlaying(!!st.playing);
      if (st.didJustFinish) {
        setPlaying(false);
        setPosMs(0);
        void p.seekTo(0);
      }
    });
    try {
      p.setPlaybackRate(speedRef.current);
    } catch {
      /* default rate */
    }
    playerRef.current = p;
    return p;
  }, [uri]);

  const toggle = useCallback(async () => {
    if (playing) {
      pauseSelf();
      return;
    }
    try {
      setFailed(false);
      const p = await ensurePlayer();
      claimVoicePlayback(playerId, pauseSelf);
      p.play();
      setPlaying(true);
    } catch {
      release();
      setFailed(true);
    }
  }, [ensurePlayer, pauseSelf, playerId, playing, release]);

  const seekToMs = useCallback(
    async (ms: number) => {
      const total = durRef.current;
      const target = Math.max(0, total > 0 ? Math.min(total, ms) : ms);
      setPosMs(target);
      try {
        const p = await ensurePlayer();
        await p.seekTo(target / 1000);
      } catch {
        setFailed(true);
      }
    },
    [ensurePlayer]
  );

  const cycleSpeed = useCallback(() => {
    const next = SPEEDS[(SPEEDS.indexOf(speedRef.current as (typeof SPEEDS)[number]) + 1) % SPEEDS.length];
    speedRef.current = next;
    setSpeed(next);
    try {
      playerRef.current?.setPlaybackRate(next);
    } catch {
      /* applied on next play */
    }
  }, []);

  // Drag (or tap) on the waveform to seek.
  const scrubStateRef = useRef({ width: WAVE_WIDTH });
  const pan = useMemo(() => {
    const fracAt = (x: number) => Math.max(0, Math.min(1, x / scrubStateRef.current.width));
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => setScrub(fracAt(e.nativeEvent.locationX)),
      onPanResponderMove: (e) => setScrub(fracAt(e.nativeEvent.locationX)),
      onPanResponderRelease: (e) => {
        const frac = fracAt(e.nativeEvent.locationX);
        setScrub(null);
        void seekToMs(frac * durRef.current);
      },
      onPanResponderTerminate: () => setScrub(null),
    });
  }, [seekToMs]);

  const progress = scrub ?? (durMs > 0 ? Math.min(1, posMs / durMs) : 0);
  const shownMs = scrub != null ? scrub * durMs : playing || posMs > 0 ? posMs : durMs;
  const playedColor = isMine ? c.brandNavy : c.primary;
  const unplayedColor = isMine ? "rgba(30, 58, 90, 0.28)" : c.borderSubtle;
  const showSpeed = playing || posMs > 0 || speed !== 1;

  return (
    <View style={styles.row}>
      <Pressable
        onPress={toggle}
        hitSlop={8}
        style={[styles.playBtn, { backgroundColor: playedColor }]}
        accessibilityRole="button"
        accessibilityLabel={
          failed
            ? t("chats.room.voice.playFailedRetry", { defaultValue: "Couldn't play, tap to retry" })
            : playing
              ? t("chats.room.voice.pause", { defaultValue: "Pause voice message" })
              : t("chats.room.voice.play", {
                  defaultValue: "Play voice message, {{time}}",
                  time: formatVoiceDuration(durMs),
                })
        }
      >
        <Icon name={failed ? "refresh" : playing ? "pause" : "play"} size={18} color={c.brandTextOn} />
      </Pressable>

      <View
        {...pan.panHandlers}
        onLayout={(e) => {
          scrubStateRef.current.width = Math.max(1, e.nativeEvent.layout.width);
        }}
        style={styles.wave}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t("chats.room.voice.position", {
          defaultValue: "Voice message position {{pos}} of {{total}}",
          pos: formatVoiceDuration(posMs),
          total: formatVoiceDuration(durMs),
        })}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === "increment") void seekToMs(posMs + SEEK_STEP_MS);
          else if (e.nativeEvent.actionName === "decrement") void seekToMs(posMs - SEEK_STEP_MS);
        }}
      >
        {/* Bars ignore touches so locationX is relative to the track, not a single bar. */}
        <View pointerEvents="none" style={styles.waveInner}>
          {bars.slice(0, VOICE_WAVEFORM_BARS).map((lv, i) => {
            const barFrac = (i + 0.5) / bars.length;
            return (
              <View
                key={i}
                style={[
                  styles.bar,
                  {
                    height: Math.max(3, lv * WAVE_HEIGHT),
                    backgroundColor: barFrac <= progress ? playedColor : unplayedColor,
                  },
                ]}
              />
            );
          })}
        </View>
      </View>

      <View style={styles.meta}>
        <Text style={[styles.time, { color: c.textMuted }]} maxFontSizeMultiplier={1.3}>
          {failed ? t("chats.room.voice.error", { defaultValue: "Error" }) : formatVoiceDuration(shownMs)}
        </Text>
        {showSpeed ? (
          <Pressable
            onPress={cycleSpeed}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t("chats.room.voice.speed", {
              defaultValue: "Playback speed {{speed}}x",
              speed,
            })}
          >
            <Text style={[styles.speed, { color: playedColor }]}>{speed}x</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8, minWidth: 230 },
  playBtn: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  wave: { width: WAVE_WIDTH, height: WAVE_HEIGHT + 8, justifyContent: "center" },
  waveInner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  bar: { flex: 1, maxWidth: 3, marginHorizontal: 0.5, borderRadius: 2 },
  meta: { minWidth: 36, alignItems: "flex-end", gap: 2 },
  time: { fontSize: 11, fontVariant: ["tabular-nums"] },
  speed: { fontSize: 11, fontWeight: "700" },
});
