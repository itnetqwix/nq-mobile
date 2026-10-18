import { Alert } from "react-native";
import { fetchWalletBalance, fetchWalletConfig } from "../../features/wallet/walletApi";

function formatUsd(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(Math.max(0, amount));
}

/** Defer past Alert dismissal so the booking Modal can process the next step on iOS. */
function resolveAfterAlert(resolve: (value: boolean) => void, value: boolean) {
  setTimeout(() => resolve(value), 50);
}

/**
 * Soft guard before the payment step: if wallet pay is enabled and balance
 * is below the lesson price, offer top-up without blocking card payment.
 *
 * @param priceDollars Lesson total including fees/taxes when known (quote charge total).
 */
export async function confirmProceedToPaymentIfWalletShort(
  priceDollars: number,
  onAddFunds?: (shortfall: number) => void,
  billingCountry?: string
): Promise<boolean> {
  const required = Math.max(0, Number(priceDollars) || 0);
  if (required <= 0) return true;
  try {
    const [balance, config] = await Promise.all([
      fetchWalletBalance(),
      fetchWalletConfig(billingCountry),
    ]);
    const walletEnabled = config?.walletPayEnabled !== false && config?.enabled !== false;
    if (!walletEnabled) return true;

    const available = balance?.balances?.available ?? 0;
    if (available >= required) return true;

    const shortfall = Math.max(0, required - available);
    return await new Promise<boolean>((resolve) => {
      // Decision alert, kept as Alert.alert (not a toast/ConfirmSheet): shared by both the
      // scheduled and instant-lesson wizards' page-sheet Modals, where it's already proven
      // to render correctly (see resolveAfterAlert above) — the modal-gated exception for
      // this pass, parallel to the wallet feature's PinVerifyModal.
      Alert.alert(
        "Wallet balance",
        `You have ${formatUsd(available)} available but this lesson is ${formatUsd(required)}. Add funds or pay with card on the next step.`,
        [
          {
            text: "Cancel",
            style: "cancel",
            onPress: () => resolveAfterAlert(resolve, false),
          },
          {
            text: "Add funds",
            onPress: () => {
              onAddFunds?.(shortfall);
              resolveAfterAlert(resolve, false);
            },
          },
          {
            text: "Continue",
            onPress: () => resolveAfterAlert(resolve, true),
          },
        ]
      );
    });
  } catch {
    return true;
  }
}
