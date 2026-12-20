import {
  normalizeClickId,
  normalizePartnerCode,
  normalizeSlug,
  parseAffiliateUrl,
} from "../affiliateLink";
import {
  REFERRAL_TOUCH_KEY,
  REFERRAL_TOUCH_TTL_MS,
  clearReferralTouch,
  isTouchFresh,
  loadReferralTouch,
  saveReferralTouch,
} from "../referralTouchStore";
import AsyncStorage from "@react-native-async-storage/async-storage";

describe("parseAffiliateUrl", () => {
  it("reads https short links on the known hosts", () => {
    expect(parseAffiliateUrl("https://www.netqwix.com/a/jane-golf")).toEqual({ kind: "short", slug: "jane-golf" });
    expect(parseAffiliateUrl("https://staging-netqwix.com/a/Jane-Golf?utm_source=x")).toEqual({ kind: "short", slug: "jane-golf" });
    expect(parseAffiliateUrl("https://www.netqwix.com/a/jane-golf/")).toEqual({ kind: "short", slug: "jane-golf" });
  });

  it("reads the custom scheme", () => {
    expect(parseAffiliateUrl("netqwix://a/jane-golf")).toEqual({ kind: "short", slug: "jane-golf" });
    expect(parseAffiliateUrl("netqwix:///a/jane-golf")).toEqual({ kind: "short", slug: "jane-golf" });
  });

  it("reads sign-up links the web route produced", () => {
    expect(
      parseAffiliateUrl("https://www.netqwix.com/sign-up?code=jane%20glf2&aff_click=ABCDEF0123456789&role=enthusiast&utm_source=aff")
    ).toEqual({ kind: "signup", code: "JANEGLF2", clickId: "abcdef0123456789", role: "enthusiast" });
    expect(parseAffiliateUrl("netqwix://signup?code=SHARER27")).toEqual({ kind: "signup", code: "SHARER27", clickId: undefined, role: undefined });
  });

  it("ignores other hosts, schemes and paths", () => {
    expect(parseAffiliateUrl("https://evil.example/a/jane-golf")).toBeNull();
    expect(parseAffiliateUrl("https://www.netqwix.com.evil.example/a/jane-golf")).toBeNull();
    expect(parseAffiliateUrl("http://www.netqwix.com/a/jane-golf")).toBeNull();
    expect(parseAffiliateUrl("https://www.netqwix.com/dashboard")).toBeNull();
    expect(parseAffiliateUrl("https://www.netqwix.com/a/x/y")).toBeNull();
    expect(parseAffiliateUrl("https://www.netqwix.com/sign-up")).toBeNull();
    expect(parseAffiliateUrl("netqwix://login")).toBeNull();
  });

  it("rejects bad slugs, junk and oversized input without throwing", () => {
    for (const u of [
      "https://www.netqwix.com/a/ab",
      "https://www.netqwix.com/a/Bad_Slug",
      "https://www.netqwix.com/a/..%2Fx",
      "https://www.netqwix.com/a/%E0%A4%A",
      "https://www.netqwix.com/a/" + "a".repeat(60),
      "https://www.netqwix.com/" + "a".repeat(3000),
      "",
      null,
      undefined,
    ]) {
      expect(parseAffiliateUrl(u as any)).toBeNull();
    }
  });

  it("drops malformed codes and click ids but keeps a valid role", () => {
    expect(parseAffiliateUrl("https://www.netqwix.com/sign-up?code=$$$&aff_click=zz&role=expert")).toEqual({
      kind: "signup", code: undefined, clickId: undefined, role: "expert",
    });
    expect(parseAffiliateUrl("https://www.netqwix.com/sign-up?code=ab&aff_click=zz")).toBeNull();
  });
});

describe("normalizers", () => {
  it("normalises codes, ids and slugs", () => {
    expect(normalizePartnerCode(" jane glf2 ")).toBe("JANEGLF2");
    expect(normalizePartnerCode("abc")).toBe("");
    expect(normalizePartnerCode("<script>")).toBe("");
    expect(normalizeClickId("ABCDEF01")).toBe("abcdef01");
    expect(normalizeClickId("xyz")).toBe("");
    expect(normalizeSlug("Jane-Golf")).toBe("jane-golf");
    expect(normalizeSlug("-bad-")).toBe("");
  });
});

describe("referral touch store", () => {
  beforeEach(async () => {
    await clearReferralTouch();
  });

  it("saves, loads and clears", async () => {
    await saveReferralTouch({ code: "janeglf2", aff_click: "abcdef0123456789", role: "enthusiast" });
    expect(await loadReferralTouch()).toMatchObject({ code: "JANEGLF2", aff_click: "abcdef0123456789", role: "enthusiast" });
    await clearReferralTouch();
    expect(await loadReferralTouch()).toBeNull();
  });

  it("a newer touch replaces an older one", async () => {
    await saveReferralTouch({ code: "FIRST222", aff_click: "aaaaaaaa" });
    await saveReferralTouch({ code: "SECOND22" });
    expect(await loadReferralTouch()).toMatchObject({ code: "SECOND22", aff_click: undefined });
  });

  it("expires after 30 days and cleans up", async () => {
    const old = new Date(Date.now() - REFERRAL_TOUCH_TTL_MS - 1000).toISOString();
    await AsyncStorage.setItem(REFERRAL_TOUCH_KEY, JSON.stringify({ code: "OLDCODE2", first_seen_at: old }));
    expect(await loadReferralTouch()).toBeNull();
    expect(await AsyncStorage.getItem(REFERRAL_TOUCH_KEY)).toBeNull();
    expect(isTouchFresh({ first_seen_at: new Date().toISOString() })).toBe(true);
    expect(isTouchFresh({ first_seen_at: new Date(Date.now() + 86_400_000).toISOString() })).toBe(false);
  });

  it("ignores corrupt storage and invalid codes", async () => {
    await AsyncStorage.setItem(REFERRAL_TOUCH_KEY, "{not json");
    expect(await loadReferralTouch()).toBeNull();
    await saveReferralTouch({ code: "no" });
    expect(await AsyncStorage.getItem(REFERRAL_TOUCH_KEY)).toBe("{not json");
  });
});
