/**
 * Practice dual/single clip stage — UnlockedDualClipStage / LockedDualClipStage
 * parity with trainer live lesson (per-pane timelines, lock, expand).
 */

import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import {
  AnnotationLayer,
  type AnnotationStroke,
  type CanvasSize,
  type AnnotationTool,
} from "../calling/annotation";
import { ClipPlayer } from "../calling/components/ClipPlayer";
import { ClipPlaybackControls } from "../calling/components/ClipPlaybackControls";
import { LockedDualClipStage } from "../calling/components/LockedDualClipStage";
import { UnlockedDualClipStage } from "../calling/components/UnlockedDualClipStage";
import {
  resolveLockedTimelineProgress,
} from "../calling/clipSeekSync";
import { practiceScrubVideoId } from "../calling/clipScrubBus";
import { meetingTheme } from "../calling/meetingTheme";

type Props = {
  uris: string[];
  lockMode: boolean;
  clipFocusIndex: 0 | 1 | null;
  onToggleExpand: (pane: 0 | 1) => void;
  playingByPane: [boolean, boolean];
  progress: [number, number];
  durations: [number, number];
  seekTargetMs: [number | null, number | null];
  seekNonce: [number, number];
  scrubbingByPane?: [boolean, boolean];
  onTogglePlay: (pane: 0 | 1) => void;
  onSeek: (pane: 0 | 1, sec: number, commit?: boolean) => void;
  onLockedTogglePlay: () => void;
  onLockedSeek: (sec: number, commit?: boolean) => void;
  onProgress: (pane: 0 | 1, sec: number) => void;
  onDuration: (pane: 0 | 1, sec: number) => void;
  onEnded: (pane: 0 | 1) => void;
  annotationArmed: boolean;
  tool: AnnotationTool;
  color: string;
  strokes: AnnotationStroke[];
  canvasEpoch: number;
  onStrokeComplete: (stroke: AnnotationStroke, canvasSize: CanvasSize) => void;
  zoomGesturesEnabled: boolean;
  capturing?: boolean;
  onOpenPicker: () => void;
};

export function PracticeClipStage({
  uris,
  lockMode,
  clipFocusIndex,
  onToggleExpand,
  playingByPane,
  progress,
  durations,
  seekTargetMs,
  seekNonce,
  scrubbingByPane = [false, false],
  onTogglePlay,
  onSeek,
  onLockedTogglePlay,
  onLockedSeek,
  onProgress,
  onDuration,
  onEnded,
  annotationArmed,
  tool,
  color,
  strokes,
  canvasEpoch,
  onStrokeComplete,
  zoomGesturesEnabled,
  capturing = false,
  onOpenPicker,
}: Props) {
  if (uris.length === 0) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>Pick up to 2 clips to annotate</Text>
        <Pressable onPress={onOpenPicker} style={styles.emptyBtn}>
          <Text style={styles.emptyBtnText}>Choose clips</Text>
        </Pressable>
      </View>
    );
  }

  const makePaneProps = (paneIndex: 0 | 1) => {
    const paneStrokes = strokes.filter(
      (s) => s.paneIndex == null || s.paneIndex === paneIndex
    );
    return {
      // Solo rehearsal — no live mic to echo into, so keep the clip audible.
      muted: false,
      isPlaying: playingByPane[paneIndex],
      seekTargetMs: seekTargetMs[paneIndex],
      seekNonce: seekNonce[paneIndex],
      scrubbing: lockMode ? scrubbingByPane[0] : scrubbingByPane[paneIndex],
      scrubVideoId: practiceScrubVideoId(paneIndex),
      scrubAcceptLocked: lockMode,
      scrubPaneIndex: paneIndex,
      zoomGesturesEnabled: zoomGesturesEnabled && !annotationArmed,
      onProgressSeconds: (sec: number) => onProgress(paneIndex, sec),
      onDurationSeconds: (sec: number) => onDuration(paneIndex, sec),
      onEnded: () => onEnded(paneIndex),
      annotationOverlay: (
        <AnnotationLayer
          key={`clip-${paneIndex}-${canvasEpoch}`}
          enabled={annotationArmed}
          showRemoteLayer
          commitToRemoteLayer
          tool={tool}
          color={color}
          remoteStrokes={paneStrokes}
          paneIndex={paneIndex}
          stage="clip"
          filterPaneIndex={paneIndex}
          onStrokeComplete={onStrokeComplete}
        />
      ),
    };
  };

  if (uris.length >= 2 && uris[0] && uris[1]) {
    const dualUris: [string, string] = [uris[0], uris[1]];
    if (lockMode) {
      return (
        <LockedDualClipStage
          uris={dualUris}
          makePaneProps={makePaneProps}
          isTrainer
          isPlaying={playingByPane[0] || playingByPane[1]}
          progressSeconds={resolveLockedTimelineProgress(progress, durations)}
          durationSeconds={Math.max(durations[0], durations[1])}
          onTogglePlay={onLockedTogglePlay}
          onSeek={onLockedSeek}
          seekEnabled
          capturing={capturing}
        />
      );
    }
    return (
      <UnlockedDualClipStage
        uris={dualUris}
        makePaneProps={makePaneProps}
        isTrainer
        isPlayingByPane={playingByPane}
        progressSecondsByPane={progress}
        durationSecondsByPane={durations}
        onTogglePlay={onTogglePlay}
        onSeek={onSeek}
        clipFocusIndex={clipFocusIndex}
        onToggleExpand={onToggleExpand}
        capturing={capturing}
      />
    );
  }

  const paneStrokes = strokes.filter((s) => s.paneIndex == null || s.paneIndex === 0);
  return (
    <View style={styles.single}>
      <View style={styles.singlePlayer}>
        <ClipPlayer
          uri={uris[0]!}
          muted={false}
          isPlaying={playingByPane[0]}
          seekTargetMs={seekTargetMs[0]}
          seekNonce={seekNonce[0]}
          scrubbing={scrubbingByPane[0]}
          scrubVideoId={practiceScrubVideoId(0)}
          scrubAcceptLocked={false}
          scrubPaneIndex={0}
          zoomGesturesEnabled={zoomGesturesEnabled && !annotationArmed}
          onProgressSeconds={(sec) => onProgress(0, sec)}
          onDurationSeconds={(sec) => onDuration(0, sec)}
          onEnded={() => onEnded(0)}
          annotationOverlay={
            <AnnotationLayer
              key={`clip-0-${canvasEpoch}`}
              enabled={annotationArmed}
              showRemoteLayer
              commitToRemoteLayer
              tool={tool}
              color={color}
              remoteStrokes={paneStrokes}
              paneIndex={0}
              stage="clip"
              filterPaneIndex={0}
              onStrokeComplete={onStrokeComplete}
            />
          }
        />
      </View>
      {!capturing ? (
        <View style={styles.singleDock}>
          <ClipPlaybackControls
            variant="inline"
            size="slim"
            hideTimeLabels
            onLightBackground
            isPlaying={playingByPane[0]}
            progressSeconds={progress[0]}
            durationSeconds={durations[0]}
            onTogglePlay={() => onTogglePlay(0)}
            onSeek={(sec, commit) => onSeek(0, sec, commit)}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    padding: 24,
    borderRadius: 16,
    backgroundColor: meetingTheme.surface,
    borderWidth: 1,
    borderColor: meetingTheme.border,
  },
  emptyText: { color: meetingTheme.textSecondary, textAlign: "center" },
  emptyBtn: {
    backgroundColor: meetingTheme.primary,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 10,
  },
  emptyBtnText: {
    color: meetingTheme.textOnPrimary,
    fontWeight: "700",
    fontSize: 15,
  },
  single: { flex: 1 },
  singlePlayer: {
    flex: 1,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: meetingTheme.surface,
    borderWidth: 1,
    borderColor: meetingTheme.border,
  },
  singleDock: {
    paddingTop: 3,
    paddingBottom: 3,
    paddingHorizontal: 4,
  },
});
