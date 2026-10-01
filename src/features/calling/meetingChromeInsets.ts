/** Heights reserved for bottom chrome so video never sits under controls. */
export const ACTION_BAR_HEIGHT = 38;
/** Slim web-parity dock (~28 play + padding) + gap above action bar. */
export const CLIP_TIMELINE_HEIGHT = 48;
export const TOP_CHROME_HEIGHT = 38;
/** Web `--meeting-stage-top` parity: black band above video for timer/tools. */
export const STAGE_TOP_CLEARANCE = 46;
/** Height of the DualVideoStrip shown below clips in clip mode. */
export const DUAL_VIDEO_STRIP_HEIGHT = 102;
/** Default single-row annotation toolbar height before onLayout measurement. */
export const ANNOTATION_TOOLBAR_HEIGHT = 44;

export type MeetingChromeInsetInput = {
  safeTop: number;
  safeBottom: number;
  inClipMode?: boolean;
  /** Timeline is docked inside the clip frame (not floating). */
  inlineClipControls?: boolean;
  annotationToolbarOpen?: boolean;
  annotationToolbarHeight?: number;
  actionBarHeight?: number;
  dualInlineClipControls?: boolean;
};

/** Pure chrome math — testable without SafeAreaProvider / RN. */
export function computeMeetingChromeInsets(input: MeetingChromeInsetInput) {
  const inClipMode = input.inClipMode ?? false;
  const inlineClipControls = input.inlineClipControls ?? false;
  const actionBarHeight = input.actionBarHeight ?? ACTION_BAR_HEIGHT;
  const annotationToolbarOpen = input.annotationToolbarOpen ?? false;
  const annotationToolbarHeight =
    input.annotationToolbarHeight ?? ANNOTATION_TOOLBAR_HEIGHT;
  // dualInlineClipControls is still accepted for callers; timeline is inside the stage
  // so it must not add a second reserve when the annotation toolbar is open.

  const bottomChrome = input.safeBottom + 8;
  const actionReserve = actionBarHeight + 10;
  /** Always reserve timeline for floating PIPs in clip mode (inline docks still occupy the stage bottom). */
  const clipTimelineReserve = inClipMode ? CLIP_TIMELINE_HEIGHT + 8 : 0;
  const floatingClipReserve =
    inClipMode && !inlineClipControls ? clipTimelineReserve : 0;
  const videoStripReserve = 0;
  const annotationReserve = annotationToolbarOpen
    ? annotationToolbarHeight + 4
    : 0;
  const bottomStackReserve = annotationReserve;

  const pipSafeBottom =
    bottomChrome + actionReserve + bottomStackReserve + clipTimelineReserve;
  const cameraStripCollapsedBottom = bottomChrome + 6;
  const mainPaneBottomInClip =
    bottomChrome +
    actionReserve +
    bottomStackReserve +
    floatingClipReserve +
    videoStripReserve;

  return {
    topChrome: input.safeTop + 6,
    bottomChrome,
    clipControlsBottom: bottomChrome + actionReserve + floatingClipReserve + 6,
    pipSafeBottom,
    cameraStripCollapsedBottom,
    mainPaneTop: input.safeTop + STAGE_TOP_CLEARANCE,
    mainPaneBottom: inClipMode ? mainPaneBottomInClip : pipSafeBottom,
    annotationToolbarBottom: bottomChrome + actionReserve + 4,
    bottomStackReserve,
    actionReserve,
    clipTimelineReserve,
  };
}
