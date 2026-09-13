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

/** Warm extension options + quotes once the trainee nears the extend window. */
export function useExtensionPickerPrefetch(
  sessionId: string,
  enabled: boolean,
  remainingSeconds: number | null
) {
  const [options, setOptions] = useState<ExtensionOptions | null>(null);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const quoteCacheRef = useRef<Map<number, ExtensionQuote>>(new Map());
  const quoteInflightRef = useRef<Map<number, Promise<ExtensionQuote | null>>>(
    new Map()
  );
  const optionsRef = useRef<ExtensionOptions | null>(null);
  const optionsSessionRef = useRef<string | null>(null);
  const lastRemainingRef = useRef<number | null>(null);
  const inflightOptionsRef = useRef<Promise<ExtensionOptions | null> | null>(
    null
  );

  optionsRef.current = options;

  const inExtendWindow =
    enabled &&
    (remainingSeconds == null || remainingSeconds <= EXTEND_PROMPT_SECONDS);

  const prefetchQuotesForDurations = useCallback(
    async (durations: number[]) => {
      if (!sessionId || durations.length === 0) return;
      await Promise.all(
        durations.map((minutes) => {
          const cached = quoteCacheRef.current.get(minutes);
          if (cached) return Promise.resolve(cached);
          const inflight = quoteInflightRef.current.get(minutes);
          if (inflight) return inflight;
          const request = fetchSessionExtensionQuote(sessionId, minutes)
            .then((q) => {
              quoteCacheRef.current.set(minutes, q);
              return q;
            })
            .catch(() => null)
            .finally(() => {
              quoteInflightRef.current.delete(minutes);
            });
          quoteInflightRef.current.set(minutes, request);
          return request;
        })
      );
    },
    [sessionId]
  );

  const loadOptions = useCallback(
    async (opts?: LoadOpts) => {
      if (!sessionId) return null;

      if (
        !opts?.force &&
        optionsSessionRef.current === sessionId &&
        optionsRef.current != null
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
          optionsRef.current = next;
          setOptions(next);
          optionsSessionRef.current = sessionId;
          if (!next.allowed) {
            quoteCacheRef.current.clear();
          } else if (next.allowedDurations?.length) {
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

    const hasCachedForSession =
      optionsSessionRef.current === sessionId && optionsRef.current != null;

    if (hasCachedForSession && !crossedIntoWarmWindow) return;

    void loadOptions({ force: crossedIntoWarmWindow });
  }, [enabled, sessionId, remainingSeconds, loadOptions]);

  const fetchQuote = useCallback(
    async (minutes: number, opts?: { force?: boolean }) => {
      if (!sessionId || minutes <= 0) return null;
      const cached = quoteCacheRef.current.get(minutes);
      if (cached && !opts?.force) return cached;

      const inflight = quoteInflightRef.current.get(minutes);
      if (inflight && !opts?.force) return inflight;

      const request = fetchSessionExtensionQuote(sessionId, minutes)
        .then((q) => {
          quoteCacheRef.current.set(minutes, q);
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

  const getCachedQuote = useCallback((minutes: number) => {
    return quoteCacheRef.current.get(minutes) ?? null;
  }, []);

  const resetCache = useCallback(() => {
    quoteCacheRef.current.clear();
    quoteInflightRef.current.clear();
    optionsRef.current = null;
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
    prefetchQuotesForDurations,
    resetCache,
  };
}
