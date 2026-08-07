import { useEffect, useState } from "react";
import * as Linking from "expo-linking";
import { accountTypeFromSignupInviteRole } from "../lib/signupInviteLink";
import { AccountType } from "../../../constants/accountType";

export type ReferralSignupParams = {
  referralCode?: string;
  referrerId?: string;
  /**
   * Invite locked this seat (`?role=expert|enthusiast`). Prefer over legacy
   * `asExpert` when both are present.
   */
  lockedAccountType?: typeof AccountType.TRAINER | typeof AccountType.TRAINEE;
  /** @deprecated Prefer `lockedAccountType === Trainer`. */
  asExpert?: boolean;
};

function parseReferralUrl(url: string | null): ReferralSignupParams {
  if (!url) return {};
  try {
    const parsed = Linking.parse(url);
    const q = parsed.queryParams ?? {};
    const code = typeof q.code === "string" ? q.code.trim().toUpperCase() : undefined;
    const ref = typeof q.ref === "string" ? q.ref.trim() : undefined;
    const roleRaw = typeof q.role === "string" ? q.role : undefined;
    const lockedAccountType = accountTypeFromSignupInviteRole(roleRaw) ?? undefined;
    const asExpert = lockedAccountType === AccountType.TRAINER;
    if (!code && !ref && !lockedAccountType) return {};
    return { referralCode: code, referrerId: ref, lockedAccountType, asExpert };
  } catch {
    return {};
  }
}

/** Reads `?code=` / `?ref=` / `?role=` from `netqwix://signup` or universal links. */
export function useReferralSignupParams(): ReferralSignupParams {
  const [params, setParams] = useState<ReferralSignupParams>({});

  useEffect(() => {
    const apply = (url: string | null) => {
      const next = parseReferralUrl(url);
      if (next.referralCode || next.referrerId || next.lockedAccountType || next.asExpert) {
        setParams(next);
      }
    };
    void Linking.getInitialURL().then(apply);
    const sub = Linking.addEventListener("url", ({ url }) => apply(url));
    return () => sub.remove();
  }, []);

  return params;
}
