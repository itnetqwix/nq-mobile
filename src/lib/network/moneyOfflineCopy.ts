const FALLBACK_TITLE = "You're offline";
const FALLBACK_BODY =
  "Connect to the internet to book or pay. We won't charge from a cached quote while you're offline.";

export const MONEY_OFFLINE_TITLE = FALLBACK_TITLE;
export const MONEY_OFFLINE_BODY = FALLBACK_BODY;

function liveT(key: string, fallback: string): string {
  try {
    // Lazy: keep this module importable in node selfchecks without Expo.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const i18n = require("../../i18n").default as {
      t: (k: string, o?: { defaultValue?: string }) => string;
    };
    const out = i18n.t(key, { defaultValue: fallback });
    return typeof out === "string" && out.length > 0 ? out : fallback;
  } catch {
    return fallback;
  }
}

export function getMoneyOfflineTitle(): string {
  return liveT("errors.moneyOfflineTitle", FALLBACK_TITLE);
}

export function getMoneyOfflineBody(): string {
  return liveT("errors.moneyOfflineBody", FALLBACK_BODY);
}
