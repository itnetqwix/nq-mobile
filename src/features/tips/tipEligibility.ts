import { normalizeSessionStatus } from "../../lib/sessions/sessionUtils";
import { hasViewerRated } from "../../lib/sessions/sessionRatingUtils";

/** Mirrors `getTipEligibility` in nq-backend-main `sessionTipService.ts`. */
export type TipEligibility = {
  eligible: boolean;
  code:
    | "TIPS_DISABLED"
    | "SESSION_CANCELLED"
    | "LESSON_NOT_HELD"
    | "SESSION_NOT_COMPLETE"
    | "TIP_BLOCKED_DISPUTE"
    | "TIP_WINDOW_CLOSED"
    | null;
  reason: string | null;
  windowEndsAt: string | null;
};

export type TipSummary = {
  count: number;
  totalMinor: number;
  currency: string | null;
  lastTipAt: string | null;
  hasRefunded: boolean;
};

type Row = Record<string, any> | null | undefined;

/** Reasons worth telling the trainee; the others just hide the button. */
const EXPLAINED_CODES = new Set(["TIP_BLOCKED_DISPUTE", "TIP_WINDOW_CLOSED", "LESSON_NOT_HELD"]);

export function canSendTip(session: Row, isTrainer: boolean): boolean {
  if (!session || isTrainer) return false;
  const e = session.tipEligibility as TipEligibility | undefined;
  // Rows from an older API have no tipEligibility; the server quote still enforces the rule.
  if (!e) return normalizeSessionStatus(session.status) === "completed";
  return e.eligible;
}

export function tipBlockedNote(session: Row, isTrainer: boolean): string | null {
  const e = session?.tipEligibility as TipEligibility | undefined;
  if (isTrainer || !e || e.eligible || !e.code || !EXPLAINED_CODES.has(e.code)) return null;
  return e.reason;
}

/** Rated, eligible, not yet tipped: the dashboard may show one tip prompt for it. */
export function shouldOfferTipPrompt(session: Row, isTrainer: boolean, now = Date.now()): boolean {
  if (!session || isTrainer) return false;
  const e = session.tipEligibility as TipEligibility | undefined;
  const summary = session.tipSummary as TipSummary | undefined;
  if (!e?.eligible || !summary || summary.count > 0) return false;
  if (!hasViewerRated(session, false)) return false;
  const ends = e.windowEndsAt ? new Date(e.windowEndsAt).getTime() : NaN;
  return Number.isFinite(ends) && ends > now;
}
