/**
 * Dual unlocked clips — each pane has video + timeline at bottom (web clip-player-frame).
 */

import React from "react";
import { StyleSheet, View } from "react-native";

import { ClipPlaybackControls } from "./ClipPlaybackControls";
import { ClipPlayer } from "./ClipPlayer";
import { ClipZoomControls } from "./ClipZoomControls";
import { meetingTheme } from "../meetingTheme";

export type ClipPlayerPaneProps = {
  muted?: boolean;
  /** Locker thumbnail while the first video frame buffers. */
  posterUri?: string | null;
  isPlaying: boolean;
  seekTargetMs: number | null;
  seekNonce?: number | null;
  /** Live timeline drag — player pauses and paints frames with the thumb. */
  scrubbing?: boolean;
  scrubVideoId?: string | null;
  scrubAcceptLocked?: boolean;
  scrubPaneIndex?: 0 | 1;
  zoom?: number;
  pan?: { x: number; y: number };
  zoomGesturesEnabled?: boolean;
  onZoomPanChange?: (
    zoom: number,
    pan: { x: number; y: number },
    emit?: false | "throttle" | "immediate"
  ) => void;
  onZoomPanEnd?: () => void;
  onProgressSeconds: (seconds: number) => void;
  onDurationSeconds: (seconds: number) => void;
  onEnded?: () => void;
  onReady?: () => void;
  onBufferedSeconds?: (bufferedSeconds: number, durationSeconds: number) => void;
  onMidPlayBuffering?: (stalling: boolean) => void;
  showZoomControls?: boolean;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  onFrameLayout?: (width: number, height: number) => void;
  onNaturalSize?: (width: number, height: number) => void;
  onAnnotationVideoRect?: (rect: {
    x: number;
    y: number;
    width: number;
    height: number;
  }) => void;
  annotationOverlay?: React.ReactNode;
};

type Props = {
  uris: [string, string];
  makePaneProps: (paneIndex: 0 | 1) => ClipPlayerPaneProps;
  isTrainer: boolean;
  isPlayingByPane: [boolean, boolean];
  progressSecondsByPane: [number, number];
  durationSecondsByPane: [number, number];
  onTogglePlay: (paneIndex: 0 | 1) => void;
  onSeek: (paneIndex: 0 | 1, seconds: number, commit?: boolean) => void;
  clipFocusIndex?: 0 | 1 | null;
  onToggleExpand?: (paneIndex: 0 | 1) => void;
  /** Pane position inside the clip frame (for annotation UV mapping). */
  onPaneLayout?: (
    paneIndex: 0 | 1,
    layout: { x: number; y: number; width: number; height: number }
  ) => void;
  capturing?: boolean;
  clipsInteractive?: boolean;
  bufferedFractions?: [number, number];
};

export function UnlockedDualClipStage({
  uris,
  makePaneProps,
  isTrainer,
  isPlayingByPane,
  progressSecondsByPane,
  durationSecondsByPane,
  onTogglePlay,
  onSeek,
  clipFocusIndex = null,
  onToggleExpand,
  onPaneLayout,
  capturing = false,
  clipsInteractive = true,
  bufferedFractions,
}: Props) {
  const showBoth = clipFocusIndex == null;

  return (
    <View style={styles.root}>
      <View style={styles.stack}>
        {([0, 1] as const).map((paneIndex) => {
          const uri = uris[paneIndex];
          if (!uri) return null;
          const visible = showBoth || clipFocusIndex === paneIndex;
          if (!visible) return null;
          const paneProps = makePaneProps(paneIndex);
          return (
            <View
              key={paneIndex}
              style={[styles.pane, showBoth ? styles.paneHalf : styles.paneFocused]}
              onLayout={(e) => {
                const { x, y, width, height } = e.nativeEvent.layout;
                onPaneLayout?.(paneIndex, { x, y, width, height });
              }}
            >
              <View style={styles.player}>
                <ClipPlayer uri={uri} {...paneProps} />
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
              {!capturing ? (
                <View style={styles.controlsDock}>
                  <ClipPlaybackControls
                    variant="inline"
                    size="slim"
                    readOnly={!isTrainer}
                    isPlaying={isPlayingByPane[paneIndex]}
                    onTogglePlay={() => onTogglePlay(paneIndex)}
                    progressSeconds={progressSecondsByPane[paneIndex]}
                    durationSeconds={durationSecondsByPane[paneIndex]}
                    onSeek={(sec, commit) => onSeek(paneIndex, sec, commit)}
                    seekEnabled={isTrainer && clipsInteractive}
                    disabled={
                      isTrainer ? !uri || !clipsInteractive : !uri
                    }
                    bufferedFraction={bufferedFractions?.[paneIndex]}
                    showExpand={isTrainer && !!onToggleExpand}
                    isExpanded={clipFocusIndex === paneIndex}
                    onToggleExpand={
                      isTrainer && onToggleExpand
                        ? () => onToggleExpand(paneIndex)
                        : undefined
                    }
                  />
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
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
    flexDirection: "column",
    overflow: "hidden",
    borderRadius: 8,
    backgroundColor: meetingTheme.clipStage,
  },
  paneHalf: {
    flex: 1,
    minHeight: 100,
  },
  paneFocused: {
    flex: 1,
  },
  player: {
    flex: 1,
    minHeight: 120,
    position: "relative",
  },
  controlsDock: {
    height: 48,
    width: "100%",
    flexShrink: 0,
    paddingTop: 0,
    paddingBottom: 0,
    paddingHorizontal: 0,
    backgroundColor: "transparent",
    borderTopWidth: 0,
  },
});
