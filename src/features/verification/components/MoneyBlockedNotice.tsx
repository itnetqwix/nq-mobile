import React from "react";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Banner } from "../../../components/ui";

/** Why an expert who is not approved yet sees no wallet PIN, withdrawal or payout controls. */
export function MoneyBlockedNotice() {
  const { t } = useAppTranslation();
  return (
    <Banner
      tone="warning"
      title={t("wallet.moneyBlocked.title")}
      description={t("wallet.moneyBlocked.body")}
    />
  );
}
