/** Profile fields for Stripe Tax — no invented US state. */

export type TraineeBillingAddress = {
  country: string;
  state?: string;
  postal_code?: string;
  city?: string;
  line1?: string;
};

function pickString(...values: unknown[]): string {
  for (const v of values) {
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

export function resolveTraineeBillingAddress(
  user: Record<string, unknown> | null | undefined
): TraineeBillingAddress {
  const extra =
    user?.extraInfo && typeof user.extraInfo === "object"
      ? (user.extraInfo as Record<string, unknown>)
      : null;

  const country = pickString(user?.country, extra?.country) || "US";
  const state = pickString(user?.state, extra?.state);
  const postal_code = pickString(
    user?.zip_code,
    user?.postal_code,
    user?.zipCode,
    extra?.zip_code,
    extra?.postal_code
  );
  const city = pickString(user?.city, extra?.city);
  const line1 = pickString(user?.address, user?.line1, extra?.address, extra?.line1);

  return {
    country: country.toUpperCase(),
    ...(state ? { state } : {}),
    ...(postal_code ? { postal_code } : {}),
    ...(city ? { city } : {}),
    ...(line1 ? { line1 } : {}),
  };
}
