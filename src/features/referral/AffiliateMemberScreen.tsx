import React from "react";
import { useNavigation } from "@react-navigation/native";

import { ScreenContainer } from "../../components/ui";
import { openHomeStackScreen } from "../../navigation/openShellSurface";
import { PartnerProgramPanel } from "./PartnerProgramPanel";

/** Settings > Be an Affiliate Member: apply and see status; once approved, jump to the Friends Affiliate tab. */
export function AffiliateMemberScreen() {
  const navigation = useNavigation();
  return (
    <ScreenContainer scroll={false} padding={0}>
      <PartnerProgramPanel
        variant="settings"
        onOpenDashboard={() => openHomeStackScreen(navigation as never, "DashboardFeature", { featureId: "friends", friendsTab: "earn" })}
      />
    </ScreenContainer>
  );
}
