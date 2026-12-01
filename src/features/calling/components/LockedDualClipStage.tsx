/**
 * Locked dual-clip stage — two stacked players, one shared timeline (web parity).
 */

import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/ui";
import { ClipPlaybackControls } from "./ClipPlaybackControls";
import { ClipPlayer } from "./ClipPlayer";
import { ClipZoomControls } from "./ClipZoomControls";
import type { ClipPlayerPaneProps } from "./UnlockedDualClipStage";
import { meetingTheme } from "../meetingTheme";

type Props = {
  uris: [string, string];
  makePaneProps: (paneIndex: 0 | 1) => ClipPlayerPaneProps;
  isTrainer: boolean;
  isPlaying: boolean;
  progressSeconds: number;
  durationSeconds: number;
  onTogglePlay: () => void;
  onSeek: (seconds: number, commit?: boolean) => void;
  onPaneLayout?: (
    paneIndex: 0 | 1,
    layout: { x: number; y: number; width: number; height: number }
  ) => void;
  capturing?: boolean;
  /** Expanded ("big screen") pane — shared clipFocusIndex, synced over socket. */
  focusPaneIndex?: 0 | 1 | null;
  /** Trainer: expand / collapse a pane (web double-click parity). */
  onToggleExpand?: (paneIndex: 0 | 1) => void;
  /** Pane currently receiving annotations — outlined while drawing. */
  annotatingPaneIndex?: 0 | 1 | null;
  /** Locked playback — shared timeline scrubs both panes via lockProgresses. */
  seekEnabled?: boolean;
  paneLabels?: [string, string];
  clipsInteractive?: boolean;
  bufferedFraction?: number;
  /** Bump to remount both players (annotation open heals scrub chase bindings). */
  playerRemountKey?: number;
};

export function LockedDualClipStage({
  uris,
  makePaneProps,
  isTrainer,
  isPlaying,
  progressSeconds,
  durationSeconds,
  onTogglePlay,
  onSeek,
  onPaneLayout,
  capturing = false,
  focusPaneIndex = null,
  onToggleExpand,
  annotatingPaneIndex = null,
  seekEnabled = true,
  paneLabels,
  clipsInteractive = true,
  bufferedFraction,
  playerRemountKey = 0,
}: Props) {
  const singlePaneFocus = focusPaneIndex === 0 || focusPaneIndex === 1;

  return (
    <View style={styles.root}>
      <View style={styles.stack}>
        {([0, 1] as const).map((paneIndex) => {
          if (singlePaneFocus && focusPaneIndex !== paneIndex) return null;
          const paneProps = makePaneProps(paneIndex);
          const label = paneLabels?.[paneIndex];
          return (
            <View
              key={`${paneIndex}-r${playerRemountKey}`}
              style={[
                styles.pane,
                singlePaneFocus && styles.paneFocused,
                !singlePaneFocus &&
                  annotatingPaneIndex === paneIndex &&
                  styles.paneAnnotating,
              ]}
              onLayout={(e) => {
                const { x, y, width, height } = e.nativeEvent.layout;
                onPaneLayout?.(paneIndex, { x, y, width, height });
              }}
            >
              {singlePaneFocus && label ? (
                <View style={styles.paneBadge} pointerEvents="none">
                  <Text style={styles.paneBadgeText}>{label}</Text>
                </View>
              ) : null}
              <ClipPlayer uri={uris[paneIndex]} {...paneProps} />
              {!capturing &&
              paneProps.showZoomControls &&
              paneProps.onZoomIn &&
              paneProps.onZoomOut ? (
                <ClipZoomControls
                  onZoomIn={paneProps.onZoomIn}
                  onZoomOut={paneProps.onZoomOut}
                />
              ) : null}
              {!capturing && isTrainer && onToggleExpand ? (
                <Pressable
                  style={({ pressed }) => [
                    styles.expandBtn,
                    focusPaneIndex === paneIndex && styles.expandBtnActive,
                    pressed && { opacity: 0.85 },
                  ]}
                  hitSlop={8}
                  onPress={() => onToggleExpand(paneIndex)}
                  accessibilityRole="button"
                  accessibilityLabel={
                    focusPaneIndex === paneIndex ? "Exit expanded clip" : "Expand clip"
                  }
                >
                  <Icon
                    name={focusPaneIndex === paneIndex ? "contract-outline" : "expand-outline"}
                    size={16}
                    color={
                      focusPaneIndex === paneIndex
                        ? meetingTheme.onPrimary
                        : meetingTheme.white
                    }
                  />
                </Pressable>
              ) : null}
            </View>
          );
        })}
      </View>
      {!capturing ? (
        <View style={styles.controlsFooter}>
          <ClipPlaybackControls
            variant="inline"
            size="slim"
            readOnly={!isTrainer}
            isPlaying={isPlaying}
            onTogglePlay={onTogglePlay}
            progressSeconds={progressSeconds}
            durationSeconds={durationSeconds}
            onSeek={onSeek}
            seekEnabled={isTrainer && seekEnabled && clipsInteractive}
            disabled={
              isTrainer
                ? !uris[0] || !uris[1] || !clipsInteractive
                : !uris[0] || !uris[1]
            }
            bufferedFraction={bufferedFraction}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: meetingTheme.clipStage,
  },
  stack: {
    flex: 1,
    flexDirection: "column",
    gap: 4,
  },
  pane: {
    flex: 1,
    overflow: "hidden",
    borderRadius: 8,
    minHeight: 140,
    backgroundColor: meetingTheme.clipStage,
    position: "relative",
  },
  paneFocused: {
    minHeight: 200,
  },
  paneAnnotating: {
    borderWidth: 2,
    borderColor: meetingTheme.annotationHighlight,
  },
  expandBtn: {
    position: "absolute",
    right: 8,
    bottom: 8,
    zIndex: 12,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: meetingTheme.pillBgCollapsed,
    alignItems: "center",
    justifyContent: "center",
  },
  expandBtnActive: {
    backgroundColor: meetingTheme.primary,
  },
  paneBadge: {
    position: "absolute",
    top: 8,
    left: 8,
    zIndex: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: meetingTheme.paneBadgeBg,
  },
  paneBadgeText: {
    color: meetingTheme.text,
    fontSize: 11,
    fontWeight: "700",
  },
  controlsFooter: {
    height: 48,
    width: "100%",
    backgroundColor: "transparent",
    paddingTop: 0,
    paddingBottom: 0,
    paddingHorizontal: 0,
    borderTopWidth: 0,
  },
});
