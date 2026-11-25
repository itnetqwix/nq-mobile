import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import { canPurchaseLockerPlans } from "../../config/storePolicy";
import { PlanSheet } from "./components/PlanSheet";

/** Why the sheet opened; drives the headline so the copy matches the user's moment. */
export type PlanOpenReason = "default" | "storageFull" | "uploadBlocked" | "recording" | "pastDue";

type Ctx = { openPlans: (reason?: PlanOpenReason) => void };

const PlanSheetContext = createContext<Ctx>({ openPlans: () => {} });

export function PlanSheetProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ visible: boolean; reason: PlanOpenReason }>({
    visible: false,
    reason: "default",
  });
  const openPlans = useCallback((reason: PlanOpenReason = "default") => {
    // iOS: no in-app plan purchase (Guideline 3.1.1) — never open the sheet.
    if (!canPurchaseLockerPlans()) return;
    setState({ visible: true, reason });
  }, []);
  const value = useMemo(() => ({ openPlans }), [openPlans]);

  return (
    <PlanSheetContext.Provider value={value}>
      {children}
      <PlanSheet
        visible={state.visible}
        reason={state.reason}
        onClose={() => setState((s) => ({ ...s, visible: false }))}
      />
    </PlanSheetContext.Provider>
  );
}

export function usePlanSheet(): Ctx {
  return useContext(PlanSheetContext);
}
