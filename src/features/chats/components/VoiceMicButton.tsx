import React, { useCallback, useEffect, useMemo, useRef } from "react";
import { Animated, PanResponder, StyleSheet, View } from "react-native";
import { Icon } from "@/components/ui";
import { haptics } from "../../../lib/haptics";
import { useThemeColors } from "../../../theme";
import type { useVoiceNoteRecorder } from "../hooks/useVoiceNoteRecorder";

export type VoiceMode = "idle" | "holding" | "locked";

/** Drag left this far (px) to cancel, up this far to lock. */
export const VOICE_CANCEL_DX = 90;
export const VOICE_LOCK_DY = 70;
/** A press shorter than this is a tap: start recording and lock it (no need to hold). */
const TAP_MS = 350;

type Recorder = Pick<ReturnType<typeof useVoiceNoteRecorder>, "start" | "stop" | "cancel" | "stateRef">;

type Props = {
  recorder: Recorder;
  mode: VoiceMode;
  setMode: (mode: VoiceMode) => void;
  /** 0..1, how far the finger has slid toward "cancel" / "lock" — drives the overlay visuals. */
  cancelProgress: Animated.Value;
  lockProgress: Animated.Value;
  disabled?: boolean;
  accessibilityLabel: string;
};

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/**
 * Mic button with WhatsApp-style gestures: hold to record and release to send, slide left to
 * cancel, slide up to lock hands-free. A quick tap starts a locked recording (the previous
 * tap-to-record behaviour). Stays mounted while recording so the touch keeps tracking.
 */
export function VoiceMicButton({
  recorder,
  mode,
  setMode,
  cancelProgress,
  lockProgress,
  disabled,
  accessibilityLabel,
}: Props) {
  const c = useThemeColors();
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const disabledRef = useRef(!!disabled);
  disabledRef.current = !!disabled;
  const recorderRef = useRef(recorder);
  recorderRef.current = recorder;

  const grantedAtRef = useRef(0);
  const startPromiseRef = useRef<Promise<void> | null>(null);
  const cancelArmedRef = useRef(false);
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.spring(scale, {
      toValue: mode === "holding" ? 1.5 : 1,
      useNativeDriver: true,
      friction: 6,
    }).start();
  }, [mode, scale]);

  const resetProgress = useCallback(() => {
    cancelProgress.setValue(0);
    lockProgress.setValue(0);
    cancelArmedRef.current = false;
  }, [cancelProgress, lockProgress]);

  const begin = useCallback(() => {
    if (disabledRef.current || recorderRef.current.stateRef.current !== "idle") return;
    grantedAtRef.current = Date.now();
    resetProgress();
    setMode("holding");
    startPromiseRef.current = recorderRef.current.start();
  }, [resetProgress, setMode]);

  const settle = useCallback(
    async (decision: "send" | "cancel" | "lock") => {
      // The recorder may still be asking for permission / preparing — wait for it.
      await startPromiseRef.current;
      startPromiseRef.current = null;
      const rec = recorderRef.current;
      if (rec.stateRef.current !== "recording") {
        // Permission denied or failed to start; the hook already delivered the error.
        setMode("idle");
        return;
      }
      if (decision === "lock") {
        setMode("locked");
      } else if (decision === "cancel") {
        setMode("idle");
        await rec.cancel();
      } else {
        setMode("idle");
        await rec.stop();
      }
    },
    [setMode]
  );

  const move = useCallback(
    (dx: number, dy: number) => {
      if (modeRef.current !== "holding") return;
      cancelProgress.setValue(clamp01(-dx / VOICE_CANCEL_DX));
      lockProgress.setValue(clamp01(-dy / VOICE_LOCK_DY));
      const armed = -dx >= VOICE_CANCEL_DX;
      if (armed !== cancelArmedRef.current) {
        cancelArmedRef.current = armed;
        if (armed) haptics.warning();
      }
      if (-dy >= VOICE_LOCK_DY) {
        haptics.impact();
        resetProgress();
        void settle("lock");
      }
    },
    [cancelProgress, lockProgress, resetProgress, settle]
  );

  const end = useCallback(
    (dx: number, terminated: boolean) => {
      if (modeRef.current !== "holding") return; // already locked / idle
      const heldMs = Date.now() - grantedAtRef.current;
      const armedCancel = -dx >= VOICE_CANCEL_DX;
      resetProgress();
      if (terminated) void settle("lock"); // never silently lose a recording to a gesture steal
      else if (armedCancel) void settle("cancel");
      else if (heldMs < TAP_MS) void settle("lock");
      else void settle("send");
    },
    [resetProgress, settle]
  );

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !disabledRef.current,
        onMoveShouldSetPanResponder: () => false,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => begin(),
        onPanResponderMove: (_e, g) => move(g.dx, g.dy),
        onPanResponderRelease: (_e, g) => end(g.dx, false),
        onPanResponderTerminate: (_e, g) => end(g.dx, true),
      }),
    [begin, move, end]
  );

  const lockOpacity = lockProgress.interpolate({ inputRange: [0, 1], outputRange: [1, 0.4] });
  const lockTranslate = lockProgress.interpolate({ inputRange: [0, 1], outputRange: [0, -24] });

  return (
    <View style={styles.wrap}>
      {mode === "holding" ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.lockHint,
            { backgroundColor: c.surfaceElevated, borderColor: c.border, opacity: lockOpacity, transform: [{ translateY: lockTranslate }] },
          ]}
        >
          <Icon name="lock-closed-outline" size={16} color={c.textMuted} />
          <Icon name="chevron-up" size={14} color={c.textMuted} />
        </Animated.View>
      ) : null}
      <Animated.View
        {...pan.panHandlers}
        accessible
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityActions={[{ name: "activate" }]}
        onAccessibilityAction={() => {
          begin();
          void settle("lock");
        }}
        style={[
          styles.btn,
          mode === "holding" && { backgroundColor: c.brandNavy },
          { transform: [{ scale }] },
        ]}
      >
        <Icon
          name="mic-outline"
          size={mode === "holding" ? 22 : 26}
          color={mode === "holding" ? c.brandTextOn : c.brandNavy}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: 44, height: 44, alignItems: "center", justifyContent: "center", zIndex: 5 },
  btn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  lockHint: {
    position: "absolute",
    bottom: 64,
    width: 36,
    height: 56,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
});
