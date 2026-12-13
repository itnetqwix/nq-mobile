import { useEffect } from "react";
import { useAppSelector } from "../store/hooks";
import { selectAuthStatus, selectAuthUser } from "../store/selectors";
import { identifyPostHogUser, resetPostHogUser } from "../lib/posthog";
import { clearSentryUser, identifySentryUser } from "../lib/sentry";

/** Tie PostHog and Sentry events to the signed-in NetQwix account. */
export function AuthIdentityBridge() {
  const status = useAppSelector(selectAuthStatus);
  const user = useAppSelector(selectAuthUser);

  useEffect(() => {
    if (status === "signedIn" && user) {
      identifySentryUser(user as Record<string, unknown>);
      identifyPostHogUser(user as Record<string, unknown>);
      return;
    }
    if (status === "signedOut") {
      clearSentryUser();
      resetPostHogUser();
    }
  }, [status, user]);

  return null;
}
