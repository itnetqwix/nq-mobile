type PipTapState = {
  disabled?: boolean;
  isHidden: boolean;
  focusOnTap: boolean;
  onFocus?: (() => void) | undefined;
};

/** A focusable camera tile must own a stationary tap as well as drag gestures. */
export function shouldCapturePipTap(state: PipTapState): boolean {
  return (
    !state.disabled &&
    !state.isHidden &&
    state.focusOnTap &&
    typeof state.onFocus === "function"
  );
}
