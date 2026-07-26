import axios from "axios";
import { API_BASE_URL } from "../config/env";
import { API_ROUTES } from "../config/apiRoutes";
import { extractLoginTokens } from "../lib/http/parseLoginResponse";
import {
  getAccountType,
  getRefreshToken,
  getSessionId,
  saveSession,
} from "../features/auth/session/tokenStorage";
import { getClientSessionHeaders } from "../features/auth/session/clientSessionHeaders";
import { isDefinitiveAuthFailure } from "../lib/auth/isDefinitiveAuthFailure";

export { isDefinitiveAuthFailure } from "../lib/auth/isDefinitiveAuthFailure";

let refreshInFlight: Promise<RefreshAccessResult> | null = null;

export type RefreshAccessResult = "ok" | "unauthorized" | "failed";

/**
 * Rotate tokens via POST /auth/refresh (no apiClient — avoids interceptor loops).
 * Distinguishes invalid refresh (clear session) from transport failures (keep session).
 */
export async function refreshAccessTokenResult(): Promise<RefreshAccessResult> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const refresh_token = await getRefreshToken();
    if (!refresh_token) return "unauthorized";

    try {
      const sessionId = await getSessionId();
      const { data } = await axios.post(
        `${API_BASE_URL}${API_ROUTES.auth.refresh}`,
        { refresh_token },
        {
          timeout: 30_000,
          headers: {
            "Content-Type": "application/json",
            ...getClientSessionHeaders({ rich: true }),
            ...(sessionId ? { "X-NQ-Session-Id": sessionId } : {}),
          },
        }
      );
      const tokens = extractLoginTokens(data);
      if (!tokens) return "unauthorized";
      const accountType = (await getAccountType()) ?? tokens.account_type;
      await saveSession(tokens.access_token, accountType, {
        refreshToken: tokens.refresh_token,
        sessionId: tokens.session_id,
      });
      return "ok";
    } catch (error) {
      if (isDefinitiveAuthFailure(error)) return "unauthorized";
      return "failed";
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

/** Rotate tokens via POST /auth/refresh (no apiClient — avoids interceptor loops). */
export async function refreshAccessToken(): Promise<boolean> {
  return (await refreshAccessTokenResult()) === "ok";
}
