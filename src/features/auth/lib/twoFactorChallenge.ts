/**
 * Accounts with two-factor on get `{ two_factor_required, challenge_token }` instead of tokens.
 * Every sign-in route turns that into a `TwoFactorRequiredError` so the screen can ask for the code.
 */
export type TwoFactorChallenge = { challengeToken: string; rememberMe?: boolean };

function record(x: unknown): Record<string, unknown> {
  return x !== null && typeof x === "object" ? (x as Record<string, unknown>) : {};
}

export function extractTwoFactorChallenge(payload: unknown): TwoFactorChallenge | null {
  const root = record(payload);
  const data = record(root.data);
  for (const block of [record(root.result).data, record(data.result).data, data, root]) {
    const { two_factor_required, challenge_token } = record(block);
    if (two_factor_required === true && typeof challenge_token === "string" && challenge_token) {
      return { challengeToken: challenge_token };
    }
  }
  return null;
}

export class TwoFactorRequiredError extends Error {
  constructor(readonly twoFactor: TwoFactorChallenge) {
    super("two_factor_required");
    this.name = "TwoFactorRequiredError";
  }
}

export function throwIfTwoFactorRequired(payload: unknown): void {
  const challenge = extractTwoFactorChallenge(payload);
  if (challenge) throw new TwoFactorRequiredError(challenge);
}

export function getTwoFactorChallenge(error: unknown): TwoFactorChallenge | null {
  return (record(error).twoFactor as TwoFactorChallenge | undefined) ?? null;
}
