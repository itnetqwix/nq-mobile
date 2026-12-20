/**
 * Pure parsing for partner (affiliate) links. No React Native imports so it can be unit tested.
 *
 * Understands:
 *   https://www.netqwix.com/a/jane-golf        short link (the app must log the click itself)
 *   netqwix://a/jane-golf                      same, custom scheme
 *   https://www.netqwix.com/sign-up?code=X&aff_click=Y&role=enthusiast   link the web route produced
 *   netqwix://signup?code=X
 */

export const AFFILIATE_LINK_HOSTS = [
  "www.netqwix.com",
  "netqwix.com",
  "staging-netqwix.com",
  "www.staging-netqwix.com",
] as const;

export type ParsedAffiliateLink =
  | { kind: "short"; slug: string }
  | { kind: "signup"; code?: string; clickId?: string; role?: "expert" | "enthusiast" };

/** Same rule as the API: uppercase, no spaces, 4 to 20 letters/digits. */
export function normalizePartnerCode(raw: unknown): string {
  const code = String(raw ?? "").replace(/\s+/g, "").toUpperCase();
  return /^[A-Z0-9]{4,20}$/.test(code) ? code : "";
}

export function normalizeClickId(raw: unknown): string {
  const id = String(raw ?? "").trim().toLowerCase();
  return /^[a-f0-9]{8,64}$/.test(id) ? id : "";
}

export function normalizeSlug(raw: unknown): string {
  const slug = String(raw ?? "").trim().toLowerCase();
  if (slug.length < 3 || slug.length > 40) return "";
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ? slug : "";
}

function parseQuery(qs: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!qs) return out;
  for (const part of qs.split("&")) {
    if (!part) continue;
    const eq = part.indexOf("=");
    const k = eq < 0 ? part : part.slice(0, eq);
    const v = eq < 0 ? "" : part.slice(eq + 1);
    try {
      out[decodeURIComponent(k.replace(/\+/g, " "))] = decodeURIComponent(v.replace(/\+/g, " "));
    } catch {
      /* skip malformed pair */
    }
  }
  return out;
}

function splitUrl(url: string): { path: string; query: Record<string, string> } | null {
  const web = /^https:\/\/([^/?#:]+)(?::\d+)?(\/[^?#]*)?(?:\?([^#]*))?/i.exec(url);
  if (web) {
    const host = web[1].toLowerCase();
    if (!(AFFILIATE_LINK_HOSTS as readonly string[]).includes(host)) return null;
    return { path: web[2] ?? "/", query: parseQuery(web[3]) };
  }
  const app = /^netqwix:\/\/\/?([^?#]*)(?:\?([^#]*))?/i.exec(url);
  if (app) return { path: `/${app[1]}`, query: parseQuery(app[2]) };
  return null;
}

export function parseAffiliateUrl(url: string | null | undefined): ParsedAffiliateLink | null {
  if (!url || typeof url !== "string" || url.length > 2048) return null;
  const parts = splitUrl(url.trim());
  if (!parts) return null;
  const segs = parts.path.split("/").filter(Boolean);

  if (segs[0]?.toLowerCase() === "a" && segs.length === 2) {
    let slug = "";
    try {
      slug = normalizeSlug(decodeURIComponent(segs[1]));
    } catch {
      slug = "";
    }
    return slug ? { kind: "short", slug } : null;
  }

  const first = segs[0]?.toLowerCase();
  if (segs.length === 1 && (first === "sign-up" || first === "signup")) {
    const code = normalizePartnerCode(parts.query.code);
    const clickId = normalizeClickId(parts.query.aff_click);
    const roleRaw = String(parts.query.role ?? "").toLowerCase();
    const role = roleRaw === "expert" || roleRaw === "enthusiast" ? roleRaw : undefined;
    if (!code && !clickId && !role) return null;
    return { kind: "signup", code: code || undefined, clickId: clickId || undefined, role };
  }
  return null;
}
