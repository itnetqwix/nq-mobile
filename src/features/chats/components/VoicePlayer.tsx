import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import React, { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useThemeColors } from "../../../theme";
import { formatDuration } from "../lib/chatFormat";

/** Inline voice-note player used by chat bubbles. */
export function VoicePlayer({ uri, isMine }: { uri: string; isMine: boolean }) {
  const themeColors = useThemeColors();
  const { t } = useAppTranslation();
  const [player, setPlayer] = useState<AudioPlayer | null>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(0);

  useEffect(() => {
    return () => {
      if (!player) return;
      try {
        player.pause();
        player.remove();
      } catch {
        /* ignore */
      }
    };
  }, [player]);

  const toggle = useCallback(async () => {
    if (playing && player) {
      player.pause();
      setPlaying(false);
      return;
    }
    if (player) {
      player.play();
      setPlaying(true);
      return;
    }
    try {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      const p = createAudioPlayer({ uri });
      p.addListener("playbackStatusUpdate", (st) => {
        setPos((st.currentTime ?? 0) * 1000);
        setDur((st.duration ?? 0) * 1000);
        setPlaying(!!st.playing);
        if (st.didJustFinish) {
          setPlaying(false);
          void p.seekTo(0);
        }
      });
      setPlayer(p);
      p.play();
      setPlaying(true);
    } catch {
      Alert.alert(t("common.error"), t("chats.room.alerts.couldNotPlayAudio"));
    }
  }, [uri, player, playing, t]);

  const progress = dur > 0 ? pos / dur : 0;
  const fg = isMine ? themeColors.chatBubbleOutgoingText : themeColors.primary;
  const barBg = isMine ? "rgba(30, 58, 90, 0.12)" : themeColors.borderSubtle;
  const barFill = isMine ? themeColors.primary : themeColors.primary;
  const timeFg = themeColors.textMuted;

  return (
    <Pressable onPress={toggle} style={voiceStyles.row}>
      <Icon name={playing ? "pause" : "play"} size={22} color={fg} />
      <View style={[voiceStyles.bar, { backgroundColor: barBg }]}>
        <View style={[voiceStyles.fill, { flex: progress, backgroundColor: barFill }]} />
        <View style={{ flex: 1 - progress }} />
      </View>
      <Text style={[voiceStyles.time, { color: timeFg }]}>{formatDuration(playing ? pos : dur)}</Text>
    </Pressable>
  );
}

const voiceStyles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8, minWidth: 180 },
  bar: { flex: 1, height: 4, borderRadius: 2, flexDirection: "row", overflow: "hidden" },
  fill: {},
  time: { fontSize: 11, minWidth: 36, textAlign: "right" },
});
