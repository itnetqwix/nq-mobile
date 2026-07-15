/**
 * Departure Stay/End prompt gating (pure — no RN).
 */

/** Leaver must never see Stay/End — only the partner pending response. */
export function shouldShowDeparturePrompt(args: {
  myUserId: string;
  departedUserId?: string | null;
}): boolean {
  const departed = String(args.departedUserId ?? "").trim();
  if (!departed) return true;
  return departed !== String(args.myUserId);
}
