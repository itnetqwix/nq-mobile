import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { meetingTheme } from "../meetingTheme";
import type { ClipLayoutMode } from "../useClipSync";
import { Icon, type IconName } from "@/components/ui";
import { LockGlyph } from "./LockGlyph";

/** @deprecated Unused — clip controls live on `TimeRemaining` and `ActionButtons`. */

type Props = {
  layoutMode: ClipLayoutMode;
  lockMode: boolean;
  drawingEnabled: boolean;
  hasClip: boolean;
  dualClip: boolean;
  onToggleFullscreen: () => void;
  onToggleStacked: () => void;
  onToggleLock: () => void;
  onToggleDrawing: () => void;
  onClearDrawing: () => void;
  bottomOffset: number;
};

export function MeetingClipToolbar({
  layoutMode,
  lockMode,
  drawingEnabled,
  hasClip,
  dualClip,
  onToggleFullscreen,
  onToggleStacked,
  onToggleLock,
  onToggleDrawing,
  onClearDrawing,
  bottomOffset,
}: Props) {
  if (!hasClip) return null;

  return (
    <View style={[styles.row, { bottom: bottomOffset }]} pointerEvents="box-none">
      <ToolbarChip
        icon={layoutMode === "clipFullscreen" ? "contract-outline" : "expand-outline"}
        label={layoutMode === "clipFullscreen" ? "Exit full" : "Full clip"}
        onPress={onToggleFullscreen}
      />
      {dualClip ? (
        <ToolbarChip
          icon="albums-outline"
          label={layoutMode === "stacked" ? "Single" : "Stack"}
          active={layoutMode === "stacked"}
          onPress={onToggleStacked}
        />
      ) : null}
      <ToolbarChip
        glyph={<LockGlyph locked={lockMode} size={16} color={meetingTheme.white} />}
        label="Lock"
        active={lockMode}
        onPress={onToggleLock}
        disabled={!dualClip}
      />
      <ToolbarChip
        icon="brush-outline"
        label={drawingEnabled ? "Draw on" : "Draw"}
        active={drawingEnabled}
        onPress={onToggleDrawing}
      />
      {drawingEnabled ? (
        <ToolbarChip icon="trash-outline" label="Clear" onPress={onClearDrawing} />
      ) : null}
    </View>
  );
}

function ToolbarChip({
  icon,
  glyph,
  label,
  active,
  disabled,
  onPress,
}: {
  icon?: IconName;
  glyph?: React.ReactNode;
  label: string;
  active?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={[styles.chip, active && styles.chipActive, disabled && styles.chipDisabled]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
    >
      {glyph ?? (icon ? <Icon name={icon} size={16} color={meetingTheme.white} /> : null)}
      <Text style={styles.chipText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    position: "absolute",
    left: 12,
    right: 12,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    zIndex: 22,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: meetingTheme.scrim,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  chipActive: {
    backgroundColor: meetingTheme.chipNavyBgActive,
  },
  chipDisabled: {
    opacity: 0.45,
  },
  chipText: {
    color: meetingTheme.white,
    fontSize: 11,
    fontWeight: "700",
  },
});
