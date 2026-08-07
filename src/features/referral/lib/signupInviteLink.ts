import { AccountType } from "../../../constants/accountType";

/** Query value that locks signup to Expert / Enthusiast. */
export type SignupInviteRole = "expert" | "enthusiast";

export function signupInviteRoleForAccountType(
  accountType: string
): SignupInviteRole {
  return accountType === AccountType.TRAINER ? "expert" : "enthusiast";
}

export function accountTypeFromSignupInviteRole(
  role: string | null | undefined
): typeof AccountType.TRAINER | typeof AccountType.TRAINEE | null {
  const r = String(role ?? "")
    .trim()
    .toLowerCase();
  if (r === "expert" || r === "trainer") return AccountType.TRAINER;
  if (r === "enthusiast" || r === "trainee") return AccountType.TRAINEE;
  return null;
}

/** Append / replace `?role=` so signup locks to the invite target. */
export function withSignupInviteRole(url: string, accountType: string): string {
  const role = signupInviteRoleForAccountType(accountType);
  try {
    const u = new URL(url);
    u.searchParams.set("role", role);
    return u.toString();
  } catch {
    const stripped = url.replace(/([?&])role=[^&]*/g, "$1").replace(/[?&]$/, "");
    const sep = stripped.includes("?") ? "&" : "?";
    return `${stripped}${sep}role=${role}`;
  }
}
