/**
 * tabBarOverlayInset: scene padding under the overlay tab bar.
 * Hidden bar (chat) must not leave a dead gap.
 */
import assert from "node:assert/strict";
import {
  FLOATING_TAB_BAR_HEIGHT,
  floatingTabBarBottomInset,
  tabBarOverlayInset,
} from "./tabBarInsets";

const safe = 34;
const visible = floatingTabBarBottomInset(safe);
assert.equal(visible, safe + FLOATING_TAB_BAR_HEIGHT + 8);
assert.equal(tabBarOverlayInset(false, safe), visible);
assert.equal(tabBarOverlayInset(true, safe), 0);

console.log("tabBarInsets.selfcheck: ok");
