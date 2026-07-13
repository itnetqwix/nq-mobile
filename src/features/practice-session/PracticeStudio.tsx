/**
 * Trainer Practice Studio — same chrome as Live Lesson (TimeRemaining, ActionButtons,
 * AnnotationToolbar) over board / camera / clips. Solo: no peer sync.
 */

import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  RTCView,
  mediaDevices,
  type MediaStream,
} from "react-native-webrtc";
import { captureRef } from "react-native-view-shot";

import { haptics } from "../../lib/haptics";
import { getClipPlaybackUrl } from "../../lib/clipMediaUrl";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";
import { resolveClipPlayback } from "../calling/clipSyncUtils";
import { ensureCallPermissions } from "../calling/permissions";
import {
  AnnotationLayer,
  AnnotationToolbar,
  annotationStrokesToBurnInRemote,
  type AnnotationStroke,
  type AnnotationTool,
  type CanvasSize,
} from "../calling/annotation";
import { composeAnnotationBurnInJpeg } from "../calling/annotationBurnInCompose";
import { captureClipFrames } from "../calling/captureClipScreenshot";
import { acceptNonBlankCapture } from "../calling/captureQuality";
import {
  captureLiveVideoFrame,
  isMediaStreamVideoReady,
} from "../calling/captureLiveVideoFrame";
import { ActionButtons } from "../calling/components/ActionButtons";
import { ClipPickerModal } from "../calling/components/ClipPickerModal";
import { LiveVideoCaptureHost } from "../calling/components/LiveVideoCaptureHost";
import { MeetingTrainerOverflowMenu } from "../calling/components/MeetingTrainerOverflowMenu";
import { ScreenshotCompositeHost } from "../calling/components/ScreenshotCompositeHost";
import { TimeRemaining } from "../calling/components/TimeRemaining";
import { meetingTheme } from "../calling/meetingTheme";
import { resolveScreenshotClipPanes } from "../calling/screenshotLayout";
import { publishClipScrub, practiceScrubVideoId } from "../calling/clipScrubBus";
import { useMeetingChromeInsets, ACTION_BAR_HEIGHT } from "../calling/useMeetingChromeInsets";
import type { ClipRow } from "../instant-lesson/instantLessonClipsApi";
import { clipIdOf } from "../calling/clipSyncUtils";
import { useChatRoomChrome } from "../chats/hooks/useChatRoomChrome";
import { usePracticeStrokes } from "./usePracticeStrokes";
import { PracticeTrainerGuide } from "./PracticeTrainerGuide";
import { PracticeClipStage } from "./PracticeClipStage";
import { PracticeGamePlanSheet } from "./PracticeGamePlanSheet";
import { PracticeHistoryList } from "./PracticeHistoryList";
import { useAuth } from "../auth/context/AuthContext";
import { pickProfileImageKey } from "../../lib/profileImage";
import { LockerViewerModal } from "../dashboard/components/locker/LockerViewerModal";

export type PracticeStage = "board" | "video" | "clips";

const DURATIONS_MIN = [15, 30] as const;

type Props = {
  onExit: () => void;
};

export function PracticeStudio({ onExit }: Props) {
  const c = useThemeColors();
  const styles = useStyles();
  const { strokes, pushStroke, undo, clear, canUndo } = usePracticeStrokes();
  const { user: authUser } = useAuth();
  const userId = authUser?._id != null ? String(authUser._id) : null;
  // Full-bleed like a live lesson — hide app tab bar + stack header.
  useChatRoomChrome(true);

  const [stage, setStage] = useState<PracticeStage>("video");
  const [started, setStarted] = useState(false);
  const [durationMin, setDurationMin] = useState<(typeof DURATIONS_MIN)[number]>(30);
  const [gamePlanOpen, setGamePlanOpen] = useState(false);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [sessionStartedAt, setSessionStartedAt] = useState<string | null>(null);
  /** Set after a practice PDF is saved this run — skip "create PDF?" on exit. */
  const [planSavedThisSession, setPlanSavedThisSession] = useState(false);
  const [savedPdfViewer, setSavedPdfViewer] = useState<{ uri: string; title: string } | null>(
    null
  );
  const [secondsLeft, setSecondsLeft] = useState(30 * 60);
  const [timerPaused, setTimerPaused] = useState(false);

  const [tool, setTool] = useState<AnnotationTool>("freehand");
  const [color, setColor] = useState<string>(meetingTheme.annotationStrokePalette[0]);
  const [annotationArmed, setAnnotationArmed] = useState(false);
  const [toolbarOpen, setToolbarOpen] = useState(false);
  const [toolbarHeight, setToolbarHeight] = useState(72);
  const [actionBarHeight, setActionBarHeight] = useState(ACTION_BAR_HEIGHT);

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraOn, setCameraOn] = useState(true);
  const [micOn, setMicOn] = useState(false);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");

  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedClips, setSelectedClips] = useState<ClipRow[]>([]);
  const [lockMode, setLockMode] = useState(false);
  const [clipFocusIndex, setClipFocusIndex] = useState<0 | 1 | null>(null);
  const [playingByPane, setPlayingByPane] = useState<[boolean, boolean]>([false, false]);
  const [progress, setProgress] = useState<[number, number]>([0, 0]);
  const [durations, setDurations] = useState<[number, number]>([0, 0]);
  const [seekTargetMs, setSeekTargetMs] = useState<[number | null, number | null]>([null, null]);
  const [seekNonce, setSeekNonce] = useState<[number, number]>([0, 0]);
  const [scrubbingByPane, setScrubbingByPane] = useState<[boolean, boolean]>([false, false]);
  const [canvasEpoch, setCanvasEpoch] = useState(0);
  const [capturing, setCapturing] = useState(false);
  const [localScreenshots, setLocalScreenshots] = useState<string[]>([]);
  const [cameraStripCollapsed, setCameraStripCollapsed] = useState(false);

  const streamRef = useRef<MediaStream | null>(null);
  const captureTargetRef = useRef<View>(null);
  const liveCaptureRef = useRef<View>(null);
  const compositeHostRef = useRef<View>(null);
  const lastCanvasSizeRef = useRef<CanvasSize>({ width: 1, height: 1 });
  const compositeReadyResolveRef = useRef<(() => void) | null>(null);
  const [compositeFrameUris, setCompositeFrameUris] = useState<string[]>([]);
  const timerAlertShownRef = useRef(false);
  const inClipMode = stage === "clips";
  const dualClip = selectedClips.length >= 2;

  const chrome = useMeetingChromeInsets({
    inClipMode,
    // Clip timelines sit in-flow under the panes (not floating over the stage).
    inlineClipControls: true,
    annotationToolbarOpen: toolbarOpen,
    annotationToolbarHeight: toolbarHeight,
    actionBarHeight,
    dualInlineClipControls: false,
  });

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        /* ignore */
      }
    });
    streamRef.current = null;
    setStream(null);
  }, []);

  const resetCanvas = useCallback(() => {
    clear();
    setCanvasEpoch((e) => e + 1);
  }, [clear]);

  // cea4397 preview path (bare RTCView) + precall stacking (zOrder) + permissions.
  // LiveVideoCaptureHost also uses RTCView — without higher zOrder, Android paints
  // the invisible capture surface and the preview looks black.
  const startCamera = useCallback(
    async (facing: "user" | "environment" = facingMode) => {
      try {
        const perms = await ensureCallPermissions();
        if (perms.camera !== "granted") {
          Alert.alert(
            "Camera permission needed",
            "Allow camera access in Settings to practice over live video."
          );
          return;
        }
        stopStream();
        let s: MediaStream;
        try {
          s = (await mediaDevices.getUserMedia({
            audio: true,
            video: { facingMode: facing },
          })) as MediaStream;
        } catch {
          // Fallback: some Android builds reject bare facingMode after a prior session.
          s = (await mediaDevices.getUserMedia({
            audio: true,
            video: {
              facingMode: facing,
              width: { ideal: 720 },
              height: { ideal: 1280 },
              frameRate: { ideal: 24, max: 30 },
            },
          })) as MediaStream;
        }
        const videoTracks = s.getVideoTracks?.() ?? [];
        if (videoTracks.length === 0) {
          throw new Error("No video track");
        }
        videoTracks.forEach((t) => {
          t.enabled = true;
        });
        streamRef.current = s;
        setStream(s);
        s.getAudioTracks().forEach((t) => {
          t.enabled = false;
        });
        setMicOn(false);
        setCameraOn(true);
        setFacingMode(facing);
        if (__DEV__) {
          console.log("[practice-camera] stream ready", {
            url: s.toURL?.(),
            tracks: videoTracks.map((t) => ({
              id: t.id,
              enabled: t.enabled,
              readyState: t.readyState,
            })),
          });
        }
      } catch (err) {
        if (__DEV__) console.warn("[practice-camera] getUserMedia failed", err);
        Alert.alert(
          "Camera unavailable",
          "Allow camera access in Settings to practice over live video."
        );
      }
    },
    [facingMode, stopStream]
  );

  useEffect(() => {
    return () => stopStream();
  }, [stopStream]);

  useEffect(() => {
    if (!started) return;
    // Keep camera available for PIP during clips (live-lesson strip parity).
    if (!streamRef.current) void startCamera();
  }, [started, startCamera]);

  useEffect(() => {
    if (!started || timerPaused) return;
    const id = setInterval(() => {
      setSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [started, timerPaused]);

  const onStrokeComplete = useCallback(
    (stroke: AnnotationStroke, canvasSize: CanvasSize) => {
      if (canvasSize?.width > 1 && canvasSize?.height > 1) {
        lastCanvasSizeRef.current = canvasSize;
      }
      pushStroke({
        ...stroke,
        stage: stage === "clips" ? "clip" : "live",
        paneIndex:
          stage === "clips"
            ? stroke.paneIndex === 0 || stroke.paneIndex === 1
              ? stroke.paneIndex
              : undefined
            : undefined,
        sourceCanvasSize: canvasSize,
      });
    },
    [pushStroke, stage]
  );

  /** End the live run and return to the Practice Session landing (not dashboard). */
  const endSession = useCallback(() => {
    stopStream();
    resetCanvas();
    setAnnotationArmed(false);
    setToolbarOpen(false);
    setSessionStartedAt(null);
    setPlanSavedThisSession(false);
    setCapturing(false);
    setLocalScreenshots([]);
    setGamePlanOpen(false);
    setSavedPdfViewer(null);
    setStage("video");
    setSelectedClips([]);
    setLockMode(false);
    setClipFocusIndex(null);
    setPlayingByPane([false, false]);
    setProgress([0, 0]);
    setDurations([0, 0]);
    setSeekTargetMs([null, null]);
    setSeekNonce([0, 0]);
    setScrubbingByPane([false, false]);
    setCameraStripCollapsed(false);
    setSecondsLeft(durationMin * 60);
    setTimerPaused(false);
    setStarted(false);
    setHistoryRefreshKey((k) => k + 1);
  }, [durationMin, resetCanvas, stopStream]);

  const confirmExit = useCallback(() => {
    const finish = () => endSession();
    // PDF already saved this run — don't nag about creating one again.
    if (planSavedThisSession) {
      Alert.alert("End practice?", "Your practice PDF plan is already saved under Past practice.", [
        { text: "Stay", style: "cancel" },
        { text: "End", style: "destructive", onPress: finish },
      ]);
      return;
    }
    if (localScreenshots.length > 0) {
      Alert.alert(
        "End practice?",
        `You have ${localScreenshots.length} screenshot(s). Create a PDF plan before leaving?`,
        [
          { text: "Stay", style: "cancel" },
          {
            text: "Create PDF plan",
            onPress: () => setGamePlanOpen(true),
          },
          {
            text: "End without PDF",
            style: "destructive",
            onPress: finish,
          },
        ]
      );
      return;
    }
    Alert.alert("End practice?", "Your drawings will be discarded.", [
      { text: "Stay", style: "cancel" },
      {
        text: "End",
        style: "destructive",
        onPress: finish,
      },
    ]);
  }, [endSession, localScreenshots.length, planSavedThisSession]);

  useEffect(() => {
    if (!started) return;
    if (secondsLeft > 0) {
      timerAlertShownRef.current = false;
      return;
    }
    if (timerAlertShownRef.current) return;
    timerAlertShownRef.current = true;
    setPlayingByPane([false, false]);
    setTimerPaused(true);
    Alert.alert("Practice time is up", "End the session or keep reviewing without the timer.", [
      {
        text: "Keep practicing",
        onPress: () => {
          timerAlertShownRef.current = false;
          setSecondsLeft(durationMin * 60);
          setTimerPaused(false);
        },
      },
      {
        text: "End",
        style: "destructive",
        onPress: endSession,
      },
    ]);
  }, [durationMin, endSession, secondsLeft, started]);

  useEffect(() => {
    if (!started) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      confirmExit();
      return true;
    });
    return () => sub.remove();
  }, [confirmExit, started]);

  const switchStage = useCallback(
    (next: PracticeStage) => {
      if (next === stage) return;
      haptics.select();
      const go = () => {
        resetCanvas();
        setStage(next);
        if (next === "clips" && selectedClips.length === 0) setPickerOpen(true);
      };
      if (strokes.length > 0) {
        Alert.alert("Clear drawings?", "Switching stages clears the canvas.", [
          { text: "Cancel", style: "cancel" },
          { text: "Switch", style: "destructive", onPress: go },
        ]);
        return;
      }
      go();
    },
    [resetCanvas, selectedClips.length, stage, strokes.length]
  );

  const clipUris = useMemo(
    () =>
      selectedClips
        .slice(0, 2)
        .map((clip) => resolveClipPlayback(clip).url || getClipPlaybackUrl(clip) || "")
        .filter(Boolean),
    [selectedClips]
  );

  const streamUrl = useMemo(() => {
    try {
      return stream?.toURL?.() ?? null;
    } catch {
      return null;
    }
  }, [stream]);
  // Show preview whenever we have a URL + camera on. Don't gate on readyState —
  // some Android builds briefly report non-"live" while frames are already painting.
  const showCameraPreview = !!streamUrl && cameraOn && !capturing;

  const handleAnnotationToggle = useCallback(() => {
    if (toolbarOpen) {
      setToolbarOpen(false);
      return;
    }
    if (annotationArmed) {
      setAnnotationArmed(false);
      setToolbarOpen(false);
      resetCanvas();
      return;
    }
    setAnnotationArmed(true);
    setToolbarOpen(true);
  }, [annotationArmed, resetCanvas, toolbarOpen]);

  const handleAnnotationToolbarDrawingToggle = useCallback(() => {
    if (annotationArmed) {
      setAnnotationArmed(false);
      setToolbarOpen(false);
      return;
    }
    setAnnotationArmed(true);
  }, [annotationArmed]);

  const toggleMute = useCallback(() => {
    const next = !micOn;
    stream?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    setMicOn(next);
  }, [micOn, stream]);

  const toggleCamera = useCallback(() => {
    const next = !cameraOn;
    stream?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    setCameraOn(next);
  }, [cameraOn, stream]);

  const switchCamera = useCallback(() => {
    const next = facingMode === "user" ? "environment" : "user";
    void startCamera(next);
  }, [facingMode, startCamera]);

  const exitClipMode = useCallback(() => {
    setPlayingByPane([false, false]);
    setClipFocusIndex(null);
    switchStage("video");
  }, [switchStage]);

  const handleTogglePlay = useCallback((pane: 0 | 1) => {
    setPlayingByPane((prev) => {
      const next: [boolean, boolean] = [...prev];
      next[pane] = !next[pane];
      return next;
    });
  }, []);

  const handleSeek = useCallback((pane: 0 | 1, sec: number, commit = true) => {
    // Web clip-mode: setCurrentTime(progress) on every range tick (not only commit).
    setProgress((p) => {
      const next: [number, number] = [...p];
      next[pane] = sec;
      if (lockMode) return [sec, sec];
      return next;
    });
    setScrubbingByPane((prev) => {
      const next: [boolean, boolean] = [...prev];
      next[pane] = !commit;
      if (lockMode) return [!commit, !commit];
      return next;
    });
    // Web-parity: paint frames in the same tick as the drag (before React re-render).
    if (lockMode) {
      publishClipScrub({
        progressSec: sec,
        scrubbing: !commit,
        lockProgresses: [sec, sec],
        both: true,
      });
    } else {
      publishClipScrub({
        videoId: practiceScrubVideoId(pane),
        progressSec: sec,
        scrubbing: !commit,
      });
    }
    setSeekTargetMs((t) => {
      const next: [number | null, number | null] = [...t];
      next[pane] = sec * 1000;
      if (lockMode) return [sec * 1000, sec * 1000];
      return next;
    });
    // Nonce only on commit — bus already paints mid-drag; avoid React seek thrash.
    if (commit) {
      setSeekNonce((n) => {
        const next: [number, number] = [...n];
        next[pane] = next[pane] + 1;
        if (lockMode) return [next[0], next[0]];
        return next;
      });
    }
  }, [lockMode]);

  const handleLockedTogglePlay = useCallback(() => {
    setPlayingByPane((prev) => {
      const next = !prev[0];
      return [next, next];
    });
  }, []);

  const handleLockedSeek = useCallback(
    (sec: number, commit = true) => {
      const d0 = durations[0];
      const d1 = durations[1];
      const clamped = Math.max(0, sec);
      const p0 = d0 > 0 ? Math.min(clamped, d0) : clamped;
      const p1 = d1 > 0 ? Math.min(clamped, d1) : clamped;
      // Web dual-clip: setCurrentTime on both videos every tick.
      setProgress([p0, p1]);
      setScrubbingByPane([!commit, !commit]);
      publishClipScrub({
        progressSec: p0,
        scrubbing: !commit,
        lockProgresses: [p0, p1],
        both: true,
      });
      setSeekTargetMs([p0 * 1000, p1 * 1000]);
      if (commit) {
        setSeekNonce((n) => [n[0] + 1, n[1] + 1]);
      }
    },
    [durations]
  );

  const burnInAnnotations = useCallback(
    async (baseUri: string, paneIndex?: 0 | 1 | null): Promise<string> => {
      if (!strokes.length) return baseUri;
      const canvasSize = lastCanvasSizeRef.current;
      if (canvasSize.width < 2 || canvasSize.height < 2) return baseUri;

      const focusPane =
        paneIndex === 0 || paneIndex === 1 ? paneIndex : clipFocusIndex;

      // Only burn strokes for the active stage / focused clip pane.
      const relevant = strokes.filter((s) => {
        if (stage === "clips") {
          if (s.stage && s.stage !== "clip") return false;
          if (focusPane != null && s.paneIndex != null && s.paneIndex !== focusPane) {
            return false;
          }
          return true;
        }
        if (stage === "video") return !s.stage || s.stage === "live";
        if (stage === "board") return !s.stage || s.stage === "live";
        return true;
      });
      if (!relevant.length) return baseUri;

      // Keep layer UVs — compose maps them onto the capture JPEG aspect.
      const burned = await composeAnnotationBurnInJpeg({
        baseUri,
        strokes: annotationStrokesToBurnInRemote(relevant),
        canvasSize,
      });
      return burned ?? baseUri;
    },
    [clipFocusIndex, stage, strokes]
  );

  const takeScreenshot = useCallback(async () => {
    if (capturing) return;
    setCapturing(true);
    haptics.tap();
    try {
      let uri: string | null = null;
      let clipAlreadyBurned = false;

      // Clips: thumbnail at scrub time (never view-shot the dark stage + Skia).
      if (stage === "clips" && clipUris.length > 0) {
        const panes = resolveScreenshotClipPanes({
          clipCount: clipUris.length,
          clipFocusIndex,
        });
        const sources = panes
          .map((pane) => {
            const clipUri = clipUris[pane];
            if (!clipUri) return null;
            return { uri: clipUri, progressSeconds: progress[pane] ?? 0, paneIndex: pane };
          })
          .filter(
            (s): s is { uri: string; progressSeconds: number; paneIndex: 0 | 1 } => !!s
          );
        const frames = await captureClipFrames(sources);
        const accepted: string[] = [];
        for (const frame of frames) {
          const ok = await acceptNonBlankCapture(frame);
          if (ok) accepted.push(ok);
        }
        if (accepted.length >= 2) {
          // Burn each pane onto its own frame, then stack — UV is per-clip.
          const burned0 = await burnInAnnotations(accepted[0]!, sources[0]?.paneIndex ?? 0);
          const burned1 = await burnInAnnotations(accepted[1]!, sources[1]?.paneIndex ?? 1);
          const ready = new Promise<void>((resolve) => {
            compositeReadyResolveRef.current = resolve;
          });
          setCompositeFrameUris([burned0, burned1]);
          await Promise.race([
            ready,
            new Promise<void>((r) => setTimeout(r, 280)),
          ]);
          await new Promise<void>((r) => setTimeout(r, 40));
          if (compositeHostRef.current) {
            uri = await acceptNonBlankCapture(
              await captureRef(compositeHostRef, {
                format: "jpg",
                quality: 0.96,
                result: "tmpfile",
                width: 1080,
              })
            );
          }
          setCompositeFrameUris([]);
          compositeReadyResolveRef.current = null;
          clipAlreadyBurned = true;
        } else {
          const pane = sources[0]?.paneIndex ?? 0;
          const raw = accepted[0] ?? null;
          uri = raw ? await burnInAnnotations(raw, pane) : null;
          clipAlreadyBurned = true;
        }
      } else if (stage === "video" && isMediaStreamVideoReady(stream)) {
        // Capture host mounts only while capturing — wait for SurfaceView to paint.
        await new Promise<void>((r) => setTimeout(r, Platform.OS === "android" ? 240 : 100));
        uri = await captureLiveVideoFrame(liveCaptureRef);
      } else if (stage === "board" && captureTargetRef.current) {
        // White board only — never fall back to dark video/clip stage.
        uri = await acceptNonBlankCapture(
          await captureRef(captureTargetRef, {
            format: "jpg",
            quality: 0.92,
            result: "tmpfile",
          })
        );
      }
      if (!uri) throw new Error("empty capture");

      if (!clipAlreadyBurned) {
        const burned = await burnInAnnotations(uri);
        uri = (await acceptNonBlankCapture(burned)) ?? uri;
      }

      setLocalScreenshots((prev) => [...prev, uri!]);
      Alert.alert(
        "Screenshot saved",
        "Added to this practice session. Edit titles in the PDF plan anytime.",
        [
          { text: "OK" },
          {
            text: "Open PDF plan",
            onPress: () => setGamePlanOpen(true),
          },
          {
            text: "Share",
            onPress: () => {
              void Share.share({ url: uri!, message: "Practice session screenshot" });
            },
          },
        ]
      );
    } catch {
      setCompositeFrameUris([]);
      Alert.alert("Screenshot failed", "Could not capture the current stage.");
    } finally {
      setCapturing(false);
    }
  }, [
    burnInAnnotations,
    capturing,
    clipFocusIndex,
    clipUris,
    progress,
    stage,
    stream,
  ]);

  const practiceClipsMeta = useMemo(
    () =>
      selectedClips.slice(0, 2).map((clip, i) => ({
        id: clipIdOf(clip) ?? `clip_${i}`,
        title: String(clip?.title ?? clip?.name ?? `Clip ${i + 1}`).trim() || `Clip ${i + 1}`,
      })),
    [selectedClips]
  );

  const practiceTrainerName = useMemo(() => {
    const u = authUser as Record<string, unknown> | null;
    return (
      String(u?.fullname ?? u?.fullName ?? u?.name ?? "").trim() || "Coach"
    );
  }, [authUser]);
  const practiceTrainerAbout = useMemo(() => {
    const u = authUser as Record<string, unknown> | null;
    const extra =
      u?.extraInfo && typeof u.extraInfo === "object"
        ? (u.extraInfo as Record<string, unknown>)
        : null;
    return String(extra?.about ?? u?.about ?? u?.bio ?? "").trim();
  }, [authUser]);
  const practiceTrainerSpecialty = useMemo(() => {
    const u = authUser as Record<string, unknown> | null;
    const extra =
      u?.extraInfo && typeof u.extraInfo === "object"
        ? (u.extraInfo as Record<string, unknown>)
        : null;
    return String(u?.category ?? extra?.specialty ?? extra?.speciality ?? "").trim();
  }, [authUser]);
  const practiceTrainerImageKey = useMemo(
    () => pickProfileImageKey(authUser) ?? null,
    [authUser]
  );

  const begin = () => {
    haptics.success();
    setSecondsLeft(durationMin * 60);
    setTimerPaused(false);
    setStarted(true);
    setSessionStartedAt(new Date().toISOString());
    setStage("video");
    setAnnotationArmed(false);
    setToolbarOpen(false);
    setLockMode(false);
    setClipFocusIndex(null);
    setLocalScreenshots([]);
    setPlanSavedThisSession(false);
    void startCamera("user");
  };

  if (!started) {
    return (
      <ScrollView
        style={[styles.root, { backgroundColor: c.surface }]}
        contentContainerStyle={[
          styles.landingScroll,
          {
            paddingTop: chrome.insets.top + 16,
            paddingBottom: chrome.insets.bottom + 32,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator
      >
        <View style={styles.landingHeader}>
          <Pressable onPress={onExit} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={28} color={c.text} />
          </Pressable>
        </View>

        <View style={[styles.landingCard, { backgroundColor: c.surfaceElevated, borderColor: c.border }]}>
          <View style={[styles.landingIcon, { backgroundColor: c.surfaceMuted }]}>
            <Ionicons name="videocam-outline" size={28} color={c.brandNavy} />
          </View>
          <Text style={[styles.landingTitle, { color: c.text }]}>Live lesson practice</Text>
          <Text style={[styles.landingSub, { color: c.textMuted }]}>
            Rehearse the trainer live-lesson experience solo — camera, board, clips, and
            annotations. Pinch-zoom is live-lesson only. No trainee required.
          </Text>

          <Text style={[styles.label, { color: c.textMuted }]}>Session length</Text>
          <View style={styles.durationGrid} accessibilityRole="radiogroup">
            {DURATIONS_MIN.map((d) => {
              const active = durationMin === d;
              return (
                <Pressable
                  key={d}
                  onPress={() => setDurationMin(d)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.durationChip,
                    {
                      backgroundColor: active ? c.brandNavy : c.surfaceMuted,
                      borderColor: active ? c.brandNavy : c.border,
                    },
                  ]}
                >
                  <Text style={{ color: active ? c.brandTextOn : c.text, fontWeight: "700" }}>
                    {d} min
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={begin}
            style={[styles.primaryBtn, { backgroundColor: c.brandNavy }]}
            accessibilityRole="button"
          >
            <Ionicons name="play" size={20} color={c.brandTextOn} />
            <Text style={[styles.primaryBtnText, { color: c.brandTextOn }]}>Start live practice</Text>
          </Pressable>
        </View>

        <PracticeTrainerGuide />
        <PracticeHistoryList userId={userId} refreshKey={historyRefreshKey} />
      </ScrollView>
    );
  }

  const timerStatus = timerPaused ? "paused" : secondsLeft <= 0 ? "ended" : "running";

  const leadingTools = (
    <View style={styles.leadingRow}>
      {!inClipMode ? (
        <View style={styles.viewToggle}>
          {(
            [
              { id: "video" as const, label: "Video", icon: "videocam-outline" as const },
              { id: "board" as const, label: "Board", icon: "grid-outline" as const },
            ] as const
          ).map((tab) => {
            const active = stage === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => switchStage(tab.id)}
                style={[styles.viewToggleBtn, active && styles.viewToggleBtnActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Ionicons
                  name={tab.icon}
                  size={14}
                  color={active ? meetingTheme.onPrimary : meetingTheme.textSecondary}
                />
                <Text
                  style={[
                    styles.viewToggleText,
                    { color: active ? meetingTheme.onPrimary : meetingTheme.textSecondary },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <MeetingTrainerOverflowMenu
        disabled={capturing}
        onSelect={(id) => {
          if (id === "lock") {
            if (!dualClip) {
              Alert.alert("Lock clips", "Select two clips first to lock playback together.");
              return;
            }
            setLockMode((v) => !v);
            setClipFocusIndex(null);
            haptics.select();
            return;
          }
          if (id === "screenshot") {
            void takeScreenshot();
            return;
          }
          if (id === "gallery") {
            if (localScreenshots.length === 0) {
              Alert.alert("No screenshots", "Capture screenshots during practice first.");
              return;
            }
            setGamePlanOpen(true);
          }
        }}
        items={[
          ...(dualClip && inClipMode
            ? [
                {
                  id: "lock" as const,
                  label: lockMode ? "Unlock clips" : "Lock clips",
                  icon: (lockMode
                    ? "lock-closed"
                    : "lock-open-outline") as keyof typeof Ionicons.glyphMap,
                  active: lockMode,
                },
              ]
            : []),
          {
            id: "screenshot",
            label: capturing ? "Capturing…" : "Take screenshot",
            icon: "camera-outline",
            disabled: capturing,
          },
          {
            id: "gallery",
            label:
              localScreenshots.length > 0
                ? `Screenshots / PDF plan (${localScreenshots.length})`
                : "Screenshots / PDF plan",
            icon: "images-outline",
          },
        ]}
      />
    </View>
  );

  return (
    <View style={styles.sessionRoot}>
      <StatusBar barStyle="light-content" />

      <TimeRemaining
        remainingSeconds={secondsLeft}
        isAuthoritative
        status={timerStatus as "running" | "paused" | "ended" | "waiting"}
        bothUsersJoined
        showCoachControls
        variant="instant"
        timerLabel="Timer"
        topInset={chrome.topChrome}
        alignRight
        leadingTools={leadingTools}
        onPause={() => setTimerPaused(true)}
        onResume={() => setTimerPaused(false)}
        onStart={() => {
          setTimerPaused(false);
          if (secondsLeft <= 0) setSecondsLeft(durationMin * 60);
        }}
      />

      <View
        ref={captureTargetRef}
        collapsable={false}
        style={[
          styles.mainPane,
          {
            paddingTop: chrome.mainPaneTop,
            paddingBottom: chrome.mainPaneBottom,
          },
        ]}
      >
        {stage === "board" ? (
          <View style={styles.board}>
            <AnnotationLayer
              key={`board-${canvasEpoch}`}
              enabled={annotationArmed}
              showRemoteLayer
              commitToRemoteLayer
              tool={tool}
              color={color}
              remoteStrokes={strokes}
              stage="live"
              onStrokeComplete={onStrokeComplete}
            />
          </View>
        ) : null}

        {stage === "video" ? (
          <View style={styles.videoStage} collapsable={false}>
            {showCameraPreview ? (
              <RTCView
                streamURL={streamUrl!}
                style={StyleSheet.absoluteFill}
                objectFit="cover"
                mirror={facingMode === "user"}
                // Above LiveVideoCaptureHost (default zOrder 0). View zIndex is ignored
                // by Android SurfaceView — without this the preview goes black.
                zOrder={1}
              />
            ) : (
              <View style={styles.cameraOff}>
                <Ionicons
                  name={capturing ? "camera" : "videocam-off"}
                  size={40}
                  color={meetingTheme.clipMuted}
                />
                <Text style={styles.cameraOffText}>
                  {capturing
                    ? "Capturing…"
                    : !cameraOn
                      ? "Camera off"
                      : "Starting camera…"}
                </Text>
              </View>
            )}
            <AnnotationLayer
              key={`video-${canvasEpoch}`}
              enabled={annotationArmed}
              showRemoteLayer
              commitToRemoteLayer
              tool={tool}
              color={color}
              remoteStrokes={strokes}
              stage="live"
              onStrokeComplete={onStrokeComplete}
            />
          </View>
        ) : null}

        {stage === "clips" ? (
          <View style={styles.clipsStage}>
            <PracticeClipStage
              uris={clipUris}
              lockMode={lockMode && dualClip}
              clipFocusIndex={clipFocusIndex}
              onToggleExpand={(pane) =>
                setClipFocusIndex((prev) => (prev === pane ? null : pane))
              }
              playingByPane={playingByPane}
              progress={progress}
              durations={durations}
              seekTargetMs={seekTargetMs}
              seekNonce={seekNonce}
              scrubbingByPane={scrubbingByPane}
              onTogglePlay={handleTogglePlay}
              onSeek={handleSeek}
              onLockedTogglePlay={handleLockedTogglePlay}
              onLockedSeek={handleLockedSeek}
              onProgress={(pane, sec) => {
                if (scrubbingByPane[pane] || (lockMode && scrubbingByPane[0])) return;
                setProgress((p) => {
                  const next: [number, number] = [...p];
                  next[pane] = sec;
                  return next;
                });
              }}
              onDuration={(pane, sec) => {
                setDurations((d) => {
                  const next: [number, number] = [...d];
                  next[pane] = sec;
                  return next;
                });
              }}
              onEnded={(pane) => {
                setPlayingByPane((prev) => {
                  const next: [boolean, boolean] = [...prev];
                  if (lockMode) return [false, false];
                  next[pane] = false;
                  return next;
                });
                setProgress((p) => {
                  const next: [number, number] = [...p];
                  next[pane] = durations[pane] || next[pane];
                  return next;
                });
              }}
              annotationArmed={annotationArmed}
              tool={tool}
              color={color}
              strokes={strokes}
              canvasEpoch={canvasEpoch}
              onStrokeComplete={onStrokeComplete}
              zoomGesturesEnabled={false}
              capturing={capturing}
              onOpenPicker={() => setPickerOpen(true)}
            />
          </View>
        ) : null}
      </View>

      {/* Local camera strip during clips — mirrors live-lesson video strip. */}
      {inClipMode && streamUrl && cameraOn && !cameraStripCollapsed ? (
        <View
          style={[styles.clipPip, { bottom: chrome.pipSafeBottom }]}
          pointerEvents="box-none"
        >
          <View style={styles.pip} collapsable={false}>
            <RTCView
              streamURL={streamUrl}
              style={styles.pipVideo}
              objectFit="cover"
              mirror={facingMode === "user"}
              zOrder={2}
            />
          </View>
        </View>
      ) : null}

      {toolbarOpen ? (
        <AnnotationToolbar
          tool={tool}
          strokeColor={color}
          onToolChange={setTool}
          onColorChange={setColor}
          drawingEnabled={annotationArmed}
          onToggleDrawing={handleAnnotationToolbarDrawingToggle}
          onClear={resetCanvas}
          onUndo={undo}
          canUndo={canUndo}
          bottomOffset={chrome.annotationToolbarBottom}
          onLayoutHeight={setToolbarHeight}
        />
      ) : null}

      <ActionButtons
        isTrainer
        bottomInset={chrome.bottomChrome}
        onEndCall={confirmExit}
        inClipMode={inClipMode}
        onExitClipMode={inClipMode ? exitClipMode : undefined}
        onOpenClipPicker={!inClipMode ? () => setPickerOpen(true) : undefined}
        annotationArmed={annotationArmed}
        onToggleDrawing={handleAnnotationToggle}
        onScreenshot={() => void takeScreenshot()}
        screenshotCapturing={capturing}
        onToggleBigVideo={
          dualClip && inClipMode
            ? () =>
                setClipFocusIndex((prev) =>
                  prev == null ? 0 : prev === 0 ? 1 : null
                )
            : undefined
        }
        bigVideoActive={clipFocusIndex != null}
        onToggleCameraStrip={
          inClipMode
            ? () => setCameraStripCollapsed((v) => !v)
            : undefined
        }
        cameraStripCollapsed={cameraStripCollapsed}
        onLayoutHeight={(h) => {
          if (Math.abs(h - actionBarHeight) > 2) setActionBarHeight(h);
        }}
        mediaOverride={{
          micEnabled: micOn,
          cameraEnabled: cameraOn,
          toggleMute,
          toggleCamera,
          switchCamera,
        }}
      />

      <ClipPickerModal
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        audience="trainer"
        selectedClipIds={selectedClips.map((clip) => String(clipIdOf(clip)))}
        onDone={(clips) => {
          const withUrl = clips.slice(0, 2).filter((clip) => !!getClipPlaybackUrl(clip));
          if (withUrl.length === 0) {
            Alert.alert(
              "Clips unavailable",
              "Those clips have no playable URL. Try another clip from your locker."
            );
            return;
          }
          if (withUrl.length < clips.length) {
            Alert.alert(
              "Some clips skipped",
              "One or more selected clips could not be loaded and were skipped."
            );
          }
          setSelectedClips(withUrl);
          setPickerOpen(false);
          resetCanvas();
          setPlayingByPane([false, false]);
          setProgress([0, 0]);
          setDurations([0, 0]);
          setSeekTargetMs([null, null]);
          setSeekNonce([0, 0]);
          setClipFocusIndex(null);
          setLockMode(false);
          setStage("clips");
        }}
      />

      <PracticeGamePlanSheet
        visible={gamePlanOpen}
        onClose={() => setGamePlanOpen(false)}
        userId={userId}
        durationMin={durationMin}
        screenshotUris={localScreenshots}
        clips={practiceClipsMeta}
        sessionStartedAt={sessionStartedAt}
        trainerName={practiceTrainerName}
        trainerAbout={practiceTrainerAbout}
        trainerSpecialty={practiceTrainerSpecialty}
        trainerImageKey={practiceTrainerImageKey}
        onRemoveScreenshot={(uri) =>
          setLocalScreenshots((prev) => prev.filter((u) => u !== uri))
        }
        onSaved={(pdfUri) => {
          setPlanSavedThisSession(true);
          setHistoryRefreshKey((k) => k + 1);
          setSavedPdfViewer({
            uri: pdfUri,
            title: "Practice PDF plan",
          });
          setGamePlanOpen(false);
        }}
      />

      <LockerViewerModal
        visible={!!savedPdfViewer && !gamePlanOpen}
        uri={savedPdfViewer?.uri ?? ""}
        title={savedPdfViewer?.title ?? "Practice PDF plan"}
        mode="pdf"
        onClose={() => setSavedPdfViewer(null)}
      />

      {/* Capture RTCView only while shooting — a second SurfaceView of the same
          stream sits above the preview (View zIndex is ignored on Android). */}
      {stage === "video" && capturing ? (
        <LiveVideoCaptureHost stream={stream} captureRef={liveCaptureRef} />
      ) : null}
      <ScreenshotCompositeHost
        frameUris={compositeFrameUris}
        captureRef={compositeHostRef}
        onLayout={() => undefined}
        onFramesReady={() => {
          compositeReadyResolveRef.current?.();
          compositeReadyResolveRef.current = null;
        }}
      />
    </View>
  );
}

function useStyles() {
  return useThemedStyles((theme) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: theme.surface },
      landingScroll: {
        flexGrow: 1,
        paddingHorizontal: space.md,
      },
      landingHeader: {
        flexDirection: "row",
        alignItems: "center",
        marginBottom: space.md,
      },
      landingCard: {
        borderRadius: radii.lg,
        borderWidth: 1,
        paddingHorizontal: space.lg,
        paddingVertical: space.xl,
        alignItems: "center",
        gap: space.sm,
      },
      landingIcon: {
        width: 56,
        height: 56,
        borderRadius: 28,
        alignItems: "center",
        justifyContent: "center",
        marginBottom: space.xs,
      },
      landingTitle: { ...typography.titleMd, fontWeight: "800", textAlign: "center" },
      landingSub: {
        ...typography.bodyMd,
        textAlign: "center",
        lineHeight: 22,
        marginBottom: space.md,
      },
      label: {
        ...typography.bodySm,
        fontWeight: "700",
        textTransform: "uppercase",
        alignSelf: "flex-start",
        marginBottom: space.sm,
      },
      durationGrid: {
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 10,
        width: "100%",
        marginBottom: space.lg,
      },
      durationChip: {
        width: "47%",
        flexGrow: 1,
        paddingVertical: 14,
        borderRadius: radii.md,
        borderWidth: 1,
        alignItems: "center",
      },
      primaryBtn: {
        width: "100%",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        paddingVertical: 14,
        borderRadius: radii.md,
      },
      primaryBtnText: { fontSize: 16, fontWeight: "700" },

      sessionRoot: {
        flex: 1,
        backgroundColor: meetingTheme.background,
      },
      mainPane: {
        flex: 1,
        paddingHorizontal: 12,
      },
      leadingRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
      },
      viewToggle: {
        flexDirection: "row",
        gap: 4,
        padding: 3,
        borderRadius: 10,
        backgroundColor: meetingTheme.scrim,
      },
      viewToggleBtn: {
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 8,
      },
      viewToggleBtnActive: {
        backgroundColor: meetingTheme.navy,
      },
      viewToggleText: { fontSize: 12, fontWeight: "700" },
      board: {
        flex: 1,
        backgroundColor: meetingTheme.white,
        borderRadius: 16,
        overflow: "hidden",
        borderWidth: 1,
        borderColor: meetingTheme.border,
      },
      videoStage: {
        flex: 1,
        borderRadius: 16,
        // SurfaceView + overflow:hidden → black preview on many Android OEMs.
        overflow: Platform.OS === "ios" ? "hidden" : "visible",
        backgroundColor: meetingTheme.surface,
      },
      cameraOff: {
        ...StyleSheet.absoluteFillObject,
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        backgroundColor: meetingTheme.surface,
      },
      cameraOffText: { color: meetingTheme.clipMuted, fontWeight: "600" },
      clipPip: {
        position: "absolute",
        right: 14,
        zIndex: 30,
        elevation: 30,
      },
      pip: {
        width: 96,
        height: 128,
        borderRadius: 10,
        overflow: Platform.OS === "ios" ? "hidden" : "visible",
        borderWidth: 1,
        borderColor: meetingTheme.border,
        backgroundColor: meetingTheme.surface,
      },
      pipVideo: { width: "100%", height: "100%" },
      clipsStage: { flex: 1 },
    })
  );
}
