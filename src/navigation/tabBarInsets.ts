/** Height of the tab bar content row (excluding safe area). */
export const FLOATING_TAB_BAR_HEIGHT = 56;
/** Legacy constant — fixed bar sits flush on the bottom edge. */
export const FLOATING_TAB_BAR_BOTTOM_GAP = 0;
/** Legacy constant — fixed bar spans full width. */
export const FLOATING_TAB_BAR_HORIZONTAL_INSET = 0;

const SCROLL_CLEARANCE_BELOW_BAR = 8;

/** Scroll padding so list content clears the fixed tab bar. */
export function floatingTabBarBottomInset(safeBottom: number): number {
  return safeBottom + FLOATING_TAB_BAR_HEIGHT + SCROLL_CLEARANCE_BELOW_BAR;
}

/** Overlay inset for tab scenes — 0 when the bar is `display: none` (chat, etc.). */
export function tabBarOverlayInset(hidden: boolean, safeBottom: number): number {
  return hidden ? 0 : floatingTabBarBottomInset(safeBottom);
}
