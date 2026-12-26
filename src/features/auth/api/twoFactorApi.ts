import { apiClient } from "../../../api/client";
import { API_ROUTES } from "../../../config/apiRoutes";
import { extractLoginTokens, type LoginTokens } from "../../../lib/http/parseLoginResponse";

/** Finish a sign-in that was held for two-factor. `code` is an authenticator or recovery code. */
export async function postTwoFactorChallenge(payload: {
  challengeToken: string;
  code: string;
}): Promise<LoginTokens> {
  const { data } = await apiClient.post(API_ROUTES.auth.twoFactorLoginChallenge, {
    challenge_token: payload.challengeToken,
    code: payload.code.trim(),
  });
  const tokens = extractLoginTokens(data);
  if (!tokens) throw new Error("Could not sign you in. Please try again.");
  return tokens;
}
