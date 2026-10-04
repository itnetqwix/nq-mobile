import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";

function delay(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/** Network drop, timeout, 5xx, 408, 429 — worth retrying. 4xx validation/auth is not. */
export function isRetryableRequestError(err: unknown): boolean {
  const status = (err as { response?: { status?: number } } | null)?.response?.status;
  if (!status) return true;
  return status >= 500 || status === 408 || status === 429;
}

async function postWithRetry<T>(
  url: string,
  payload: unknown,
  attempts = 3
): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await apiClient.post(url, payload);
      return res.data as T;
    } catch (err) {
      lastError = err;
      if (!isRetryableRequestError(err) || i === attempts - 1) throw err;
      await delay(800 * 2 ** i);
    }
  }
  throw lastError;
}

export async function requestScreenshotUpload(payload: {
  sessions: string;
  trainer: string;
  trainee: string;
  /** Must match the PUT Content-Type (mobile captures are JPEG). */
  contentType?: string;
}): Promise<{ data?: { url?: string } }> {
  return postWithRetry(API_ROUTES.report.addImage, {
    ...payload,
    contentType: payload.contentType ?? "image/jpeg",
  });
}

export async function fetchSessionReport(payload: {
  sessions: string;
  trainer: string;
  trainee: string;
}) {
  const res = await apiClient.post(API_ROUTES.report.get, payload);
  return res.data;
}

/** Replace an existing report image key after crop (returns presigned PUT url). */
export async function requestCropImageUpload(payload: {
  sessions: string;
  trainer: string;
  trainee: string;
  oldFile: string;
  contentType?: string;
}) {
  const res = await apiClient.post(API_ROUTES.report.cropImage, {
    ...payload,
    contentType: payload.contentType ?? "image/jpeg",
  });
  return res.data;
}

export async function saveScreenshotToReport(payload: {
  sessions: string;
  trainer: string;
  trainee: string;
  title: string;
  topic: string;
  reportData: Array<{ imageUrl: string; title?: string; description?: string }>;
  publish?: boolean;
}) {
  return postWithRetry(API_ROUTES.report.create, {
    ...payload,
    publish: payload.publish ?? false,
  });
}

export async function saveSessionGamePlan(payload: {
  sessions: string;
  trainer: string;
  trainee: string;
  title: string;
  topic: string;
  reportData: Array<{ imageUrl: string; title?: string; description?: string }>;
  publish: boolean;
  /** True when the client already uploaded a PDF via pdf-upload-url. */
  clientPdfUploaded?: boolean;
  /** S3 object key for the uploaded PDF (pdf-plan/...). */
  pdfKey?: string;
}) {
  return postWithRetry(API_ROUTES.report.create, payload);
}

export async function retryGamePlanPdf(payload: {
  sessions: string;
  trainer: string;
  trainee: string;
}) {
  const res = await apiClient.post(API_ROUTES.report.retryPdf, payload);
  return res.data;
}

export async function removeReportImage(payload: {
  sessions: string;
  trainer: string;
  trainee: string;
  filename: string;
}) {
  const res = await apiClient.post(API_ROUTES.report.removeImage, payload);
  return res.data;
}
