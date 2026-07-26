/**
 * Shared decision for auto-pay after trainer accepts an extension.
 * Prefer wallet → mixed → card. Never auto-fire when PIN is still required.
 */
export type ExtensionAutoPayDecision =
  | { action: "pay"; method: "wallet" | "card" | "mixed" }
  | { action: "wait_pin" }
  | { action: "wait_pin_setup" };

export function resolveExtensionAutoPay(args: {
  chargeTotal: number;
  walletPayEnabled: boolean;
  canPayWithWallet: boolean;
  canPayMixed: boolean;
  /** True when wallet leg needs a PIN and we don't have a session token yet. */
  needsPinUnlock: boolean;
  needsPinSetup: boolean;
}): ExtensionAutoPayDecision {
  if (args.chargeTotal <= 0) {
    return { action: "pay", method: "wallet" };
  }
  if (!args.walletPayEnabled) {
    return { action: "pay", method: "card" };
  }
  if (args.canPayWithWallet || args.canPayMixed) {
    if (args.needsPinSetup) return { action: "wait_pin_setup" };
    if (args.needsPinUnlock) return { action: "wait_pin" };
    return {
      action: "pay",
      method: args.canPayWithWallet ? "wallet" : "mixed",
    };
  }
  return { action: "pay", method: "card" };
}
