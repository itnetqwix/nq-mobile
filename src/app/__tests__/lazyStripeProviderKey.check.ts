/**
 * npx tsx src/app/__tests__/lazyStripeProviderKey.check.ts
 */
import assert from "node:assert/strict";

// Mirror LazyStripeProvider fail-closed rule without loading RN native module.
function resolveProviderKey(envKey: string): string | null {
  const key = envKey.trim();
  return key || null;
}

assert.equal(resolveProviderKey(""), null);
assert.equal(resolveProviderKey("pk_live_abc"), "pk_live_abc");
assert.notEqual(resolveProviderKey(""), "pk_test_placeholder");

console.log("lazyStripeProviderKey.check: ok");
