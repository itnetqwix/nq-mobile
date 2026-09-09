/**
 * Locked dual-clip stage — two stacked players, one shared timeline (web parity).
 */

import React from "react";
import { StyleSheet, Text, View } from "react-native";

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
  /** When set, show only this pane at full height (annotation / focus mode). */
  focusPaneIndex?: 0 | 1 | null;
  /** Hide shared timeline while annotating so controls do not overlap. */
  hideTimeline?: boolean;
  /** Locked playback — shared timeline scrubs both panes via lockProgresses. */
  seekEnabled?: boolean;
  paneLabels?: [string, string];
  clipsInteractive?: boolean;
  bufferedFraction?: number;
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
  hideTimeline = false,
  seekEnabled = true,
  paneLabels,
  clipsInteractive = true,
  bufferedFraction,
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
              key={paneIndex}
              style={[styles.pane, singlePaneFocus && styles.paneFocused]}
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
            </View>
          );
        })}
      </View>
      {!capturing && !hideTimeline ? (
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
    backgroundColor: "transparent",
    paddingTop: 0,
    paddingBottom: 0,
    paddingHorizontal: 0,
    borderTopWidth: 0,
  },
});
