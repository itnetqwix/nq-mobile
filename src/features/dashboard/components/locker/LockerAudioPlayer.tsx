import { Ionicons } from "@expo/vector-icons";
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from "expo-audio";
import React, { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { colors, space } from "../../../../theme";

type Props = {
  uri: string;
  title?: string;
};

function formatSec(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function LockerAudioPlayer({ uri, title }: Props) {
  const player = useAudioPlayer(uri ? { uri } : null);
  const status = useAudioPlayerStatus(player);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    void setAudioModeAsync({
      allowsRecording: false,
      playsInSilentMode: true,
    });
  }, []);

  useEffect(() => {
    if (status.didJustFinish) {
      void player.seekTo(0);
    }
  }, [status.didJustFinish, player]);

  const toggle = useCallback(async () => {
    if (status.playing) {
      player.pause();
      return;
    }
    setLoading(true);
    try {
      if (status.didJustFinish || status.currentTime >= status.duration) {
        await player.seekTo(0);
      }
      player.play();
    } catch {
      Alert.alert("Playback error", "Could not play this recording.");
    } finally {
      setLoading(false);
    }
  }, [player, status.currentTime, status.didJustFinish, status.duration, status.playing]);

  const pos = status.currentTime ?? 0;
  const dur = status.duration ?? 0;
  const progress = dur > 0 ? Math.min(1, pos / dur) : 0;
  const playing = status.playing;

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => void toggle()}
        style={styles.playBtn}
        disabled={loading}
        accessibilityRole="button"
        accessibilityLabel={playing ? "Pause recording" : "Play recording"}
      >
        <Ionicons
          name={loading ? "hourglass-outline" : playing ? "pause" : "play"}
          size={28}
          color="#fff"
        />
      </Pressable>
      <View style={styles.meta}>
        <Text style={styles.title} numberOfLines={1}>
          {title ?? "Session recording"}
        </Text>
        <View style={styles.barTrack}>
          <View style={[styles.barFill, { width: `${progress * 100}%` }]} />
        </View>
        <Text style={styles.time}>
          {formatSec(pos)}
          {dur > 0 ? ` / ${formatSec(dur)}` : ""}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.xl,
  },
  playBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.brandNavy,
    alignItems: "center",
    justifyContent: "center",
  },
  meta: { flex: 1, gap: 6 },
  title: { color: "#fff", fontSize: 16, fontWeight: "600" },
  barTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.25)",
    overflow: "hidden",
  },
  barFill: { height: "100%", backgroundColor: colors.brandAccent },
  time: { color: "rgba(255,255,255,0.7)", fontSize: 12 },
});
