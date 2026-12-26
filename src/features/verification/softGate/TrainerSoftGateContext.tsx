import React, { createContext, useContext, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../../auth/context/AuthContext";
import { AccountType } from "../../../constants/accountType";
import {
  getVerificationStatus,
  isTrainerSoftGateFromStatus,
  locksTrainerTabs,
  type OnboardingStatus,
  type ReviewStatus,
} from "../verificationApi";
import { queryKeys } from "../../../lib/queryKeys";

type SoftGateContextValue = {
  loading: boolean;
  softGate: boolean;
  /** Sessions, Chats and Capture are locked. Off for a soft-gated expert still in grace. */
  tabsLocked: boolean;
  /** No wallet PIN, withdrawals or payout changes until the expert is approved. */
  moneyBlocked: boolean;
  reviewStatus: ReviewStatus | null;
  feedbackMessage: string;
  rejectionReason: string;
  payoutsReady: boolean;
  status: OnboardingStatus | null;
  refetch: () => void;
};

const SoftGateContext = createContext<SoftGateContextValue>({
  loading: false,
  softGate: false,
  tabsLocked: false,
  moneyBlocked: false,
  reviewStatus: null,
  feedbackMessage: "",
  rejectionReason: "",
  payoutsReady: true,
  status: null,
  refetch: () => undefined,
});

export function TrainerSoftGateProvider({ children }: { children: React.ReactNode }) {
  const { status: authStatus, accountType, user } = useAuth();
  const qc = useQueryClient();
  const isTrainer =
    accountType === AccountType.TRAINER || user?.account_type === AccountType.TRAINER;
  const enabled = authStatus === "signedIn" && isTrainer;

  const q = useQuery({
    queryKey: queryKeys.verification.status,
    queryFn: getVerificationStatus,
    enabled,
    refetchInterval: (query) => {
      const s = query.state.data;
      if (!s) return false;
      if (isTrainerSoftGateFromStatus(s) || s.money_blocked) return 30_000;
      return false;
    },
  });

  const value = useMemo<SoftGateContextValue>(() => {
    const s = q.data ?? null;
    return {
      loading: enabled && q.isLoading,
      softGate: enabled && isTrainerSoftGateFromStatus(s),
      tabsLocked: enabled && locksTrainerTabs(s),
      moneyBlocked: enabled && s?.money_blocked === true,
      reviewStatus: (s?.review_status as ReviewStatus | null) ?? null,
      feedbackMessage: s?.feedback_message || "",
      rejectionReason: s?.rejection_reason || "",
      payoutsReady: true, // KYC process removed
      status: s,
      refetch: () => {
        void qc.invalidateQueries({ queryKey: queryKeys.verification.status });
      },
    };
  }, [enabled, q.data, q.isLoading, qc]);

  return <SoftGateContext.Provider value={value}>{children}</SoftGateContext.Provider>;
}

export function useTrainerSoftGate() {
  return useContext(SoftGateContext);
}

/** Surfaces allowed while soft-gated (Locker profile + Settings + schedule setup). */
export const SOFT_GATE_ALLOWED_SURFACES = new Set([
  "settings",
  "editProfile",
  "professionalProfile",
  "trainerSchedule",
  "reportIssue",
  "supportChat",
  // Leaving must never depend on being approved (App Store guideline 5.1.1(v)).
  "hibernateAccount",
  "deleteAccount",
]);
