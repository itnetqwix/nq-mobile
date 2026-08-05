/**
 * Client age policy — must match backend agePolicy.ts
 * Expert (trainer): 13+ · Enthusiast (trainee): 10+
 */

export const TRAINER_MIN_AGE = 13;
export const TRAINEE_MIN_AGE = 10;

export function minAgeForAccountType(accountType: string | undefined | null): number {
  const t = String(accountType || "");
  if (t === "Trainer") return TRAINER_MIN_AGE;
  if (t === "Trainee") return TRAINEE_MIN_AGE;
  return TRAINEE_MIN_AGE;
}

export function parseDateOfBirth(raw: unknown): Date | null {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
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

export function ageFromDob(dob: Date, now = new Date()): number {
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const m = now.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) age -= 1;
  return age;
}

/** Returns null when valid; otherwise an error message. */
export function validateSignupDateOfBirth(
  dateOfBirth: string,
  accountType: string
): string | null {
  if (!dateOfBirth?.trim()) return "Date of birth is required";
  const dob = parseDateOfBirth(dateOfBirth.trim());
  if (!dob) return "Use date of birth as YYYY-MM-DD";
  if (dob.getTime() > Date.now()) return "Date of birth cannot be in the future";
  const minAge = minAgeForAccountType(accountType);
  const age = ageFromDob(dob);
  if (age < minAge) {
    const role = accountType === "Trainer" ? "coach" : "enthusiast";
    return `You must be at least ${minAge} years old to create a ${role} account.`;
  }
  return null;
}
