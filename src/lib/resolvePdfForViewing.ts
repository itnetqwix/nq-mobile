import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";
import { apiClient } from "../api/client";
import { API_ROUTES } from "../config/apiRoutes";
import { extractPresignedPutUrl } from "./http/extractPresignedUrl";
import { assertLocalFileIsPdf } from "./pdfFileUtils";
import {
  pdfReadAccessDirectoryFromFileUri,
  s3KeyFromMediaUri,
} from "./pdfPathUtils";

export { pdfReadAccessDirectoryFromFileUri, s3KeyFromMediaUri } from "./pdfPathUtils";

/** iOS WKWebView allowingReadAccessToURL directory for a local PDF. */
export function pdfReadAccessDirectory(fileUri: string): string | undefined {
  return pdfReadAccessDirectoryFromFileUri(
    fileUri,
    FileSystem.cacheDirectory ?? FileSystem.documentDirectory
  );
}

/**
 * Android intents need content:// for sandboxed files.
 * iOS keeps file:// (Share + WKWebView).
 */
export async function toPlatformAccessiblePdfUri(localUri: string): Promise<string> {
  const uri = String(localUri ?? "").trim();
  if (!uri) return uri;
  if (Platform.OS === "android" && uri.startsWith("file://")) {
    try {
      return await FileSystem.getContentUriAsync(uri);
    } catch {
      return uri;
    }
  }
  return uri;
}

/** @deprecated use toPlatformAccessiblePdfUri */
export const toWebViewAccessiblePdfUri = toPlatformAccessiblePdfUri;

export type ResolvedPdfForViewing = {
  localUri: string;
  accessUrl: string;
  fileUri: string | null;
  readAccessDir: string | undefined;
};

export const PDF_RESOLVE_TIMEOUT_MS = 30_000;

export async function resolvePdfForViewingWithTimeout(
  sourceUri: string,
  timeoutMs = PDF_RESOLVE_TIMEOUT_MS
): Promise<ResolvedPdfForViewing> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      resolvePdfForViewing(sourceUri),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new Error(
                "Opening the PDF timed out. Check your connection and try again."
              )
            ),
          timeoutMs
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Presigned GET when possible, then cache locally for in-app PDF preview. */
export async function resolvePdfForViewing(sourceUri: string): Promise<ResolvedPdfForViewing> {
  let accessUrl = sourceUri;
  let key = s3KeyFromMediaUri(sourceUri);
  if (key) {
    try {
      key = decodeURIComponent(key);
    } catch {
      /* keep raw key */
    }
  }
  if (key && !sourceUri.startsWith("file://") && !sourceUri.startsWith("content://")) {
    try {
      const res = await apiClient.post(API_ROUTES.common.fileDownloadUrl, { key });
      const signed = extractPresignedPutUrl(res.data);
      if (signed) accessUrl = signed;
    } catch {
      /* fall back to direct URL */
    }
  }

  if (accessUrl.startsWith("file://")) {
    await assertLocalFileIsPdf(accessUrl);
    return {
      localUri: await toPlatformAccessiblePdfUri(accessUrl),
      accessUrl,
      fileUri: accessUrl,
      readAccessDir: pdfReadAccessDirectory(accessUrl),
    };
  }

  if (accessUrl.startsWith("content://")) {
    return {
      localUri: accessUrl,
      accessUrl,
      fileUri: null,
      readAccessDir: undefined,
    };
  }

  const dest = `${FileSystem.cacheDirectory}locker-pdf-${Date.now()}.pdf`;
  const dl = await FileSystem.downloadAsync(accessUrl, dest);
  if (dl.status < 200 || dl.status >= 300) {
    throw new Error(
      `Could not download PDF (HTTP ${dl.status}). Re-save the game plan, or check your connection.`
    );
  }
  const fileUri = dl.uri.startsWith("file://") ? dl.uri : `file://${dl.uri}`;
  try {
    await assertLocalFileIsPdf(fileUri);
  } catch (err) {
    try {
      await FileSystem.deleteAsync(fileUri, { idempotent: true });
    } catch {
      /* ignore */
    }
    throw err;
  }
  return {
    localUri: await toPlatformAccessiblePdfUri(fileUri),
    accessUrl,
    fileUri,
    readAccessDir: pdfReadAccessDirectory(fileUri),
  };
}
