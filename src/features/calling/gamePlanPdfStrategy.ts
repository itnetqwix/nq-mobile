import type { ReportScreenshotItem } from "./reportDataUtils";
import { Platform } from "react-native";
import { SERVER_GAME_PLAN_PDF_ENABLED } from "../../config/env";
import { isPdfPrintAvailable } from "./pdfPrint";

export function reportPayloadHasImages(
  items: Array<{ imageUrl?: string }>
): boolean {
  return items.some((row) => typeof row.imageUrl === "string" && row.imageUrl.length > 0);
}

/** When true, mobile skips expo-print + presigned PDF upload; backend BullMQ stitches. */
export function shouldUseServerGamePlanPdfStitch(
  payloadItems: ReportScreenshotItem[] | Array<{ imageUrl?: string }>
): boolean {
  return SERVER_GAME_PLAN_PDF_ENABLED && reportPayloadHasImages(payloadItems);
}

/**
 * Android OEM WebViews often fail client PDF layout — try on-device PDF first when
 * expo-print is linked, then fall back to server stitch if upload fails.
 */
export function shouldGenerateClientGamePlanPdf(
  payloadItems: ReportScreenshotItem[] | Array<{ imageUrl?: string }>
): boolean {
  if (!isPdfPrintAvailable() || !reportPayloadHasImages(payloadItems)) return false;
  if (Platform.OS === "android") return true;
  return !shouldUseServerGamePlanPdfStitch(payloadItems);
}
