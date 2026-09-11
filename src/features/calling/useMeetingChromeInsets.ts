import { useSafeAreaInsets } from "react-native-safe-area-context";

import { computeMeetingChromeInsets } from "./meetingChromeInsets";

export {
  ACTION_BAR_HEIGHT,
  ANNOTATION_TOOLBAR_HEIGHT,
  CLIP_TIMELINE_HEIGHT,
  DUAL_VIDEO_STRIP_HEIGHT,
  STAGE_TOP_CLEARANCE,
  TOP_CHROME_HEIGHT,
  computeMeetingChromeInsets,
  type MeetingChromeInsetInput,
} from "./meetingChromeInsets";

/** Shared safe-area offsets for in-call floating chrome (notch, Dynamic Island, home bar). */
export function useMeetingChromeInsets(options?: {
  inClipMode?: boolean;
  /** Timeline is docked inside the clip frame (not floating) — reclaim bottom gap. */
  inlineClipControls?: boolean;
  /** Trainer annotation toolbar is visible — reserve measured height above action bar. */
  annotationToolbarOpen?: boolean;
  annotationToolbarHeight?: number;
  /** Measured ActionButtons row height (trainer row may wrap). */
  actionBarHeight?: number;
  /** Dual inline clip timelines — reserve extra space when annotation toolbar is open. */
  dualInlineClipControls?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const computed = computeMeetingChromeInsets({
    safeTop: insets.top,
    safeBottom: insets.bottom,
    inClipMode: options?.inClipMode,
    inlineClipControls: options?.inlineClipControls,
    annotationToolbarOpen: options?.annotationToolbarOpen,
    annotationToolbarHeight: options?.annotationToolbarHeight,
    actionBarHeight: options?.actionBarHeight,
    dualInlineClipControls: options?.dualInlineClipControls,
  });

  return {
    insets,
    ...computed,
  };
}
