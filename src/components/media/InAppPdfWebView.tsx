/**
 * In-app PDF pages via PDF.js in a WebView.
 * Loads a CDN shell, then injects PDF bytes as base64 (avoids Android file:// XHR blocks).
 */

import * as FileSystem from "expo-file-system/legacy";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import type { WebViewMessageEvent } from "react-native-webview";
import { TypedWebView, type WebViewHandle } from "./TypedWebView";

import { buildPdfJsViewerHtml } from "../../lib/pdfJsViewerHtml";

export const PDF_RENDER_TIMEOUT_MS = 25_000;

type Props = {
  /** Local file:// URI of a validated PDF. */
  fileUri: string;
  onReady?: () => void;
  onError?: (message: string) => void;
};

function ensureFileUri(uri: string): string {
  const raw = String(uri ?? "").trim();
  if (!raw) return raw;
  if (raw.startsWith("file://") || raw.startsWith("content://") || raw.startsWith("http")) {
    return raw;
  }
  return `file://${raw}`;
}

export function InAppPdfWebView({ fileUri, onReady, onError }: Props) {
  const [base64, setBase64] = useState<string | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [shellReady, setShellReady] = useState(false);
  const webRef = useRef<WebViewHandle>(null);
  const onReadyRef = useRef(onReady);
  const onErrorRef = useRef(onError);
  const settledRef = useRef(false);
  onReadyRef.current = onReady;
  onErrorRef.current = onError;

  const sourceFile = useMemo(() => ensureFileUri(fileUri), [fileUri]);
  const shellHtml = useMemo(() => buildPdfJsViewerHtml("", "inject"), []);

  const reportReady = useCallback(() => {
    if (settledRef.current) return;
    settledRef.current = true;
    onReadyRef.current?.();
  }, []);

  const reportError = useCallback((message: string) => {
    if (settledRef.current) return;
    settledRef.current = true;
    onErrorRef.current?.(message);
  }, []);

  useEffect(() => {
    let cancelled = false;
    settledRef.current = false;
    setBase64(null);
    setBootError(null);
    setShellReady(false);

    void (async () => {
      try {
        if (!sourceFile.startsWith("file://")) {
          throw new Error("PDF must be a local file to preview in-app.");
        }
        const b64 = await FileSystem.readAsStringAsync(sourceFile, {
          encoding: FileSystem.EncodingType.Base64,
        });
        if (!b64) throw new Error("PDF file is empty.");
        if (!cancelled) setBase64(b64);
      } catch (e) {
        const msg = e instanceof Error ? e.message : "PDF preview failed.";
        if (!cancelled) {
          setBootError(msg);
          reportError(msg);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [reportError, sourceFile]);

  useEffect(() => {
    const timer = setTimeout(() => {
      reportError("PDF preview timed out. Check your connection and try again.");
    }, PDF_RENDER_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [reportError, sourceFile]);

  useEffect(() => {
    if (!shellReady || !base64 || !webRef.current) return;
    // Chunk large PDFs — single inject can exceed WebView bridge limits.
    const CHUNK = 400_000;
    const chunks: string[] = [];
    for (let i = 0; i < base64.length; i += CHUNK) {
      chunks.push(base64.slice(i, i + CHUNK));
    }
    const js = `
      (function(){
        var parts = ${JSON.stringify(chunks)};
        var b64 = parts.join("");
        if (typeof window.__nqLoadPdfBase64 === "function") {
          window.__nqLoadPdfBase64(b64);
        } else {
          window.ReactNativeWebView && window.ReactNativeWebView.postMessage("error:no-loader");
        }
      })();
      true;
    `;
    webRef.current.injectJavaScript(js);
  }, [shellReady, base64]);

  const onMessage = (ev: WebViewMessageEvent) => {
    const data = String(ev.nativeEvent.data ?? "");
    if (data === "shell-ready") setShellReady(true);
    else if (data === "ready") reportReady();
    else if (data.startsWith("error:")) {
      reportError(data.slice(6) || "PDF preview failed to render.");
    }
  };

  if (bootError) {
    return (
      <View style={styles.center}>
        <Text style={styles.err}>{bootError}</Text>
      </View>
    );
  }

  if (!base64) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <TypedWebView
      ref={webRef}
      source={{
        html: shellHtml,
        baseUrl: "https://cdnjs.cloudflare.com/",
      }}
      style={styles.fill}
      originWhitelist={["*"]}
      mixedContentMode="always"
      javaScriptEnabled
      domStorageEnabled
      setSupportMultipleWindows={false}
      onMessage={onMessage}
      onError={() => reportError("PDF preview could not start.")}
      onHttpError={() => reportError("PDF preview resources could not load.")}
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: "#111" },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    backgroundColor: "#111",
  },
  err: { color: "#f5f5f5", textAlign: "center" },
});
