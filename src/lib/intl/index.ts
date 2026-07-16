/**
 * Barrel for the locale-aware formatting layer.
 *
 * Import from `"@/lib/intl"` (or relative path) rather than the individual
 * files; that way we can swap implementations later (e.g. ICU 4.x → 5.x,
 * Hermes Intl polyfill, etc.) without touching consumer code.
 */

export {
  APP_DISPLAY_CURRENCY,
  APP_DISPLAY_LOCALE,
  formatCurrency,
  formatCurrencyMinor,
  formatNumber,
  currencySymbol,
  getCurrencyForLocale,
  resolveFormattingLocale,
  useActiveCurrency,
  useCurrencyFormatter,
  useNumberFormatter,
} from "./currency";

export {
  getRoleTerm,
  displayNameOrRole,
  roleNoun,
  roleNounFromAccountType,
  yourPartnerRole,
  replaceLegacyRoleTerms,
  ROLE_LABEL,
} from "./terminology";
export {
  localizeNotificationCopy,
  localizeNotificationItem,
} from "./notificationCopy";
export { replaceLegacyClipTerms } from "./mediaTerms";
export { useRoleLabels } from "./useRoleLabels";
