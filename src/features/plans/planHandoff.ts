import { Linking, Platform } from "react-native";
import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";
import { canHandOffPlanToWeb } from "../../config/storePolicy";

export type PlanHandoffTarget = "renew" | "billing" | "plans" | "autopay";

/**
 * `unavailable`: the server refused this device (`handoff_not_available`: iOS, signed-out session).
 * `failed`: network, bad response or no browser; the user can simply try again.
 */
export class PlanHandoffError extends Error {
  readonly code: "unavailable" | "failed";
  constructor(code: "unavailable" | "failed") {
    super(`plan handoff ${code}`);
    this.name = "PlanHandoffError";
    this.code = code;
  }
}

type ErrorLike = { response?: { status?: number; data?: { code?: string; error?: unknown; message?: unknown } } };

function isNotAvailable(e: unknown): boolean {
  const r = (e as ErrorLike)?.response;
  if (r?.status !== 403) return false;
  // The server puts the reason in `error` and `message`; its `code` is the generic "forbidden".
  return [r.data?.error, r.data?.message, r.data?.code].includes("handoff_not_available");
}

function readUrl(body: unknown): string | null {
  const b = body as { url?: unknown; data?: { url?: unknown }; result?: { url?: unknown } } | null | undefined;
  const url = b?.data?.url ?? b?.result?.url ?? b?.url;
  return typeof url === "string" && /^https?:\/\//i.test(url) ? url : null;
}

/**
 * Open the exact web plan page, already signed in, in the system browser.
 * The link is single-use with a ~2 minute life: it is minted at the tap, opened at once, and never
 * cached or logged. No-op on iOS (no API call, no link). Throws `PlanHandoffError` on any failure
 * and never opens anything in that case.
 */
export async function openPlanOnWeb(target: PlanHandoffTarget): Promise<void> {
  if (!canHandOffPlanToWeb(Platform.OS)) return;

  let url: string | null;
  try {
    const res = await apiClient.post(API_ROUTES.user.storageWebHandoff, { target });
    url = readUrl(res.data);
  } catch (e) {
    throw new PlanHandoffError(isNotAvailable(e) ? "unavailable" : "failed");
  }
  if (!url) throw new PlanHandoffError("failed");

  try {
    await Linking.openURL(url);
  } catch {
    throw new PlanHandoffError("failed");
  }
}
