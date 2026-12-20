import AsyncStorage from "@react-native-async-storage/async-storage";
import { normalizeClickId, normalizePartnerCode } from "./affiliateLink";

/** First-touch partner attribution kept on the device, same 30 days as the web app. */
export const REFERRAL_TOUCH_KEY = "nq_referral_touch_v1";
export const REFERRAL_TOUCH_TTL_MS = 30 * 86_400_000;

export type ReferralTouch = {
  code: string;
  aff_click?: string;
  role?: "expert" | "enthusiast";
  first_seen_at: string;
};

export function isTouchFresh(t: { first_seen_at?: string } | null | undefined, now = Date.now()): boolean {
  const at = t?.first_seen_at ? Date.parse(t.first_seen_at) : NaN;
  return Number.isFinite(at) && now - at >= 0 && now - at <= REFERRAL_TOUCH_TTL_MS;
}

export async function loadReferralTouch(): Promise<ReferralTouch | null> {
  try {
    const raw = await AsyncStorage.getItem(REFERRAL_TOUCH_KEY);
    if (!raw) return null;
    const j = JSON.parse(raw);
    const code = normalizePartnerCode(j?.code);
    if (!code || !isTouchFresh(j)) {
      await AsyncStorage.removeItem(REFERRAL_TOUCH_KEY).catch(() => undefined);
      return null;
    }
    const role = j.role === "expert" || j.role === "enthusiast" ? j.role : undefined;
    return { code, aff_click: normalizeClickId(j.aff_click) || undefined, role, first_seen_at: j.first_seen_at };
  } catch {
    return null;
  }
}

/** A newer partner touch replaces an older one (the latest link the person opened wins). */
export async function saveReferralTouch(input: { code: string; aff_click?: string; role?: "expert" | "enthusiast" }): Promise<void> {
  const code = normalizePartnerCode(input.code);
  if (!code) return;
  const touch: ReferralTouch = {
    code,
    aff_click: normalizeClickId(input.aff_click) || undefined,
    role: input.role,
    first_seen_at: new Date().toISOString(),
  };
  try {
    await AsyncStorage.setItem(REFERRAL_TOUCH_KEY, JSON.stringify(touch));
  } catch {
    /* storage full or blocked: attribution simply falls back to the typed code */
  }
}

export async function clearReferralTouch(): Promise<void> {
  try {
    await AsyncStorage.removeItem(REFERRAL_TOUCH_KEY);
  } catch {
    /* ignore */
  }
}
