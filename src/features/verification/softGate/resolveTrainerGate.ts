/** Which screen a signed-in expert should see. */
export function resolveTrainerGate(state: {
  softGateLoading: boolean;
  softGate: boolean;
  needsProfileSetup: boolean;
  verificationRequired: boolean;
  /** The expert tapped "Start verification". */
  startRequested?: boolean;
}): "wait" | "profileSetup" | "wizard" | "app" {
  if (state.startRequested) return "wizard";
  if (state.softGate) return "app";
  if (!state.needsProfileSetup && !state.verificationRequired) return "app";
  // A pending expert belongs in the app; do not flash setup before we know which they are.
  if (state.softGateLoading) return "wait";
  return state.needsProfileSetup ? "profileSetup" : "wizard";
}
