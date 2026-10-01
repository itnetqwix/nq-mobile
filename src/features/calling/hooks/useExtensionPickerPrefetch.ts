import { useCallback, useEffect, useRef, useState } from "react";

import {
  fetchSessionExtensionOptions,
  fetchSessionExtensionQuote,
  type ExtensionOptions,
  type ExtensionQuote,
} from "../sessionExtensionApi";
import {
  EXTEND_PREFETCH_LEAD_SECONDS,
  EXTEND_PROMPT_SECONDS,
  shouldWarmExtensionPicker,
} from "../sessionExtensionWindows";

type LoadOpts = { force?: boolean };

/** Availability + price depend on the lesson clock; older entries are revalidated. */
export const EXTENSION_CACHE_TTL_MS = 30_000;

type CachedQuote = { quote: ExtensionQuote; at: number };

/** Warm extension options + quotes once the trainee nears the extend window. */
export function useExtensionPickerPrefetch(
  sessionId: string,
  enabled: boolean,
  remainingSeconds: number | null
) {
  const [options, setOptions] = useState<ExtensionOptions | null>(null);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const quoteCacheRef = useRef<Map<number, CachedQuote>>(new Map());
  const quoteInflightRef = useRef<Map<number, Promise<ExtensionQuote | null>>>(
    new Map()
  );
  const optionsRef = useRef<ExtensionOptions | null>(null);
  const optionsAtRef = useRef(0);
  const optionsSessionRef = useRef<string | null>(null);
  const lastRemainingRef = useRef<number | null>(null);
  const inflightOptionsRef = useRef<Promise<ExtensionOptions | null> | null>(
    null
  );

  optionsRef.current = options;

  const inExtendWindow =
    enabled &&
    (remainingSeconds == null || remainingSeconds <= EXTEND_PROMPT_SECONDS);

  const requestQuote = useCallback(
    (minutes: number) => {
      const request = fetchSessionExtensionQuote(sessionId, minutes)
        .then((q) => {
          quoteCacheRef.current.set(minutes, { quote: q, at: Date.now() });
          return q;
        })
        .catch(() => null)
        .finally(() => {
          quoteInflightRef.current.delete(minutes);
        });
      quoteInflightRef.current.set(minutes, request);
      return request;
    },
    [sessionId]
  );

  const fetchQuote = useCallback(
    async (minutes: number, opts?: { force?: boolean }) => {
      if (!sessionId || minutes <= 0) return null;
      const cached = quoteCacheRef.current.get(minutes);
      if (cached && !opts?.force && Date.now() - cached.at < EXTENSION_CACHE_TTL_MS) {
        return cached.quote;
      }
      const inflight = quoteInflightRef.current.get(minutes);
      if (inflight) return inflight;
      return requestQuote(minutes);
    },
    [sessionId, requestQuote]
  );

  const prefetchQuotesForDurations = useCallback(
    async (durations: number[]) => {
      if (!sessionId || durations.length === 0) return;
      await Promise.all(durations.map((minutes) => fetchQuote(minutes)));
    },
    [sessionId, fetchQuote]
  );

  const loadOptions = useCallback(
    async (opts?: LoadOpts) => {
      if (!sessionId) return null;

      if (
        !opts?.force &&
        optionsSessionRef.current === sessionId &&
        optionsRef.current != null &&
        Date.now() - optionsAtRef.current < EXTENSION_CACHE_TTL_MS
      ) {
        return optionsRef.current;
      }

      if (inflightOptionsRef.current) {
        return inflightOptionsRef.current;
      }

      setLoadingOptions(true);

      const request = (async () => {
        try {
          const next = await fetchSessionExtensionOptions(sessionId);
          quoteCacheRef.current.clear();
          optionsRef.current = next;
          optionsAtRef.current = Date.now();
          setOptions(next);
          optionsSessionRef.current = sessionId;
          if (next.allowed && next.allowedDurations?.length) {
            void prefetchQuotesForDurations(next.allowedDurations);
          }
          return next;
        } catch {
          const fallback: ExtensionOptions = {
            allowed: false,
            reason: "Could not load extension options.",
            allowedDurations: [],
            maxMinutes: 0,
          };
          optionsRef.current = fallback;
          optionsAtRef.current = 0;
          setOptions(fallback);
          return null;
        } finally {
          inflightOptionsRef.current = null;
          setLoadingOptions(false);
        }
      })();

      inflightOptionsRef.current = request;
      return request;
    },
    [sessionId, prefetchQuotesForDurations]
  );

  useEffect(() => {
    if (!sessionId || !enabled) return;

    const prev = lastRemainingRef.current;
    lastRemainingRef.current = remainingSeconds;

    if (!shouldWarmExtensionPicker(remainingSeconds)) {
      return;
    }

    const warmThreshold = EXTEND_PROMPT_SECONDS + EXTEND_PREFETCH_LEAD_SECONDS;
    const crossedIntoWarmWindow =
      prev != null &&
      prev > warmThreshold &&
      remainingSeconds != null &&
      remainingSeconds <= warmThreshold;
    const crossedIntoExtendWindow =
      prev != null &&
      prev > EXTEND_PROMPT_SECONDS &&
      remainingSeconds != null &&
      remainingSeconds <= EXTEND_PROMPT_SECONDS;

    const freshForSession =
      optionsSessionRef.current === sessionId &&
      optionsRef.current != null &&
      Date.now() - optionsAtRef.current < EXTENSION_CACHE_TTL_MS;

    if (freshForSession && !crossedIntoWarmWindow && !crossedIntoExtendWindow) return;

    void loadOptions({ force: crossedIntoWarmWindow || crossedIntoExtendWindow });
  }, [enabled, sessionId, remainingSeconds, loadOptions]);

  /** Last known quote, even if stale — paint it, then revalidate with fetchQuote. */
  const getCachedQuote = useCallback((minutes: number) => {
    return quoteCacheRef.current.get(minutes)?.quote ?? null;
  }, []);

  const isQuoteFresh = useCallback((minutes: number) => {
    const cached = quoteCacheRef.current.get(minutes);
    return !!cached && Date.now() - cached.at < EXTENSION_CACHE_TTL_MS;
  }, []);

  const resetCache = useCallback(() => {
    quoteCacheRef.current.clear();
    quoteInflightRef.current.clear();
    optionsRef.current = null;
    optionsAtRef.current = 0;
    setOptions(null);
    optionsSessionRef.current = null;
    lastRemainingRef.current = null;
    inflightOptionsRef.current = null;
  }, []);

  return {
    options,
    loadingOptions,
    inExtendWindow,
    loadOptions,
    fetchQuote,
    getCachedQuote,
    isQuoteFresh,
    prefetchQuotesForDurations,
    resetCache,
  };
}
