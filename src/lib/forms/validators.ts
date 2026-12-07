/** Small shared form rules. Errors are translation keys. */

export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

/** 7–15 digits (E.164 range), allowing spaces, dashes, brackets and a leading +. */
export const isPhone = (v: string) => {
  const t = v.trim();
  if (!/^\+?[\d\s()-]+$/.test(t)) return false;
  const digits = t.replace(/\D/g, "").length;
  return digits >= 7 && digits <= 15;
};

/** Typing "20261231" becomes "2026-12-31". */
export function maskDate(input: string): string {
  const d = input.replace(/\D/g, "").slice(0, 8);
  if (d.length > 6) return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
  return d.length > 4 ? `${d.slice(0, 4)}-${d.slice(4)}` : d;
}

/** A real calendar day (rejects 2026-02-30). */
export function isDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
}

/** Keeps a partially typed amount ("12.") editable; at most two decimals. */
export function maskAmount(input: string): string {
  const [whole = "", ...rest] = input.replace(",", ".").replace(/[^\d.]/g, "").split(".");
  return rest.length ? `${whole}.${rest.join("").slice(0, 2)}` : whole;
}
