import { WEB_APP_ORIGIN } from "../config/env";

/** Canonical public URLs for store listings and email footers. */
export const TERMS_AND_CONDITIONS_URL = `${WEB_APP_ORIGIN}/terms`;
export const PRIVACY_POLICY_URL = `${WEB_APP_ORIGIN}/privacy-policy`;
export const CANCELLATION_POLICY_URL = `${WEB_APP_ORIGIN}/cancellation-policy`;
export const REFUND_POLICY_URL = `${WEB_APP_ORIGIN}/refund-policy`;
export const COOKIE_POLICY_URL = `${WEB_APP_ORIGIN}/cookie-policy`;
export const COACH_AGREEMENT_URL = `${WEB_APP_ORIGIN}/coach-agreement`;

export type LegalUrlSlug =
  | "terms"
  | "privacy"
  | "cancellation"
  | "refund"
  | "cookies"
  | "coach-agreement";

export function legalUrlForSlug(slug: LegalUrlSlug): string {
  switch (slug) {
    case "privacy":
      return PRIVACY_POLICY_URL;
    case "cancellation":
      return CANCELLATION_POLICY_URL;
    case "refund":
      return REFUND_POLICY_URL;
    case "cookies":
      return COOKIE_POLICY_URL;
    case "coach-agreement":
      return COACH_AGREEMENT_URL;
    default:
      return TERMS_AND_CONDITIONS_URL;
  }
}
