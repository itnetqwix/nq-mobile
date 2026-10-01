import { useEffect } from "react";
import { useAppSelector } from "../store/hooks";
import { selectAuthStatus, selectAuthUser } from "../store/selectors";
import { clearLogRocketUser, identifyLogRocketUser } from "../lib/logrocket";
import { clearSentryUser, identifySentryUser } from "../lib/sentry";

/** Tie LogRocket replays + Sentry events to the signed-in NetQwix account. */
export function LogRocketAuthBridge() {
  const status = useAppSelector(selectAuthStatus);
  const user = useAppSelector(selectAuthUser);

  useEffect(() => {
    if (status === "signedIn" && user) {
      identifyLogRocketUser(user as Record<string, unknown>);
      identifySentryUser(user as Record<string, unknown>);
      return;
    }
    if (status === "signedOut") {
      clearLogRocketUser();
      clearSentryUser();
    }
  }, [status, user]);

  return null;
}
