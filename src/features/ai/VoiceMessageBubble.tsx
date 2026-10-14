import { createAudioPlayer, setAudioModeAsync, type AudioPlayer, type AudioStatus } from "expo-audio";
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { typography, useThemeColors, useThemedStyles } from "../../theme";
import { voiceClipExists } from "./aiVoiceFiles";
import { WAVEFORM_BARS, decodeWaveform, formatVoiceDuration } from "./voiceWaveform";

export type VoiceBubbleMessage = {
  audio?: { uri: string; durationMs: number; wf: string };
  /** Transcript once available. */
  content: string;
  transcriptStatus?: "pending" | "done" | "failed";
};

type Props = {
  message: VoiceBubbleMessage;
  onRetry: () => void;
};

const BAR_MIN = 3;
const BAR_MAX = 26;

/** expo-audio's `AudioPlayer` extends a SharedObject whose `addListener` is missing from its published types. */
type PlayerWithEvents = {
  addListener(event: "playbackStatusUpdate", cb: (status: AudioStatus) => void): { remove: () => void };
};

/** Only one clip plays at a time; starting another pauses this one. */
let stopActiveClip: (() => void) | null = null;

/** User-side voice message: play/pause, waveform with progress, duration, then the transcript state. */
function VoiceMessageBubbleImpl({ message, onRetry }: Props) {
  const { t } = useAppTranslation();
  const colors = useThemeColors();
  const styles = useBubbleStyles();
  const audio = message.audio;
  const bars = useMemo(() => decodeWaveform(audio?.wf, WAVEFORM_BARS), [audio?.wf]);

  const playerRef = useRef<AudioPlayer | null>(null);
  const subRef = useRef<{ remove: () => void } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [missing, setMissing] = useState(!audio);
  const [expanded, setExpanded] = useState(false);

  /** Stable identity (it only touches refs and a state setter) so the module-level "active clip" check works. */
  const pauseSelf = useRef(() => {
    try {
      playerRef.current?.pause();
    } catch {
      /** Ignore. */
    }
    setPlaying(false);
  }).current;

  useEffect(
    () => () => {
      subRef.current?.remove();
      try {
        playerRef.current?.pause();
        playerRef.current?.remove();
      } catch {
        /** Player already released. */
      }
      playerRef.current = null;
      if (stopActiveClip === pauseSelf) stopActiveClip = null;
    },
    []
  );

  const toggle = useCallback(async () => {
    if (!audio) return;
    if (playing) {
      pauseSelf();
      return;
    }
    try {
      if (!playerRef.current) {
        if (!(await voiceClipExists(audio.uri))) {
          setMissing(true);
          return;
        }
        // After recording, iOS can still route to the earpiece; force normal speaker playback.
        await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
        const player = createAudioPlayer({ uri: audio.uri }, { updateInterval: 100 });
        subRef.current = (player as unknown as PlayerWithEvents).addListener("playbackStatusUpdate", (status) => {
          const total = status.duration > 0 ? status.duration : audio.durationMs / 1000;
          setProgress(total > 0 ? Math.min(1, status.currentTime / total) : 0);
          if (status.didJustFinish) {
            setPlaying(false);
            setProgress(0);
            void player.seekTo(0);
          }
        });
        playerRef.current = player;
      }
      stopActiveClip?.();
      stopActiveClip = pauseSelf;
      playerRef.current.play();
      setPlaying(true);
    } catch {
      setMissing(true);
      setPlaying(false);
    }
  }, [audio, playing]);

  const durationLabel = formatVoiceDuration(audio?.durationMs);
  const status = message.transcriptStatus;
  const transcript = message.content.trim();

  return (
    <View style={styles.wrap}>
      <View style={styles.playerRow}>
        <Pressable
          onPress={toggle}
          disabled={missing}
          hitSlop={8}
          style={[styles.playButton, missing && { opacity: 0.45 }]}
          accessibilityRole="button"
          accessibilityLabel={
            missing
              ? t("ai.voice.unavailable")
              : t(playing ? "ai.voice.pause" : "ai.voice.play", { duration: durationLabel })
          }
        >
          <Icon name={playing ? "pause" : "play"} size={18} color={colors.brand} />
        </Pressable>
        <View style={styles.wave} importantForAccessibility="no-hide-descendants">
          {bars.map((lv, i) => {
            const played = i / bars.length < progress;
            return (
              <View
                key={i}
                style={[
                  styles.bar,
                  {
                    height: BAR_MIN + lv * (BAR_MAX - BAR_MIN),
                    backgroundColor: colors.brandTextOn,
                    opacity: played ? 1 : 0.45,
                  },
                ]}
              />
            );
          })}
        </View>
        <Text style={[typography.caption, styles.duration]} maxFontSizeMultiplier={1.3}>
          {durationLabel}
        </Text>
      </View>

      {status === "pending" ? (
        <View style={styles.statusRow}>
          <ActivityIndicator size="small" color={colors.brandTextOn} />
          <Text style={[typography.caption, styles.statusText]}>{t("ai.voice.processing")}</Text>
        </View>
      ) : null}

      {status === "failed" ? (
        <Pressable
          onPress={onRetry}
          hitSlop={8}
          style={styles.statusRow}
          accessibilityRole="button"
          accessibilityLabel={t("ai.voice.retryA11y")}
        >
          <Icon name="refresh" size={14} color={colors.brandTextOn} />
          <Text style={[typography.caption, styles.statusText]}>{t("ai.voice.retry")}</Text>
        </Pressable>
      ) : null}

      {status === "done" && transcript ? (
        <Pressable
          onPress={() => setExpanded((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={t(expanded ? "ai.voice.hideTranscript" : "ai.voice.showTranscript")}
          style={styles.transcript}
        >
          <Text style={[typography.bodyMd, styles.transcriptText]} numberOfLines={expanded ? undefined : 3}>
            {transcript}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export const VoiceMessageBubble = memo(VoiceMessageBubbleImpl);

function useBubbleStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      wrap: { minWidth: 230 },
      playerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
      playButton: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.brandTextOn,
      },
      wave: {
        flex: 1,
        height: BAR_MAX,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
      },
      bar: { width: 3, borderRadius: 2 },
      duration: { color: palette.brandTextOn, opacity: 0.85, minWidth: 30, textAlign: "right" },
      statusRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 },
      statusText: { color: palette.brandTextOn, opacity: 0.9 },
      transcript: {
        marginTop: 8,
        paddingTop: 8,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: `${palette.brandTextOn}59`,
      },
      transcriptText: { color: palette.brandTextOn },
    })
  );
}
