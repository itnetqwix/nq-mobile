/**
 * Client age policy — must match backend agePolicy.ts
 * Expert (trainer): 15+ · Enthusiast (trainee): no platform minimum
 * UI collects month + year; stored as YYYY-MM-01.
 */

export const TRAINER_MIN_AGE = 15;
export const TRAINEE_MIN_AGE = 0;

export function minAgeForAccountType(accountType: string | undefined | null): number {
  const t = String(accountType || "");
  if (t === "Trainer") return TRAINER_MIN_AGE;
  if (t === "Trainee") return TRAINEE_MIN_AGE;
  return TRAINEE_MIN_AGE;
}

export function isMonthYearOnly(raw: unknown): boolean {
  return /^\d{4}-\d{2}$/.test(String(raw ?? "").trim());
}

/** Accept YYYY-MM, YYYY-MM-DD, or ISO prefix. Month-only → day 1. */
export function parseDateOfBirth(raw: unknown): Date | null {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const monthOnly = /^(\d{4})-(\d{2})$/.exec(s);
  if (monthOnly) {
    const y = Number(monthOnly[1]);
    const mo = Number(monthOnly[2]);
    if (mo < 1 || mo > 12) return null;
    return new Date(Date.UTC(y, mo - 1, 1));
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== mo - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

function lastDayOfMonthUtc(dob: Date): Date {
  const y = dob.getUTCFullYear();
  const m = dob.getUTCMonth();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, last));
}

export function ageFromDob(dob: Date, now = new Date()): number {
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const m = now.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) age -= 1;
  return age;
}

export function toSignupDobIso(monthYearOrDate: string): string {
  const dob = parseDateOfBirth(monthYearOrDate.trim());
  if (!dob) return "";
  const y = dob.getUTCFullYear();
  const m = String(dob.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}-01`;
}

export function toMonthYearValue(raw: unknown): string {
  const dob = parseDateOfBirth(raw);
  if (!dob) return "";
  const y = dob.getUTCFullYear();
  const m = String(dob.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/** Returns null when valid; otherwise an error message. */
export function validateSignupDateOfBirth(
  dateOfBirth: string,
  accountType: string
): string | null {
  if (!dateOfBirth?.trim()) return "Select birth month and year";
  const raw = dateOfBirth.trim();
  const dob = parseDateOfBirth(raw);
  if (!dob) return "Select birth month and year";
  const checkDob =
    isMonthYearOnly(raw) || /-\d{2}-01$/.test(raw) ? lastDayOfMonthUtc(dob) : dob;
  if (checkDob.getTime() > Date.now()) return "Date of birth cannot be in the future";
  const minAge = minAgeForAccountType(accountType);
  const age = ageFromDob(checkDob);
  if (age < minAge) {
    const role = accountType === "Trainer" ? "coach" : "enthusiast";
    return `You must be at least ${minAge} years old to create a ${role} account.`;
  }
  return null;
}

export const DOB_MONTH_OPTIONS = [
  { value: "01", label: "January" },
  { value: "02", label: "February" },
  { value: "03", label: "March" },
  { value: "04", label: "April" },
  { value: "05", label: "May" },
  { value: "06", label: "June" },
  { value: "07", label: "July" },
  { value: "08", label: "August" },
  { value: "09", label: "September" },
  { value: "10", label: "October" },
  { value: "11", label: "November" },
  { value: "12", label: "December" },
] as const;

export function dobYearOptions(now = new Date()): { value: string; label: string }[] {
  const maxYear = now.getUTCFullYear();
  const minYear = maxYear - 120;
  const years: { value: string; label: string }[] = [];
  for (let y = maxYear; y >= minYear; y -= 1) {
    years.push({ value: String(y), label: String(y) });
  }
  return years;
}
