import { useCallback, useEffect, useRef } from "react";
import * as Linking from "expo-linking";
import { useAppSelector } from "../../store/hooks";
import { navigationRef } from "../../navigation/navigationRef";
import { AccountType } from "../../constants/accountType";
import { parseAffiliateUrl } from "./lib/affiliateLink";
import { saveReferralTouch } from "./lib/referralTouchStore";
import { postAffiliateClick } from "./api/affiliateApi";

type Pending = { code: string; role?: "expert" | "enthusiast" };

/**
 * Listens for partner links opened on this device (universal links, app links, netqwix://).
 * Short links (`/a/<slug>`) never reach the web server when the app opens them, so the click is
 * logged from here. The partner code is kept for 30 days; signed-out visitors land on sign-up.
 */
export function AffiliateLinkBridge() {
  const status = useAppSelector((s) => s.auth.status);
  const handled = useRef(new Set<string>());
  const pending = useRef<Pending | null>(null);
  const statusRef = useRef(status);
  statusRef.current = status;

  const openSignUp = useCallback((p: Pending) => {
    const go = (): boolean => {
      if (!navigationRef.isReady()) return false;
      (navigationRef as any).navigate("Auth", {
        screen: "SignUp",
        params: {
          referralCode: p.code,
          ...(p.role
            ? { lockedAccountType: p.role === "expert" ? AccountType.TRAINER : AccountType.TRAINEE }
            : {}),
        },
      });
      return true;
    };
    if (go()) return;
    let tries = 0;
    const timer = setInterval(() => {
      if (go() || ++tries >= 30) clearInterval(timer);
    }, 250);
  }, []);

  const handle = useCallback(
    async (url: string | null) => {
      const parsed = parseAffiliateUrl(url);
      if (!parsed || !url || handled.current.has(url)) return;
      handled.current.add(url);

      let touch: { code: string; aff_click?: string; role?: "expert" | "enthusiast" } | null = null;
      if (parsed.kind === "short") {
        const res = await postAffiliateClick(parsed.slug);
        if (res.active) touch = { code: res.code, aff_click: res.click_id, role: res.role };
      } else if (parsed.code) {
        touch = { code: parsed.code, aff_click: parsed.clickId, role: parsed.role };
      }
      if (!touch) return;

      // Someone already signed in keeps their account: the click is logged, nothing else changes.
      const current = statusRef.current;
      if (current === "signedIn") return;
      await saveReferralTouch(touch);
      pending.current = { code: touch.code, role: touch.role };
      if (current === "signedOut") {
        openSignUp(pending.current);
        pending.current = null;
      }
    },
    [openSignUp]
  );

  useEffect(() => {
    void Linking.getInitialURL().then((u) => handle(u));
    const sub = Linking.addEventListener("url", ({ url }) => void handle(url));
    return () => sub.remove();
  }, [handle]);

  // Link arrived while the session was still loading: open sign-up once we know they are signed out.
  useEffect(() => {
    if (status === "signedOut" && pending.current) {
      openSignUp(pending.current);
      pending.current = null;
    }
    if (status === "signedIn") pending.current = null;
  }, [status, openSignUp]);

  return null;
}
