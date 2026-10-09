import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";
import { idempotencyHeaders } from "../../lib/idempotency";

export type TipFundingSource = "wallet" | "card";

export type TipQuote = {
  currency: string;
  sessionSubtotalMinor: number;
  maxPercentOfSession: number;
  capMinor: number;
  usedMinor: number;
  remainingMinor: number;
  minTipMinor: number;
  presets: Array<{ percent: number; amountMinor: number }>;
  breakdown?: {
    tipMinor: number;
    processingFeeMinor: number;
    chargeTotalMinor: number;
    commissionMinor: number;
    trainerNetMinor: number;
  };
};

export type SessionTip = {
  id: string;
  sessionId: string;
  traineeName: string;
  tipMinor: number;
  trainerNetMinor: number;
  chargeTotalMinor: number;
  currency: string;
  fundingSource: TipFundingSource;
  status: "pending" | "succeeded" | "failed" | "refunded" | "cancelled";
  createdAt: string;
  refundedAt?: string | null;
  client_secret?: string;
};

export type TipPage = {
  items: SessionTip[];
  page: number;
  limit: number;
  total: number;
  totals: Array<{ currency: string; netMinor: number; count: number }>;
};

function unwrap<T>(res: { data?: unknown }): T {
  return ((res.data as { data?: T })?.data ?? res.data) as T;
}

export async function fetchTipQuote(params: {
  sessionId: string;
  amountMinor?: number;
  fundingSource?: TipFundingSource;
}): Promise<TipQuote> {
  return unwrap<TipQuote>(await apiClient.get(API_ROUTES.wallet.sessionTipQuote, { params }));
}

export async function createSessionTip(
  body: {
    sessionId: string;
    amountMinor: number;
    fundingSource: TipFundingSource;
    pinSessionToken?: string;
  },
  idempotencyKey: string
): Promise<SessionTip> {
  return unwrap<SessionTip>(
    await apiClient.post(API_ROUTES.wallet.sessionTips, body, {
      headers: idempotencyHeaders(idempotencyKey),
    })
  );
}

export async function confirmSessionTip(id: string): Promise<SessionTip> {
  return unwrap<SessionTip>(await apiClient.post(API_ROUTES.wallet.sessionTipConfirm(id)));
}

export async function fetchReceivedTips(page = 1, limit = 10): Promise<TipPage> {
  return unwrap<TipPage>(
    await apiClient.get(API_ROUTES.wallet.sessionTipsReceived, { params: { page, limit } })
  );
}

/** Succeeded and refunded tips on one session that the viewer sent or received. */
export async function fetchSessionTips(sessionId: string): Promise<SessionTip[]> {
  return unwrap<SessionTip[]>(await apiClient.get(API_ROUTES.wallet.sessionTipsForSession(sessionId)));
}

export type TranscriptSegment = { start: number; end: number; text: string };

export type SessionTranscriptInfo = {
  status: "off" | "queued" | "processing" | "ready" | "failed" | "deleted";
  myConsent: boolean;
  otherConsent: boolean;
  transcript: {
    language: string | null;
    durationSeconds: number;
    segments: TranscriptSegment[];
    fullText: string;
  } | null;
};

export async function fetchTranscript(bookingId: string): Promise<SessionTranscriptInfo> {
  return unwrap<SessionTranscriptInfo>(
    await apiClient.get(API_ROUTES.wallet.sessionTranscript(bookingId))
  );
}

export async function setTranscriptConsent(
  bookingId: string,
  consent: boolean
): Promise<SessionTranscriptInfo> {
  return unwrap<SessionTranscriptInfo>(
    await apiClient.put(API_ROUTES.wallet.sessionTranscriptConsent(bookingId), { consent })
  );
}

export function formatMinor(minor: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(minor / 100);
  } catch {
    return `$${(minor / 100).toFixed(2)}`;
  }
}

export function formatTimestamp(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const mm = String(m).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}
