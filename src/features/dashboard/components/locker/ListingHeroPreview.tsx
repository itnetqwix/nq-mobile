/**
 * Card heroes for PDF plans and session recordings.
 * PDF: first page (cached jpeg). Recording: first video frame, same idea as locker thumbs.
 */
import * as FileSystem from "expo-file-system/legacy";
import { Image } from "expo-image";
import * as VideoThumbnails from "expo-video-thumbnails";
import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { WebViewMessageEvent } from "react-native-webview";
import { TypedWebView, type WebViewHandle } from "../../../../components/media/TypedWebView";
import { Skeleton } from "../../../../components/ui";
import { useThemeColors } from "../../../../theme";
import { resolvePdfForViewing } from "../../../../lib/resolvePdfForViewing";
import { resolveSessionRecordingPlaybackUrl } from "../../../calling/sessionRecordingApi";
import { fetchGamePlanPdfLink } from "../../../sessions/lib/gamePlanPdfLink";

const mem = new Map<string, string | null>();

function cacheFile(prefix: string, key: string): string {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (Math.imul(31, h) + key.charCodeAt(i)) >>> 0;
  const tail = key.replace(/[^a-z0-9]/gi, "").slice(-16) || "x";
  return `${FileSystem.cacheDirectory}${prefix}-${h.toString(16)}-${tail}.jpg`;
}

const PAGE1_HTML = `<!DOCTYPE html>
<html><head>
<meta charset="utf-8" />
<script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>
</head><body>
<script>
  function post(msg) {
    try { window.ReactNativeWebView && window.ReactNativeWebView.postMessage(String(msg)); } catch (_) {}
  }
  window.__nqLoadPdfBase64 = function (b64) {
    try {
      var bin = atob(b64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      if (!window.pdfjsLib) { post("error:pdfjs"); return; }
      pdfjsLib.GlobalWorkerOptions.workerSrc =
        "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
      pdfjsLib.getDocument({ data: bytes }).promise.then(function (pdf) {
        return pdf.getPage(1);
      }).then(function (page) {
        var base = page.getViewport({ scale: 1 });
        var scale = Math.min(2, 520 / Math.max(base.height, 1));
        var viewport = page.getViewport({ scale: scale });
        var canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        var ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        return page.render({ canvasContext: ctx, viewport: viewport }).promise.then(function () {
          post("img:" + canvas.toDataURL("image/jpeg", 0.82));
        });
      }).catch(function (err) {
        post("error:" + (err && err.message ? err.message : "render"));
      });
    } catch (err) {
      post("error:inject");
    }
  };
  post("shell-ready");
</script>
</body></html>`;

function injectPdf(web: WebViewHandle, base64: string) {
  const CHUNK = 400_000;
  const chunks: string[] = [];
  for (let i = 0; i < base64.length; i += CHUNK) chunks.push(base64.slice(i, i + CHUNK));
  web.injectJavaScript(`
    (function(){
      var parts = ${JSON.stringify(chunks)};
      if (typeof window.__nqLoadPdfBase64 === "function") window.__nqLoadPdfBase64(parts.join(""));
      else window.ReactNativeWebView && window.ReactNativeWebView.postMessage("error:no-loader");
    })();
    true;
  `);
}

type PdfCaptureProps = {
  pdfSource?: string;
  sessionId?: string;
  cacheKey: string;
  onDone: (uri: string | null) => void;
};

async function resolvePdfThumbSource(pdfSource?: string, sessionId?: string): Promise<string> {
  if (sessionId) {
    const { url } = await fetchGamePlanPdfLink(sessionId);
    return url;
  }
  const src = String(pdfSource ?? "").trim();
  if (!src) throw new Error("no-source");
  return src;
}

function PdfPageCapture({ pdfSource, sessionId, cacheKey, onDone }: PdfCaptureProps) {
  const webRef = useRef<WebViewHandle>(null);
  const done = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const [base64, setBase64] = useState<string | null>(null);
  const [shellReady, setShellReady] = useState(false);

  const finish = (uri: string | null) => {
    if (done.current) return;
    done.current = true;
    onDoneRef.current(uri);
  };

  useEffect(() => {
    const timer = setTimeout(() => finish(null), 18000);
    let cancelled = false;
    void (async () => {
      try {
        const dest = cacheFile("pdf-page1", cacheKey);
        const existing = await FileSystem.getInfoAsync(dest);
        if (existing.exists) {
          if (!cancelled) finish(dest);
          return;
        }
        const source = await resolvePdfThumbSource(pdfSource, sessionId);
        const resolved = await resolvePdfForViewing(source);
        const fileUri = resolved.fileUri;
        if (!fileUri) throw new Error("no-file");
        const b64 = await FileSystem.readAsStringAsync(fileUri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        if (!b64) throw new Error("empty");
        if (!cancelled) setBase64(b64);
      } catch {
        if (!cancelled) finish(null);
      }
    })();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pdfSource, sessionId, cacheKey]);

  useEffect(() => {
    if (!shellReady || !base64 || !webRef.current) return;
    injectPdf(webRef.current, base64);
  }, [shellReady, base64]);

  const onMessage = (ev: WebViewMessageEvent) => {
    const data = String(ev.nativeEvent.data ?? "");
    if (data === "shell-ready") {
      setShellReady(true);
      return;
    }
    if (data.startsWith("error:")) {
      finish(null);
      return;
    }
    if (!data.startsWith("img:")) return;
    const dataUrl = data.slice(4);
    const b64 = dataUrl.replace(/^data:image\/\w+;base64,/, "");
    if (!b64) {
      finish(null);
      return;
    }
    const dest = cacheFile("pdf-page1", cacheKey);
    void FileSystem.writeAsStringAsync(dest, b64, {
      encoding: FileSystem.EncodingType.Base64,
    })
      .then(() => finish(dest))
      .catch(() => finish(null));
  };

  if (!base64) return null;

  return (
    <View style={styles.offscreen} pointerEvents="none">
      <TypedWebView
        ref={webRef}
        source={{ html: PAGE1_HTML, baseUrl: "https://cdnjs.cloudflare.com/" }}
        originWhitelist={["*"]}
        javaScriptEnabled
        domStorageEnabled
        mixedContentMode="always"
        setSupportMultipleWindows={false}
        onMessage={onMessage}
        onError={() => finish(null)}
      />
    </View>
  );
}

type PdfWaiter = {
  source: string;
  resolve: (uri: string | null) => void;
};

let pdfOwner: string | null = null;
const pdfQueue: PdfWaiter[] = [];
const pdfListeners = new Set<() => void>();

function notifyPdf() {
  pdfListeners.forEach((fn) => fn());
}

function enqueuePdf(source: string): Promise<string | null> {
  return new Promise((resolve) => {
    pdfQueue.push({ source, resolve });
    if (!pdfOwner) {
      pdfOwner = source;
      notifyPdf();
    }
  });
}

function finishPdf(source: string, uri: string | null, cache = true) {
  if (cache) mem.set(`pdf:${source}`, uri);
  const rest: PdfWaiter[] = [];
  for (const job of pdfQueue) {
    if (job.source === source) job.resolve(uri);
    else rest.push(job);
  }
  pdfQueue.length = 0;
  pdfQueue.push(...rest);
  if (pdfOwner === source) pdfOwner = rest[0]?.source ?? null;
  notifyPdf();
}

/** US Letter portrait — used until the rendered page reports its real size. */
const DEFAULT_PAGE_ASPECT = 612 / 792;
const PAGE_INSET = 10;

export function PdfFirstPageThumb({
  pdfSource,
  sessionId,
  version,
  width,
  height,
  fallback,
}: {
  /** S3 key or URL when known; optional if `sessionId` is set (server resolves PDF). */
  pdfSource?: string;
  /** Preferred for stitched game-plan PDFs (matches web locker list). */
  sessionId?: string;
  /** Bump when the plan is re-published; PDF keys can be reused per session. */
  version?: string | number | null;
  width: number;
  height: number;
  fallback: React.ReactNode;
}) {
  const c = useThemeColors();
  const baseKey = sessionId
    ? sessionId
    : String(pdfSource ?? "").trim();
  const cacheKey = version ? `${baseKey}|${version}` : baseKey;
  const key = `pdf:${cacheKey}`;
  const cached = mem.get(key);
  const [uri, setUri] = useState<string | null>(cached === undefined ? null : cached);
  const [loading, setLoading] = useState(cached === undefined);
  const [aspect, setAspect] = useState(DEFAULT_PAGE_ASPECT);
  const [, setTick] = useState(0);
  const owner = !uri && loading && pdfOwner === cacheKey;

  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    pdfListeners.add(bump);
    return () => {
      pdfListeners.delete(bump);
    };
  }, []);

  useEffect(() => {
    if (!baseKey) {
      setUri(null);
      setLoading(false);
      return;
    }
    if (mem.has(key)) {
      setUri(mem.get(key) ?? null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void (async () => {
      const dest = cacheFile("pdf-page1", cacheKey);
      const existing = await FileSystem.getInfoAsync(dest);
      if (existing.exists) {
        mem.set(key, dest);
        if (!cancelled) {
          setUri(dest);
          setLoading(false);
        }
        return;
      }
      const result = await enqueuePdf(cacheKey);
      if (!cancelled) {
        setUri(result);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      if (pdfOwner === cacheKey) finishPdf(cacheKey, null, false);
    };
  }, [cacheKey, key]);

  if (uri) {
    // Whole page as a paper sheet — `cover` in a wide card cropped the portrait page to a strip.
    const pageH = Math.max(1, height - PAGE_INSET * 2);
    const pageW = Math.min(width - PAGE_INSET * 2, pageH * aspect);
    return (
      <View style={[styles.pageStage, { width, height, backgroundColor: c.surfaceMuted }]}>
        <Image
          source={{ uri }}
          style={[styles.pageSheet, { width: pageW, height: pageH, borderColor: c.border }]}
          contentFit="contain"
          onLoad={(e) => {
            const w = e.source?.width;
            const h = e.source?.height;
            if (w && h) setAspect(w / h);
          }}
          accessibilityLabel="First page of PDF"
        />
      </View>
    );
  }

  return (
    <>
      {loading ? <Skeleton width={width} height={height} radius={0} /> : fallback}
      {owner ? (
        <PdfPageCapture
          pdfSource={pdfSource}
          sessionId={sessionId}
          cacheKey={cacheKey}
          onDone={(next) => finishPdf(cacheKey, next)}
        />
      ) : null}
    </>
  );
}

let videoActive = 0;
const videoWait: Array<() => void> = [];

function acquireVideo(): Promise<void> {
  if (videoActive < 2) {
    videoActive += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    videoWait.push(() => {
      videoActive += 1;
      resolve();
    });
  });
}

function releaseVideo() {
  videoActive -= 1;
  videoWait.shift()?.();
}

export function SessionRecordingThumb({
  sessionId,
  takeId,
  width,
  height,
  fallback,
}: {
  sessionId: string;
  takeId?: string | null;
  width: number;
  height: number;
  fallback: React.ReactNode;
}) {
  const key = `rec:${sessionId}:${takeId || "latest"}`;
  const cached = mem.get(key);
  const [uri, setUri] = useState<string | null>(cached === undefined ? null : cached);
  const [loading, setLoading] = useState(cached === undefined);

  useEffect(() => {
    if (mem.has(key)) {
      setUri(mem.get(key) ?? null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void (async () => {
      await acquireVideo();
      try {
        const dest = cacheFile("rec-thumb", `${sessionId}-${takeId || "latest"}`);
        const existing = await FileSystem.getInfoAsync(dest);
        if (existing.exists) {
          mem.set(key, dest);
          if (!cancelled) {
            setUri(dest);
            setLoading(false);
          }
          return;
        }
        const playback = await resolveSessionRecordingPlaybackUrl(
          sessionId,
          "360p",
          takeId ? { takeId } : undefined
        );
        const { uri: generated } = await VideoThumbnails.getThumbnailAsync(playback.url, {
          time: 800,
          quality: 0.62,
        });
        await FileSystem.copyAsync({ from: generated, to: dest }).catch(() => undefined);
        const saved = (await FileSystem.getInfoAsync(dest)).exists ? dest : generated;
        mem.set(key, saved);
        if (!cancelled) {
          setUri(saved);
          setLoading(false);
        }
      } catch {
        mem.set(key, null);
        if (!cancelled) {
          setUri(null);
          setLoading(false);
        }
      } finally {
        releaseVideo();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId, takeId, key]);

  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={{ width, height }}
        contentFit="cover"
        accessibilityLabel="Session recording preview"
      />
    );
  }
  if (loading) {
    return <Skeleton width={width} height={height} radius={0} />;
  }
  return <>{fallback}</>;
}

const styles = StyleSheet.create({
  pageStage: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  pageSheet: {
    backgroundColor: "#ffffff",
    borderRadius: 3,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: "#000",
    shadowOpacity: 0.14,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  offscreen: {
    position: "absolute",
    width: 120,
    height: 160,
    opacity: 0.01,
    left: -9999,
    top: 0,
  },
});
