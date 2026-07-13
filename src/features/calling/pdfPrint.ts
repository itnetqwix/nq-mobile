/**
 * Game-plan PDF via expo-print (must be in native dev/production builds).
 * Static import so Metro bundles the native module; dynamic import often fails silently.
 */

import * as Print from "expo-print";
import { Platform } from "react-native";

import { assertLocalFileIsPdf } from "../../lib/pdfFileUtils";

export type PdfPrintResult = {
  uri: string;
};

/** True when the native print module is linked in this binary. */
export function isPdfPrintAvailable(): boolean {
  return (
    typeof Print.printToFileAsync === "function" &&
    typeof Print.printAsync === "function"
  );
}

/**
 * Renders HTML to a temporary PDF file.
 * @throws when expo-print is unavailable (e.g. Expo Go without dev client rebuild).
 */
export async function printHtmlToPdfFile(html: string): Promise<PdfPrintResult> {
  if (!isPdfPrintAvailable()) {
    throw new Error(
      "PDF export is not available in this build. Rebuild the dev client after installing expo-print (npm run ios:device / android:install-dev)."
    );
  }
  /**
   * iOS: specifying letter-sized points keeps output consistent.
   * Android: explicit width/height can produce blank/cropped output on some OEM WebView builds,
   * so we let the native print module pick defaults.
   */
  const result = await Print.printToFileAsync(
    Platform.OS === "ios"
      ? { html, base64: false, width: 612, height: 792 }
      : { html, base64: false }
  );
  if (!result?.uri) {
    throw new Error("PDF export failed — no file was created.");
  }
  const uri = result.uri.startsWith("file://") ? result.uri : `file://${result.uri}`;
  await assertLocalFileIsPdf(uri);
  return { uri };
}
