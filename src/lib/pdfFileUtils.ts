import * as FileSystem from "expo-file-system/legacy";

/**
 * True when the local file looks like a real PDF (not HTML/XML/AccessDenied).
 * Corrupt expo-print output and S3 error bodies fail this check.
 */
export async function assertLocalFileIsPdf(
  uri: string,
  opts?: { minBytes?: number }
): Promise<void> {
  const fileUri = String(uri ?? "").trim();
  if (!fileUri) throw new Error("PDF file path is empty.");

  const info = await FileSystem.getInfoAsync(fileUri);
  if (!info.exists) throw new Error("PDF file was not created.");
  const size =
    typeof (info as { size?: number }).size === "number"
      ? (info as { size: number }).size
      : 0;
  const minBytes = opts?.minBytes ?? 200;
  if (size > 0 && size < minBytes) {
    throw new Error("PDF file is empty or too small to open.");
  }

  let head = "";
  try {
    head = await FileSystem.readAsStringAsync(fileUri, {
      encoding: FileSystem.EncodingType.UTF8,
      length: 8,
      position: 0,
    } as FileSystem.ReadingOptions);
  } catch {
    // Some builds ignore length/position — fall back to a tiny base64 peek.
    const b64 = await FileSystem.readAsStringAsync(fileUri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    head = b64.startsWith("JVBERi") ? "%PDF-" : b64.slice(0, 16);
  }

  if (!head.startsWith("%PDF")) {
    throw new Error(
      "The saved file is not a valid PDF (often an S3 error page or a failed print). Try saving the plan again."
    );
  }
}

export async function isLocalFilePdf(uri: string): Promise<boolean> {
  try {
    await assertLocalFileIsPdf(uri);
    return true;
  } catch {
    return false;
  }
}
