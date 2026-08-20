/**
 * npx tsx src/features/calling/__tests__/resolveExtensionAutoPay.check.ts
 */
import assert from "node:assert/strict";
import { resolveExtensionAutoPay } from "../resolveExtensionAutoPay";

assert.deepEqual(
  resolveExtensionAutoPay({
    chargeTotal: 8,
    walletPayEnabled: true,
    canPayWithWallet: true,
    canPayMixed: true,
    needsPinUnlock: false,
    needsPinSetup: false,
  }),
  { action: "pay", method: "wallet" }
);

assert.deepEqual(
  resolveExtensionAutoPay({
    chargeTotal: 5,
    walletPayEnabled: true,
    canPayWithWallet: false,
    canPayMixed: true,
    needsPinUnlock: false,
    needsPinSetup: false,
  }),
  { action: "pay", method: "mixed" }
);

assert.deepEqual(
  resolveExtensionAutoPay({
    chargeTotal: 5,
    walletPayEnabled: true,
    canPayWithWallet: true,
    canPayMixed: true,
    needsPinUnlock: true,
    needsPinSetup: false,
  }),
  { action: "wait_pin" }
);

console.log("resolveExtensionAutoPay.check: ok");
