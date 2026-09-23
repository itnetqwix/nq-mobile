/**
 * Self-check: offline money gate copy.
 * npx tsx src/lib/network/requireOnlineForMoney.selfcheck.ts
 */
import assert from "node:assert/strict";
import {
  MONEY_OFFLINE_BODY,
  MONEY_OFFLINE_TITLE,
  getMoneyOfflineBody,
  getMoneyOfflineTitle,
} from "./moneyOfflineCopy";

assert.ok(MONEY_OFFLINE_TITLE.length > 3);
assert.match(MONEY_OFFLINE_BODY, /cached quote/i);
assert.match(MONEY_OFFLINE_BODY, /offline/i);
assert.ok(getMoneyOfflineTitle().length > 3);
assert.match(getMoneyOfflineBody(), /offline/i);

console.log("requireOnlineForMoney.selfcheck: OK");
