/**
 * iOS: NSURLSession POSTs to Cloudflare often hang forever while GETs work.
 * WKWebView uses Safari’s networking stack and can complete the same POSTs.
 *
 * Mount {@link IosWebViewFetchHost} once under AppRoot. Call {@link iosWebViewFetch}.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { API_BASE_URL } from "../config/env";

export type IosWebViewFetchRequest = {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string | null;
  timeoutMs?: number;
};

export type IosWebViewFetchResult = {
  status: number;
  text: string;
};

type Job = {
  id: string;
  request: IosWebViewFetchRequest;
  resolve: (value: IosWebViewFetchResult) => void;
  reject: (reason?: unknown) => void;
};

type HostApi = {
  enqueue: (job: Job) => void;
  /** Drop a job nobody waits for anymore, so it cannot block the queue. */
  cancel: (id: string) => void;
};

let hostApi: HostApi | null = null;
let seq = 0;
const waiters: Array<(api: HostApi) => void> = [];

/** Browser fetch forbids these — setting them makes Safari report "Load failed". */
const FORBIDDEN_FETCH_HEADERS = new Set(
  [
    "accept-charset",
    "accept-encoding",
    "access-control-request-headers",
    "access-control-request-method",
    "connection",
    "content-length",
    "cookie",
    "cookie2",
    "date",
    "dnt",
    "expect",
    "host",
    "keep-alive",
    "origin",
    "referer",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade",
    "via",
    "user-agent",
  ].map((h) => h.toLowerCase())
);

function sanitizeBrowserHeaders(
  headers: Record<string, string> | undefined
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  for (const [k, v] of Object.entries(headers)) {
    if (FORBIDDEN_FETCH_HEADERS.has(k.toLowerCase())) continue;
    out[k] = v;
  }
  return out;
}

/** Prefer a same-origin path so WKWebView fetch is not cross-origin CORS. */
function toSameOriginUrl(url: string): { baseUrl: string; fetchUrl: string } {
  const base = API_BASE_URL.replace(/\/+$/, "");
  try {
    const u = new URL(url);
    const api = new URL(base);
    if (u.origin === api.origin) {
      return { baseUrl: `${api.origin}/`, fetchUrl: `${u.pathname}${u.search}` };
    }
  } catch {
    /* fall through */
  }
  if (url.startsWith("/")) {
    return { baseUrl: `${base}/`, fetchUrl: url };
  }
  return { baseUrl: `${base}/`, fetchUrl: url };
}

function setHost(api: HostApi | null) {
  hostApi = api;
  if (api) {
    while (waiters.length) waiters.shift()?.(api);
  }
}

function whenHostReady(timeoutMs = 8_000): Promise<HostApi> {
  if (hostApi) return Promise.resolve(hostApi);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const idx = waiters.indexOf(onReady);
      if (idx >= 0) waiters.splice(idx, 1);
      reject(new Error("iOS WebView fetch host not mounted"));
    }, timeoutMs);
    const onReady = (api: HostApi) => {
      clearTimeout(timer);
      resolve(api);
    };
    waiters.push(onReady);
  });
}

export function iosWebViewFetchAvailable(): boolean {
  return Platform.OS === "ios";
}

/** POST/GET via WKWebView — use for Cloudflare-stalling auth POSTs on iPhone. */
export async function iosWebViewFetch(
  request: IosWebViewFetchRequest
): Promise<IosWebViewFetchResult> {
  if (Platform.OS !== "ios") {
    throw new Error("iosWebViewFetch is iOS-only");
  }
  const api = await whenHostReady();
  const id = `wv-${++seq}`;
  return new Promise<IosWebViewFetchResult>((resolve, reject) => {
    const timeoutMs = request.timeoutMs ?? 25_000;
    const timer = setTimeout(() => {
      api.cancel(id);
      reject(new Error(`WebView fetch timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    api.enqueue({
      id,
      request: {
        ...request,
        headers: sanitizeBrowserHeaders(request.headers),
      },
      resolve: (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      reject: (reason) => {
        clearTimeout(timer);
        reject(reason);
      },
    });
  });
}

function buildRunnerHtml(job: Job): { html: string; baseUrl: string } {
  const { baseUrl, fetchUrl } = toSameOriginUrl(job.request.url);
  const payload = {
    id: job.id,
    url: fetchUrl,
    method: job.request.method ?? "GET",
    headers: sanitizeBrowserHeaders(job.request.headers),
    body: job.request.body ?? null,
  };
  const safe = JSON.stringify(JSON.stringify(payload));
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
</head><body>
<script>
(function () {
  var job = JSON.parse(${safe});
  function send(msg) {
    try {
      window.ReactNativeWebView.postMessage(JSON.stringify(msg));
    } catch (e) {}
  }
  try {
    fetch(job.url, {
      method: job.method,
      headers: job.headers || {},
      body: job.body == null ? undefined : job.body,
      credentials: "omit",
      cache: "no-store",
      mode: "cors",
    })
      .then(function (res) {
        return res.text().then(function (text) {
          send({ id: job.id, ok: true, status: res.status, text: text });
        });
      })
      .catch(function (err) {
        send({
          id: job.id,
          ok: false,
          error: String(err && err.message ? err.message : err),
        });
      });
  } catch (err) {
    send({ id: job.id, ok: false, error: String(err && err.message ? err.message : err) });
  }
})();
</script>
</body></html>`;
  return { html, baseUrl };
}

/** Invisible WKWebView worker. Mount once on iOS. */
export function IosWebViewFetchHost() {
  const [job, setJob] = useState<Job | null>(null);
  const queueRef = useRef<Job[]>([]);
  const activeIdRef = useRef<string | null>(null);
  const jobRef = useRef<Job | null>(null);

  const pump = useCallback(() => {
    if (activeIdRef.current || queueRef.current.length === 0) return;
    const next = queueRef.current.shift()!;
    activeIdRef.current = next.id;
    jobRef.current = next;
    setJob(next);
  }, []);

  const finish = useCallback(
    (id: string) => {
      if (activeIdRef.current === id) activeIdRef.current = null;
      if (jobRef.current?.id === id) jobRef.current = null;
      setJob((cur) => (cur?.id === id ? null : cur));
      setTimeout(pump, 0);
    },
    [pump]
  );

  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const api: HostApi = {
      enqueue: (j) => {
        queueRef.current.push(j);
        pump();
      },
      cancel: (id) => {
        const queued = queueRef.current.findIndex((j) => j.id === id);
        if (queued >= 0) queueRef.current.splice(queued, 1);
        else finish(id);
      },
    };
    setHost(api);
    return () => {
      setHost(null);
      const leftover = queueRef.current.splice(0, queueRef.current.length);
      for (const j of leftover) {
        j.reject(new Error("WebView fetch host unmounted"));
      }
    };
  }, [pump, finish]);

  const onMessage = useCallback(
    (ev: WebViewMessageEvent) => {
      const current = jobRef.current;
      if (!current) return;
      try {
        const msg = JSON.parse(String(ev.nativeEvent.data ?? "")) as {
          id?: string;
          ok?: boolean;
          status?: number;
          text?: string;
          error?: string;
        };
        if (!msg?.id || msg.id !== current.id) return;
        if (__DEV__) {
          // eslint-disable-next-line no-console
          console.log(
            "[auth] wkwebview message",
            msg.ok ? `status=${msg.status}` : `error=${msg.error}`
          );
        }
        if (msg.ok) {
          current.resolve({
            status: Number(msg.status) || 0,
            text: String(msg.text ?? ""),
          });
        } else {
          current.reject(new Error(msg.error || "WebView fetch failed"));
        }
      } catch (e) {
        current.reject(e);
      } finally {
        finish(current.id);
      }
    },
    [finish]
  );

  if (Platform.OS !== "ios") return null;

  const source = job ? buildRunnerHtml(job) : null;

  return (
    <View style={styles.hidden} pointerEvents="none" collapsable={false}>
      {job && source ? (
        <WebView
          key={job.id}
          source={{ html: source.html, baseUrl: source.baseUrl }}
          onMessage={onMessage}
          onError={(e) => {
            const current = jobRef.current;
            if (!current) return;
            const desc = e.nativeEvent?.description || "WebView onError";
            if (__DEV__) {
              // eslint-disable-next-line no-console
              console.warn("[auth] wkwebview onError", desc);
            }
            current.reject(new Error(desc));
            finish(current.id);
          }}
          onHttpError={(e) => {
            if (__DEV__) {
              // eslint-disable-next-line no-console
              console.warn(
                "[auth] wkwebview onHttpError",
                e.nativeEvent?.statusCode,
                e.nativeEvent?.description
              );
            }
          }}
          originWhitelist={["*"]}
          javaScriptEnabled
          domStorageEnabled={false}
          thirdPartyCookiesEnabled={false}
          sharedCookiesEnabled={false}
          setSupportMultipleWindows={false}
          allowsInlineMediaPlayback
          style={styles.hidden}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: {
    position: "absolute",
    width: 1,
    height: 1,
    opacity: 0,
    overflow: "hidden",
  },
});
