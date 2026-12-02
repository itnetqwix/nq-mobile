import { apiClient } from "../../../api/client";
import { API_ROUTES } from "../../../config/apiRoutes";
import { unwrapApiData } from "../../../lib/http/unwrapApiData";

export type PointsBalance = {
  balance: number;
  redeemBlockPoints: number;
  minRedeemPoints: number;
  pointsPerDollar: number;
  redeemableBlocks: number;
  redeemablePoints: number;
  walletCreditPerBlock: number;
  redeemStepPoints?: number;
  maxRedeemPoints?: number;
  maxRedeemDollars?: number;
  dailyCapDollars?: number;
  monthlyCapDollars?: number;
  remainingTodayDollars?: number;
  remainingMonthDollars?: number;
  dailyResetsAt?: string;
  canRedeem?: boolean;
  reason?: string | null;
  lifetimeEarned?: number;
  milestone?: { current: number; next: number | null; progress: number; level: number };
  expiresAt?: string | null;
  configVersion?: number;
};

export type PointsLedgerEntry = {
  _id: string;
  action_key: string;
  points: number;
  balance_after: number;
  reference_type: string;
  createdAt?: string;
  metadata?: Record<string, unknown>;
  label?: string;
};

export type EarnRule = {
  actionKey: string;
  label: string;
  description: string;
  points: number;
};

/** Platform tag the server uses to evaluate per-platform toggles. */
const PLATFORM = "mobile";

export type PointsFeatures = {
  master: boolean;
  earn: { lessons: boolean; reviews: boolean; gamePlan: boolean; referral: boolean };
  redeem: boolean;
  hub: boolean;
  homeChip: boolean;
  earnedFeedback: boolean;
  milestones: boolean;
  expiry: boolean;
  offMessage: string;
  configVersion: number;
};

export async function fetchPointsFeatures(): Promise<PointsFeatures> {
  const res = await apiClient.get(API_ROUTES.points.features, { params: { platform: PLATFORM } });
  return unwrapApiData<PointsFeatures>(res);
}

export async function fetchPointsBalance(): Promise<PointsBalance | null> {
  const res = await apiClient.get(API_ROUTES.points.balance, { params: { platform: PLATFORM } });
  return unwrapApiData<PointsBalance>(res);
}

export async function fetchPointsCatalog(): Promise<{
  redemption: Record<string, number>;
  earnRules: EarnRule[];
  milestones?: number[];
  expiry?: { months: number } | null;
  referralNote?: string;
} | null> {
  const res = await apiClient.get(API_ROUTES.points.catalog);
  return unwrapApiData(res);
}

export type PointsLedgerFilter = "all" | "earned" | "redeemed";

export async function fetchPointsLedger(page = 1, limit = 25, type: PointsLedgerFilter = "all") {
  const res = await apiClient.get(API_ROUTES.points.ledger, {
    params: { page, limit, ...(type !== "all" ? { type } : {}) },
  });
  return unwrapApiData<{
    entries: PointsLedgerEntry[];
    total: number;
    totalPages?: number;
  }>(res);
}

export async function fetchPointsEarnedForBooking(bookingId: string) {
  const res = await apiClient.get(`${API_ROUTES.points.ledger.replace(/\/ledger$/, "")}/session/${bookingId}`);
  return unwrapApiData<{ total: number; entries: { actionKey: string; points: number }[] }>(res);
}

/** `idempotencyKey` makes retries / double taps safe: the server returns the first result instead of redeeming twice. */
export async function postRedeemPoints(points: number, idempotencyKey: string) {
  const res = await apiClient.post(
    API_ROUTES.points.redeem,
    { points },
    { headers: { "Idempotency-Key": idempotencyKey }, params: { platform: PLATFORM } }
  );
  return unwrapApiData<{
    pointsSpent: number;
    walletCreditDollars: number;
    balance: number;
    /** True when a large redemption is waiting for review; points stay in the balance. */
    underReview?: boolean;
  }>(res);
}
