import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { replaceLegacyClipTerms } from "../lib/intl/mediaTerms";

function wrapT(t: TFunction): TFunction {
  const wrapped = ((...args: Parameters<TFunction>) => {
    const out = t(...args);
    return typeof out === "string" ? replaceLegacyClipTerms(out) : out;
  }) as TFunction;
  return wrapped;
}

/** App-wide i18n hook — use instead of importing `useTranslation` directly. */
export function useAppTranslation() {
  const ctx = useTranslation();
  const t = useMemo(() => wrapT(ctx.t), [ctx.t]);
  return { ...ctx, t };
}

/** For non-hook call sites that already have a `t` function. */
export function withAppMediaTerms(t: TFunction): TFunction {
  return wrapT(t);
}

/** Normalize any user-facing string (FAQ fallback, CMS, alerts). */
export function normalizeAppCopy(text: string): string {
  return replaceLegacyClipTerms(text);
}
