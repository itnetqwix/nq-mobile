/**
 * Compact bottom-bar controls for native portrait calls (monochrome theme).
 */

import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { haptics, type HapticKind } from "../../../lib/haptics";
import { useCall } from "../CallContext";
import { leaveLessonHangupLabel } from "../lessonExitCopy";
import { meetingTheme } from "../meetingTheme";
import { ACTION_BAR_HEIGHT } from "../useMeetingChromeInsets";
import { Icon } from "@/components/ui";
import { LockGlyph } from "./LockGlyph";

/** Local mic/camera when outside CallProvider (e.g. Practice Studio). */
export type ActionButtonsMediaOverride = {
  micEnabled: boolean;
  cameraEnabled: boolean;
  toggleMute: () => void;
  toggleCamera: () => void;
  switchCamera?: () => void;
};

type Props = {
  onOpenClipPicker?: () => void;
  isTrainer?: boolean;
  inClipMode?: boolean;
  onExitClipMode?: () => void;
  /** Trainer: lock two clips for synced scrub/play (bottom-bar lock control). */
  onToggleClipLock?: () => void;
  clipLockActive?: boolean;
  annotationArmed?: boolean;
  onToggleDrawing?: () => void;
  /** Trainer: capture lesson screenshot (clip stage or live video). */
  onScreenshot?: () => void;
  screenshotCapturing?: boolean;
  onEndCall?: () => void;
  bottomInset?: number;
  audioRouteLabel?: string;
  onToggleAudioRoute?: () => void;
  /** Trainer-only: expand/collapse synced live-camera strip during clip review. */
  onToggleCameraStrip?: () => void;
  cameraStripCollapsed?: boolean;
  /** Trainer: stack (larger) vs compact PiP for live cameras over clips. */
  onToggleLiveCameraLayout?: () => void;
  liveCameraStacked?: boolean;
  /** Prefer over CallContext — practice / solo rehearsal. */
  mediaOverride?: ActionButtonsMediaOverride;
  /** Measured bar height (absolute layout — parent cannot measure this). */
  onLayoutHeight?: (height: number) => void;
};

const BTN = 38;
const BTN_END_H = 38;
const ICON = 18;

export function ActionButtons({
  onOpenClipPicker,
  isTrainer,
  inClipMode,
  onToggleClipLock,
  clipLockActive,
  annotationArmed,
  onToggleDrawing,
  onScreenshot,
  screenshotCapturing = false,
  onEndCall,
  bottomInset = 12,
  audioRouteLabel,
  onToggleAudioRoute,
  onToggleCameraStrip,
  cameraStripCollapsed = false,
  onToggleLiveCameraLayout,
  liveCameraStacked = false,
  mediaOverride,
  onLayoutHeight,
}: Props) {
  const call = useCall();
  const micEnabled = mediaOverride?.micEnabled ?? call.micEnabled;
  const cameraEnabled = mediaOverride?.cameraEnabled ?? call.cameraEnabled;
  const toggleMute = mediaOverride?.toggleMute ?? call.toggleMute;
  const toggleCamera = mediaOverride?.toggleCamera ?? call.toggleCamera;
  const switchCamera = mediaOverride?.switchCamera ?? call.switchCamera;
  const hangUp = onEndCall ?? call.endCall;

  return (
    <View
      style={[styles.bar, { bottom: bottomInset }]}
      pointerEvents="box-none"
      onLayout={(e) => {
        const h = e.nativeEvent.layout.height;
        if (h > 0) onLayoutHeight?.(h);
      }}
    >
      {/* ponytail: one horizontal row keeps the action bar usable on narrow phones. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        bounces={false}
        contentContainerStyle={styles.row}
        style={styles.rowScroll}
      >
        <RoundButton
          onPress={toggleMute}
          accessibilityLabel={micEnabled ? "Mute microphone" : "Unmute microphone"}
          danger={!micEnabled}
          haptic="select"
        >
          <Icon
            name={micEnabled ? "mic" : "mic-off"}
            size={ICON}
            color={micEnabled ? meetingTheme.chromeIcon : meetingTheme.white}
          />
        </RoundButton>

        <RoundButton
          onPress={toggleCamera}
          accessibilityLabel={cameraEnabled ? "Turn camera off" : "Turn camera on"}
          danger={!cameraEnabled}
          haptic="select"
        >
          <Icon
            name={cameraEnabled ? "videocam" : "videocam-off"}
            size={ICON}
            color={cameraEnabled ? meetingTheme.chromeIcon : meetingTheme.white}
          />
        </RoundButton>

        <RoundButton onPress={switchCamera} accessibilityLabel="Switch camera" haptic="select">
          <Icon name="camera-reverse-outline" size={ICON} color={meetingTheme.chromeIcon} />
        </RoundButton>

        {onToggleAudioRoute ? (
          <RoundButton
            onPress={onToggleAudioRoute}
            accessibilityLabel={`Audio route ${audioRouteLabel ?? "Auto"}`}
            haptic="tap"
          >
            <Icon name="volume-high-outline" size={ICON} color={meetingTheme.chromeIcon} />
          </RoundButton>
        ) : null}

        {inClipMode && onToggleCameraStrip ? (
          <RoundButton
            onPress={onToggleCameraStrip}
            accessibilityLabel={
              cameraStripCollapsed ? "Show live cameras" : "Hide live cameras"
            }
            active={!cameraStripCollapsed}
            haptic="select"
          >
            {/* Eye icons — distinct from camera on/off (videocam) and clip pause. */}
            <Icon
              name={cameraStripCollapsed ? "eye-outline" : "eye-off-outline"}
              size={ICON}
              color={!cameraStripCollapsed ? meetingTheme.chromeActiveIcon : meetingTheme.chromeIcon}
            />
          </RoundButton>
        ) : null}

        {isTrainer && inClipMode && onToggleLiveCameraLayout && !cameraStripCollapsed ? (
          <RoundButton
            onPress={onToggleLiveCameraLayout}
            accessibilityLabel={
              liveCameraStacked
                ? "Switch live cameras to picture-in-picture"
                : "Show live cameras side by side"
            }
            active={liveCameraStacked}
            haptic="select"
          >
            <Icon
              name={liveCameraStacked ? "grid-outline" : "scan-outline"}
              size={ICON}
              color={liveCameraStacked ? meetingTheme.chromeActiveIcon : meetingTheme.chromeIcon}
            />
          </RoundButton>
        ) : null}

        {isTrainer && onToggleClipLock ? (
          <RoundButton
            onPress={onToggleClipLock}
            accessibilityLabel={
              clipLockActive ? "Unlock clip timelines" : "Lock clip timelines"
            }
            active={!!clipLockActive}
            haptic="select"
          >
            <LockGlyph
              locked={!!clipLockActive}
              size={ICON}
              color={clipLockActive ? meetingTheme.chromeActiveIcon : meetingTheme.chromeIcon}
            />
          </RoundButton>
        ) : null}

        {/* Web parity: clapperboard stays available in clip mode to replace videos
            (no X that drops back to full live before picking again). */}
        {onOpenClipPicker ? (
          <RoundButton
            onPress={onOpenClipPicker}
            accessibilityLabel={
              isTrainer ? "Open clip library" : "Share clips with coach"
            }
            active={!!inClipMode}
            haptic="tap"
          >
            <Icon
              name="clapperboard"
              size={ICON}
              color={inClipMode ? meetingTheme.chromeActiveIcon : meetingTheme.chromeIcon}
            />
          </RoundButton>
        ) : null}

        {isTrainer && onToggleDrawing ? (
          <RoundButton
            onPress={onToggleDrawing}
            accessibilityLabel="Annotate on screen"
            active={annotationArmed}
            haptic="impact"
          >
            <Icon
              name="draw"
              size={ICON}
              color={annotationArmed ? meetingTheme.chromeActiveIcon : meetingTheme.chromeIcon}
            />
          </RoundButton>
        ) : null}

        {isTrainer && onScreenshot ? (
          <RoundButton
            onPress={onScreenshot}
            accessibilityLabel="Screenshot"
            disabled={screenshotCapturing}
            haptic="tap"
          >
            <Icon
              name="camera-outline"
              size={ICON}
              color={screenshotCapturing ? meetingTheme.chromeIconMuted : meetingTheme.chromeIcon}
            />
          </RoundButton>
        ) : null}

        <RoundButton
          onPress={hangUp}
          accessibilityLabel={leaveLessonHangupLabel(!!isTrainer)}
          danger
          wide
          haptic="warning"
        >
          <Text style={styles.endLabel}>{leaveLessonHangupLabel(!!isTrainer)}</Text>
        </RoundButton>
      </ScrollView>
    </View>
  );
}

function RoundButton({
  children,
  onPress,
  accessibilityLabel,
  danger,
  wide,
  active,
  disabled,
  haptic = "tap",
}: {
  children: React.ReactNode;
  onPress: () => void;
  accessibilityLabel: string;
  danger?: boolean;
  wide?: boolean;
  active?: boolean;
  disabled?: boolean;
  haptic?: HapticKind;
}) {
  const handlePress = () => {
    if (!disabled && haptic !== "none") {
      haptics[haptic]();
    }
    onPress();
  };

  return (
    <Pressable
      onPress={handlePress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.btn,
        wide && styles.btnWide,
        danger ? styles.btnDanger : styles.btnDefault,
        active && styles.btnActive,
        disabled && styles.btnDisabled,
        pressed && !disabled && { opacity: 0.82 },
      ]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    zIndex: 38,
    alignItems: "center",
  },
  rowScroll: {
    maxWidth: "96%",
    flexGrow: 0,
  },
  row: {
    flexDirection: "row",
    flexWrap: "nowrap",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
    paddingVertical: 4,
    gap: 6,
    borderRadius: 999,
    backgroundColor: meetingTheme.chromeBg,
    borderWidth: 1,
    borderColor: meetingTheme.chromeBorder,
    minHeight: ACTION_BAR_HEIGHT,
  },
  btn: {
    width: BTN,
    height: BTN,
    borderRadius: BTN / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: meetingTheme.chromeBtnBg,
    borderWidth: 1,
    borderColor: meetingTheme.chromeBorder,
  },
  btnWide: {
    width: "auto",
    minWidth: 54,
    height: BTN_END_H,
    paddingHorizontal: 8,
    borderRadius: BTN_END_H / 2,
    backgroundColor: meetingTheme.danger,
    borderColor: meetingTheme.danger,
  },
  endLabel: {
    color: meetingTheme.white,
    fontSize: 11,
    fontWeight: "700",
  },
  btnDefault: {},
  btnDanger: {
    backgroundColor: meetingTheme.danger,
    borderColor: meetingTheme.danger,
  },
  btnActive: {
    backgroundColor: meetingTheme.chromeActiveBg,
    borderColor: meetingTheme.chromeActiveBg,
  },
  btnDisabled: {
    opacity: 0.45,
  },
});
