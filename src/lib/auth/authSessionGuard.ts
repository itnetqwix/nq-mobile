/** Bumped when a new session is established — in-flight hydrate must not clobber it. */
let authEpoch = 0;

/** After login/hydrate, suppress global 401 sign-out briefly while queries settle. */
let authGraceUntilMs = 0;

const AUTH_GRACE_MS = 20_000;

export function getAuthEpoch(): number {
  return authEpoch;
}

export function bumpAuthEpoch(): number {
  authEpoch += 1;
  return authEpoch;
}

export function markAuthSessionEstablished(): void {
  bumpAuthEpoch();
  authGraceUntilMs = Date.now() + AUTH_GRACE_MS;
}

export function isInAuthGracePeriod(): boolean {
  return Date.now() < authGraceUntilMs;
}

let signOutsRunning = 0;

/**
 * Wraps a sign-out the person asked for. The server revokes the session before the app has
 * dropped its token, so requests still in flight come back 401; those are not an expiry.
 */
export async function whileSigningOut<T>(work: () => Promise<T>): Promise<T> {
  signOutsRunning += 1;
  try {
    return await work();
  } finally {
    signOutsRunning -= 1;
  }
}

export function isSigningOut(): boolean {
  return signOutsRunning > 0;
}

let expectedEnds = 0;

/**
 * Held around an action after which the server ends the session itself (account deletion,
 * pause). A 401 meanwhile is not an expiry. Returns the release, safe to call twice.
 */
export function expectSessionEnd(): () => void {
  expectedEnds += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    expectedEnds -= 1;
  };
}

export function isSessionEndExpected(): boolean {
  return expectedEnds > 0;
}
