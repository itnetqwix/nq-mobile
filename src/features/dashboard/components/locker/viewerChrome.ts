/**
 * Whether the viewer's top bar (with the close button) is faded out. It follows the
 * player controls, but never while loading or failed: iOS has no back key, so the
 * close button is the way out.
 */
export function viewerTopBarHidden(state: {
  controlsHidden: boolean;
  loading: boolean;
  error: boolean;
}): boolean {
  return state.controlsHidden && !state.loading && !state.error;
}
