import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import { track } from "../../lib/analytics";
import { canPurchaseLockerPlans } from "../../config/storePolicy";
import { PlanSheet } from "./components/PlanSheet";

/** Why the sheet opened; drives the headline so the copy matches the user's moment. */
export type PlanOpenReason =
  | "default"
  | "storageFull"
  | "uploadBlocked"
  | "recording"
  | "pastDue"
  | "nextTier"
  | "endingSoon"
  | "winBack";

type Ctx = {
  openPlans: (reason?: PlanOpenReason, suggestedPlanId?: string | null) => void;
  /** True while the purchase sheet is on screen (other sheets must not stack on it). */
  isOpen: boolean;
};

const PlanSheetContext = createContext<Ctx>({ openPlans: () => {}, isOpen: false });

export function PlanSheetProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{
    visible: boolean;
    reason: PlanOpenReason;
    suggestedPlanId: string | null;
  }>({
    visible: false,
    reason: "default",
    suggestedPlanId: null,
  });
  const openPlans = useCallback((reason: PlanOpenReason = "default", suggestedPlanId: string | null = null) => {
    // iOS: no in-app plan purchase (Guideline 3.1.1) — never open the sheet.
    if (!canPurchaseLockerPlans()) return;
    track("plan_sheet_opened", { props: { reason, suggestedPlanId } });
    setState({ visible: true, reason, suggestedPlanId });
  }, []);
  const value = useMemo(() => ({ openPlans, isOpen: state.visible }), [openPlans, state.visible]);

  return (
    <PlanSheetContext.Provider value={value}>
      {children}
      <PlanSheet
        visible={state.visible}
        reason={state.reason}
        suggestedPlanId={state.suggestedPlanId}
        onClose={() => setState((s) => ({ ...s, visible: false }))}
      />
    </PlanSheetContext.Provider>
  );
}

export function usePlanSheet(): Ctx {
  return useContext(PlanSheetContext);
}
