/** Decode JWT payload (no signature verification — server verifies). */
export function decodeJwtPayload(token: string): Record<string, unknown> {
  try {
    const part = token.split(".")[1];
    if (!part) return {};
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const json = atob(padded);
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function emailFromIdToken(idToken: string): string | null {
  const payload = decodeJwtPayload(idToken);
  const email = payload.email;
  return typeof email === "string" && email.includes("@") ? email.toLowerCase() : null;
}

export function nameFromIdToken(idToken: string): string {
  const payload = decodeJwtPayload(idToken);
  if (typeof payload.name === "string" && payload.name.trim()) return payload.name.trim();
  const given = typeof payload.given_name === "string" ? payload.given_name : "";
  const family = typeof payload.family_name === "string" ? payload.family_name : "";
  return [given, family].filter(Boolean).join(" ").trim();
}

export function pictureFromIdToken(idToken: string): string {
  const payload = decodeJwtPayload(idToken);
  return typeof payload.picture === "string" ? payload.picture.trim() : "";
}
