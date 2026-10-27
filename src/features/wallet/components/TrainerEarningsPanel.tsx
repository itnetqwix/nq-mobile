import React from "react";
import { useQuery } from "@tanstack/react-query";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { space } from "../../../theme";
import { StaggerIn } from "../../../components/ui";
import { queryKeys } from "../../../lib/queryKeys";
import { useCurrencyFormatter } from "../../../lib/intl";
import { fetchTrainerEarnings } from "../walletApi";
import { TrainerTipsCard } from "../../tips/TrainerTipsCard";
import { TrainerWithdrawSection } from "./TrainerWithdrawSection";
import { WalletBalanceCard } from "./WalletBalanceCard";

export function TrainerEarningsPanel() {
  const { t  } = useAppTranslation();
  const fmt = useCurrencyFormatter();
  const { data: earnings, isLoading } = useQuery({
    queryKey: queryKeys.wallet.earnings,
    queryFn: fetchTrainerEarnings,
  });

  const pinSet = Boolean(earnings?.pinSet);
  const currency = earnings?.currency;
  const pendingRelease = fmt(earnings?.balances?.pending_release ?? 0, { currency });
  const pendingPayout = fmt(earnings?.balances?.pending_payout ?? 0, { currency });

  return (
    <>
    <WalletBalanceCard
      label={t("wallet.withdraw.availableLabel", { defaultValue: "Available balance" })}
      amount={earnings?.balances?.available ?? 0}
      formatAmount={(value) => fmt(value, { currency })}
      pinSet={pinSet}
      loading={isLoading}
      rows={[
        {
          label: t("wallet.withdraw.pendingRelease", { defaultValue: "Pending release" }),
          value: pendingRelease,
        },
        {
          label: t("wallet.withdraw.pendingPayout", { defaultValue: "Pending payout" }),
          value: pendingPayout,
        },
      ]}
    />

    <StaggerIn index={1} style={{ marginBottom: space.md }}>
      <TrainerWithdrawSection />
    </StaggerIn>
    <StaggerIn index={2}>
      <TrainerTipsCard />
    </StaggerIn>
    </>
  );
}
