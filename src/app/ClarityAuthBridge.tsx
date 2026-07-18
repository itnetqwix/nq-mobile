import { useEffect } from "react";
import { useAppSelector } from "../store/hooks";
import { selectAuthStatus, selectAuthUser } from "../store/selectors";
import { clearClarityUser, identifyClarityUser } from "../lib/clarity";

/** Tie Clarity sessions to the signed-in NetQwix account. */
export function ClarityAuthBridge() {
  const status = useAppSelector(selectAuthStatus);
  const user = useAppSelector(selectAuthUser);

  useEffect(() => {
    if (status === "signedIn" && user) {
      identifyClarityUser(user as Record<string, unknown>);
      return;
    }
    if (status === "signedOut") {
      clearClarityUser();
    }
  }, [status, user]);

  return null;
}
