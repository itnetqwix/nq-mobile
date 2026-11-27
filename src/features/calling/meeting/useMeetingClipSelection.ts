import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "react-native";
import type { QueryClient } from "@tanstack/react-query";

import { getClipPlaybackUrl } from "../../../lib/clipMediaUrl";
import { queryKeys } from "../../../lib/queryKeys";
import type { ClipRow } from "../../instant-lesson/instantLessonClipsApi";
import {
  NOTIFICATION_TITLES,
  NOTIFICATION_TYPES,
} from "../../notifications/NotificationContext";
import type { LocalToastPayload } from "../../notifications/NotificationContext";
import {
  clipIdOf,
  clipPlaybackIssueText,
  isPlayableVideoClip,
  playableBookingClips,
} from "../clipSyncUtils";
import {
  clampSeekToBufferedEnd,
  REMOTE_SEEK_BUFFER_HEADROOM_SECONDS,
} from "../lessonVideoReadyUtils";
import {
  resolveLockedTimelineProgress,
  shouldDebounceTraineeSeek,
  TRAINEE_SEEK_DEBOUNCE_MS,
} from "../clipSeekSync";
import { persistTraineeClipsOnBooking } from "../traineeMidLessonClips";
import type { SessionRow } from "./useSessionLookup";

type ClipSyncApi = {
  activeClipUrl: string | null;
  activeClipId: string | null;
  selectedClips: any[];
  lockMode: boolean;
  lockProgresses: [number, number];
  seekHint: any;
  clipFocusIndex: 0 | 1 | null;
  clipFullscreen: boolean;
  emitSelectClips: (clips: any[]) => void;
  broadcastClipsMidLesson: (clips: any[]) => void;
  toggleClipFullscreen: () => void;
  setClipFocus: (pane: 0 | 1 | null) => void;
  selectClip: (clip: any | null) => void;
  preloadBookingClips: (clips: any[], opts: { emitSocket: boolean }) => void;
};

type MeetingLayoutApi = {
  clearFocus: () => void;
};

type UseMeetingClipSelectionArgs = {
  lessonId: string;
  session: SessionRow | null;
  joinReadinessClips: any[] | undefined;
  isTrainer: boolean;
  clipSync: ClipSyncApi;
  meetingLayout: MeetingLayoutApi;
  queryClient: QueryClient;
  pushLocalToast: (toast: LocalToastPayload) => void;
  hasClipStage: boolean;
  clipPaneUrisEarly: (string | null | undefined)[];
  paneReadyRef: React.MutableRefObject<[boolean, boolean]>;
  paneBufferedAheadRef: React.MutableRefObject<[number, number]>;
  setClipPaneVideoRects: React.Dispatch<
    React.SetStateAction<Partial<Record<0 | 1, import("../annotationCoords").ContentRect>>>
  >;
  setMeasuredAnnotationRect: React.Dispatch<
    React.SetStateAction<import("../annotationCoords").ContentRect | null>
  >;
  paneLayoutReadyRef: React.MutableRefObject<Partial<Record<0 | 1, boolean>>>;
  clipLocalRectRef: React.MutableRefObject<
    Partial<Record<0 | 1, import("../annotationCoords").ContentRect>>
  >;
  paneOffsetRef: React.MutableRefObject<
    Partial<Record<0 | 1, { x: number; y: number }>>
  >;
  /** Wait for LESSON_STATE_SYNC media hydrate before booking preload. */
  allowBookingPreload?: boolean;
};

export function useMeetingClipSelection({
  lessonId,
  session,
  joinReadinessClips,
  isTrainer,
  clipSync,
  meetingLayout,
  queryClient,
  pushLocalToast,
  hasClipStage,
  clipPaneUrisEarly,
  paneReadyRef,
  paneBufferedAheadRef,
  setClipPaneVideoRects,
  setMeasuredAnnotationRect,
  paneLayoutReadyRef,
  clipLocalRectRef,
  paneOffsetRef,
  allowBookingPreload = false,
}: UseMeetingClipSelectionArgs) {
  const [activeClipUri, setActiveClipUri] = useState<string | null>(null);
  const [clipDurations, setClipDurations] = useState<[number, number]>([0, 0]);
  const [clipProgresses, setClipProgresses] = useState<[number, number]>([0, 0]);
  const [clipBufferedEnds, setClipBufferedEnds] = useState<[number, number]>([0, 0]);
  const clipBufferedEndsRef = useRef<[number, number]>([0, 0]);
  clipBufferedEndsRef.current = clipBufferedEnds;
  const clipProgressRefs = useRef<[number, number]>([0, 0]);
  const clipPaneUris = clipPaneUrisEarly;

  const preloadBookingClips = clipSync.preloadBookingClips;
  useEffect(() => {
    if (!allowBookingPreload) return;
    if (!session) return;
    // Media snapshot already restored stage clips.
    if (clipSync.selectedClips.length > 0) return;
    const bookingClips = playableBookingClips(session, joinReadinessClips);
    if (bookingClips.length > 0) {
      preloadBookingClips(bookingClips, { emitSocket: isTrainer });
    }
  }, [
    allowBookingPreload,
    session,
    session?.trainee_clips,
    joinReadinessClips,
    preloadBookingClips,
    isTrainer,
    clipSync.selectedClips.length,
  ]);

  const handleClipsPicked = useCallback(
    (clips: any[]) => {
      if (clips.length === 0) {
        setActiveClipUri(null);
        clipSync.emitSelectClips([]);
        meetingLayout.clearFocus();
        return;
      }
      const playable = clips.filter((c) => isPlayableVideoClip(c) && getClipPlaybackUrl(c));
      if (playable.length === 0) {
        const issue = clipPlaybackIssueText(clips[0]);
        Alert.alert(issue.title, issue.message);
        return;
      }
      const primary = playable[0];
      const uri = getClipPlaybackUrl(primary);
      if (uri) setActiveClipUri(uri);
      // Match web: leave live-focus so the stage (and LiveKit egress) shows clips,
      // not the focused webcam tile.
      meetingLayout.clearFocus();
      clipSync.emitSelectClips(playable);
    },
    [clipSync, meetingLayout]
  );

  const handleTraineeClipsPicked = useCallback(
    async (clips: ClipRow[]) => {
      if (isTrainer) return;
      if (clips.length === 0) {
        handleClipsPicked([]);
        return;
      }
      const playable = clips.filter((c) => isPlayableVideoClip(c) && getClipPlaybackUrl(c));
      if (playable.length === 0) {
        const issue = clipPlaybackIssueText(clips[0]);
        Alert.alert(issue.title, issue.message);
        return;
      }
      try {
        await persistTraineeClipsOnBooking(lessonId, session, clips);
        void queryClient.invalidateQueries({
          queryKey: queryKeys.sessions.lookup(lessonId),
        });
        const primary = playable[0];
        const uri = getClipPlaybackUrl(primary);
        if (uri) setActiveClipUri(uri);
        clipSync.broadcastClipsMidLesson(playable);
        pushLocalToast({
          title: "Videos shared",
          description: "Your Expert can now review these videos in the lesson.",
          type: NOTIFICATION_TYPES.TRANSCATIONAL,
        });
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : "Could not share videos.";
        Alert.alert("Share videos", msg);
      }
    },
    [
      clipSync,
      handleClipsPicked,
      isTrainer,
      lessonId,
      pushLocalToast,
      queryClient,
      session,
    ]
  );

  useEffect(() => {
    if (clipSync.activeClipUrl) {
      setActiveClipUri(clipSync.activeClipUrl);
    } else if (!clipSync.activeClipId) {
      setActiveClipUri(null);
      setClipDurations([0, 0]);
      setClipProgresses([0, 0]);
    }
  }, [clipSync.activeClipId, clipSync.activeClipUrl]);

  useEffect(() => {
    if (!clipSync.lockMode || clipSync.selectedClips.length < 2) return;
    const [p0, p1] = clipSync.lockProgresses;
    clipProgressRefs.current = [p0, p1];
    setClipProgresses((prev) => {
      if (Math.abs(prev[0] - p0) < 0.05 && Math.abs(prev[1] - p1) < 0.05) return prev;
      return [p0, p1];
    });
  }, [clipSync.lockMode, clipSync.lockProgresses, clipSync.selectedClips.length]);

  useEffect(() => {
    if (!clipSync.seekHint || isTrainer) return;
    const { progress, videoId, lockProgresses } = clipSync.seekHint;
    if (!Number.isFinite(progress)) return;
    const clampPane = (pane: 0 | 1, raw: number) =>
      clampSeekToBufferedEnd(
        raw,
        clipBufferedEndsRef.current[pane],
        clipDurations[pane] || Infinity,
        REMOTE_SEEK_BUFFER_HEADROOM_SECONDS
      );
    if (clipSync.lockMode && clipSync.selectedClips.length >= 2) {
      if (lockProgresses) {
        const next: [number, number] = [
          clampPane(0, lockProgresses[0]),
          clampPane(1, lockProgresses[1]),
        ];
        clipProgressRefs.current = next;
        setClipProgresses(next);
        return;
      }
      if (!videoId) return;
    }
    if (!videoId) return;
    const paneIndex = clipSync.selectedClips.findIndex(
      (c) => clipIdOf(c) === String(videoId)
    );
    if (paneIndex !== 0 && paneIndex !== 1) return;
    const clamped = clampPane(paneIndex, progress);
    clipProgressRefs.current[paneIndex] = clamped;
    setClipProgresses((prev) => {
      const next: [number, number] = [...prev];
      next[paneIndex] = clamped;
      if (Math.abs(prev[paneIndex] - clamped) < 0.05) return prev;
      return next;
    });
  }, [
    clipSync.seekHint,
    clipSync.lockMode,
    clipSync.selectedClips,
    isTrainer,
    clipDurations,
  ]);

  const [traineeSeekHint, setDebouncedSeekHint] = useState(clipSync.seekHint);
  // Trainer scrub emits a new seekHint per drag frame; mirroring it through
  // effect state doubled every render and tripped React's nested-update limit.
  const debouncedSeekHint = isTrainer ? clipSync.seekHint : traineeSeekHint;

  useEffect(() => {
    if (isTrainer) return;
    const hint = clipSync.seekHint;
    if (!hint) {
      setDebouncedSeekHint(hint);
      return;
    }
    if (!shouldDebounceTraineeSeek(hint)) {
      setDebouncedSeekHint(hint);
      return;
    }
    const id = setTimeout(() => {
      setDebouncedSeekHint(clipSync.seekHint);
    }, TRAINEE_SEEK_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [clipSync.seekHint, isTrainer]);

  const dualClip = clipPaneUris.length >= 2;

  const clipScreenshotLabels = useMemo((): [string, string] => {
    const labels = clipSync.selectedClips.slice(0, 2).map((c, i) => {
      const t = String(c?.title ?? c?.name ?? "").trim();
      return t || `Clip ${i + 1}`;
    });
    return [labels[0] ?? "Video 1", labels[1] ?? "Video 2"];
  }, [clipSync.selectedClips]);

  const lockedDualClip = dualClip && clipSync.lockMode;
  const clipFocusIndex = clipSync.clipFocusIndex;

  const lockedProgress = useMemo(() => {
    return resolveLockedTimelineProgress(clipProgresses, clipDurations);
  }, [clipProgresses, clipDurations]);
  const lockedDuration = Math.max(clipDurations[0], clipDurations[1]);

  const activePaneIndex = useMemo((): 0 | 1 => {
    const idx = clipSync.selectedClips.findIndex(
      (c) => clipIdOf(c) === clipSync.activeClipId
    );
    return idx === 1 ? 1 : 0;
  }, [clipSync.activeClipId, clipSync.selectedClips]);

  const clipSelectionKey = useMemo(
    () => clipSync.selectedClips.map((c) => clipIdOf(c)).join("|"),
    [clipSync.selectedClips]
  );

  useEffect(() => {
    paneLayoutReadyRef.current = {};
    clipLocalRectRef.current = {};
    paneOffsetRef.current = {};
    setClipPaneVideoRects({});
    setMeasuredAnnotationRect(null);
    paneReadyRef.current = [false, false];
    paneBufferedAheadRef.current = [0, 0];
    setClipBufferedEnds([0, 0]);
  }, [
    clipSelectionKey,
    clipLocalRectRef,
    paneBufferedAheadRef,
    paneLayoutReadyRef,
    paneOffsetRef,
    paneReadyRef,
    setClipPaneVideoRects,
    setMeasuredAnnotationRect,
  ]);

  useEffect(() => {
    if (!hasClipStage || clipPaneUris.length !== 1) return;
    if (!clipSync.clipFullscreen && clipSync.clipFocusIndex == null) {
      clipSync.toggleClipFullscreen();
    }
  }, [clipSelectionKey, clipPaneUris.length, hasClipStage, clipSync]);

  useEffect(() => {
    if (!hasClipStage || clipPaneUris.length < 2) return;
    if (clipSync.clipFocusIndex != null) return;
    if (clipSync.clipFullscreen) {
      clipSync.toggleClipFullscreen();
    }
  }, [clipPaneUris.length, hasClipStage, clipSync]);

  const exitClipMode = useCallback(() => {
    setActiveClipUri(null);
    clipSync.selectClip(null);
    setClipDurations([0, 0]);
    setClipProgresses([0, 0]);
    meetingLayout.clearFocus();
    clipSync.setClipFocus(null);
  }, [clipSync, meetingLayout]);

  return {
    activeClipUri,
    setActiveClipUri,
    clipDurations,
    setClipDurations,
    clipProgresses,
    setClipProgresses,
    clipBufferedEnds,
    setClipBufferedEnds,
    clipProgressRefs,
    debouncedSeekHint,
    dualClip,
    clipScreenshotLabels,
    lockedDualClip,
    clipFocusIndex,
    lockedProgress,
    lockedDuration,
    activePaneIndex,
    handleClipsPicked,
    handleTraineeClipsPicked,
    clipBufferedEndsRef,
    clipPaneUris,
    exitClipMode,
  };
}
