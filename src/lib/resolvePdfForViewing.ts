import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";
import { apiClient } from "../api/client";
import { API_ROUTES } from "../config/apiRoutes";
import { extractPresignedPutUrl } from "./http/extractPresignedUrl";
import { pdfReadAccessDirectoryFromFileUri } from "./pdfPathUtils";

export { pdfReadAccessDirectoryFromFileUri } from "./pdfPathUtils";

/** Extract bare S3 object key from a stored key or public URL. */
export function s3KeyFromMediaUri(uri: string): string | null {
  const raw = String(uri ?? "").trim();
  if (
    !raw ||
    raw.startsWith("file://") ||
    raw.startsWith("data:") ||
    raw.startsWith("content://")
  ) {
    return null;
  }
  if (raw.startsWith("http://") || raw.startsWith("https://")) {
    try {
      const pathname = new URL(raw).pathname.replace(/^\/+/, "");
      return pathname || null;
    } catch {
      return null;
    }
  }
  return raw.replace(/^\/+/, "") || null;
}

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

/** Presigned GET when possible, then cache locally for in-app PDF preview. */
export async function resolvePdfForViewing(sourceUri: string): Promise<ResolvedPdfForViewing> {
  let accessUrl = sourceUri;
  const key = s3KeyFromMediaUri(sourceUri);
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
    throw new Error("Could not download PDF.");
  }
  const fileUri = dl.uri.startsWith("file://") ? dl.uri : `file://${dl.uri}`;
  return {
    localUri: await toPlatformAccessiblePdfUri(fileUri),
    accessUrl,
    fileUri,
    readAccessDir: pdfReadAccessDirectory(fileUri),
  };
}
