import { apiClient } from "../../../api/client";

function inner<T>(res: { data?: unknown }): T {
  const root = res.data as Record<string, unknown> | undefined;
  return ((root?.data ?? root) as T) ?? ({} as T);
}

export type AffiliateClickResult =
  | { active: false }
  | { active: true; click_id: string; code: string; partner_name?: string; role?: "expert" | "enthusiast" };

/** Logs a click for a short link opened inside the app (the web route never sees these). */
export async function postAffiliateClick(slug: string): Promise<AffiliateClickResult> {
  try {
    const res = await apiClient.post("/affiliate/click", { slug });
    const d = inner<any>(res);
    if (!d?.active || !d.click_id || !d.code) return { active: false };
    const role = d.query?.role === "expert" || d.query?.role === "enthusiast" ? d.query.role : undefined;
    return { active: true, click_id: String(d.click_id), code: String(d.code), partner_name: d.partner_name, role };
  } catch {
    return { active: false };
  }
}

/** Partner-code lookup for the type-in field. Always resolves; invalid or unreachable means not valid. */
export async function fetchAffiliateResolve(code: string): Promise<{ valid: boolean; partnerName?: string }> {
  try {
    const res = await apiClient.get(`/affiliate/resolve/${encodeURIComponent(code)}`);
    const d = inner<any>(res);
    return d?.valid ? { valid: true, partnerName: d.partner_name } : { valid: false };
  } catch {
    return { valid: false };
  }
}
