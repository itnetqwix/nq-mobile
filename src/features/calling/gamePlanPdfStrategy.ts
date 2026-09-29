import type { ReportScreenshotItem } from "./reportDataUtils";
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
 * On-device PDF only when server stitch is off — base64 + expo-print of every frame
 * runs on the JS thread and froze publish (worst on Android).
 */
export function shouldGenerateClientGamePlanPdf(
  payloadItems: ReportScreenshotItem[] | Array<{ imageUrl?: string }>
): boolean {
  if (!isPdfPrintAvailable() || !reportPayloadHasImages(payloadItems)) return false;
  return !shouldUseServerGamePlanPdfStitch(payloadItems);
}
