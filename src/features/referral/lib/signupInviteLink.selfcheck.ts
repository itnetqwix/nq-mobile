/**
 * ponytail: fails if invite share links stop stamping ?role= for the seat.
 * Run: npx ts-node --compiler-options '{"module":"commonjs"}' -e "require('./features/referral/lib/signupInviteLink.selfcheck')"
 * Or: node after transpile. Prefer: npx jest if present — else assert below via tsx.
 */
import assert from "node:assert/strict";
import { AccountType } from "../../../constants/accountType";
import {
  accountTypeFromSignupInviteRole,
  signupInviteRoleForAccountType,
  withSignupInviteRole,
} from "./signupInviteLink";

assert.equal(signupInviteRoleForAccountType(AccountType.TRAINER), "expert");
assert.equal(signupInviteRoleForAccountType(AccountType.TRAINEE), "enthusiast");
assert.equal(accountTypeFromSignupInviteRole("expert"), AccountType.TRAINER);
assert.equal(accountTypeFromSignupInviteRole("enthusiast"), AccountType.TRAINEE);
assert.equal(accountTypeFromSignupInviteRole("trainee"), AccountType.TRAINEE);
assert.equal(accountTypeFromSignupInviteRole(null), null);

const stamped = withSignupInviteRole(
  "https://netqwix.com/sign-up?code=NQABC",
  AccountType.TRAINER
);
assert.ok(stamped.includes("role=expert"), stamped);

const swapped = withSignupInviteRole(stamped, AccountType.TRAINEE);
assert.ok(swapped.includes("role=enthusiast"), swapped);
assert.ok(!swapped.includes("role=expert"), swapped);

console.log("signupInviteLink.selfcheck: ok");
