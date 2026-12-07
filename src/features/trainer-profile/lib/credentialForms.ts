/** Pure form rules for certificates, work experience and education. */

export type CredentialKind = "certificates" | "work_experience" | "degrees";

export type CredentialField = {
  name: string;
  labelKey: string;
  required?: boolean;
  type?: "month" | "year" | "toggle" | "multiline";
};

const field = (name: string, label: string, extra: Partial<CredentialField> = {}): CredentialField => ({
  name,
  labelKey: `trainerProfile.${label}`,
  ...extra,
});

export const CREDENTIAL_FIELDS: Record<CredentialKind, CredentialField[]> = {
  certificates: [
    field("title", "certTitle", { required: true }),
    field("issuer", "certIssuer", { required: true }),
    field("issued_at", "certIssued", { type: "month" }),
    field("expires_at", "certExpires", { type: "month" }),
  ],
  work_experience: [
    field("title", "workRoleTitle", { required: true }),
    field("company", "workCompany"),
    field("location", "workLocation", { required: true }),
    field("start_date", "workStart", { required: true, type: "month" }),
    field("is_current", "workCurrent", { type: "toggle" }),
    field("end_date", "workEnd", { type: "month" }),
    field("description", "workDescription", { type: "multiline" }),
  ],
  degrees: [
    field("degree", "degreeName", { required: true }),
    field("field_of_study", "fieldOfStudy"),
    field("institution", "institution", { required: true }),
    field("location", "degreeLocation"),
    field("graduation_year", "graduationYear", { type: "year" }),
  ],
};

export type CredentialValues = Record<string, any>;

/** Typing "202403" becomes "2024-03". */
export function maskMonth(input: string): string {
  const d = input.replace(/\D/g, "").slice(0, 6);
  return d.length > 4 ? `${d.slice(0, 4)}-${d.slice(4)}` : d;
}

export const maskYear = (input: string) => input.replace(/\D/g, "").slice(0, 4);

const MONTH = /^(19|20)\d{2}-(0[1-9]|1[0-2])$/;
const YEAR = /^(19|20)\d{2}$/;

/** Field name → error translation key. Empty object means the entry can be saved. */
export function validateCredential(
  kind: CredentialKind,
  values: CredentialValues,
  now = new Date()
): Record<string, string> {
  const errors: Record<string, string> = {};
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const text = (name: string) => String(values[name] ?? "").trim();

  for (const f of CREDENTIAL_FIELDS[kind]) {
    if (f.type === "toggle") continue;
    if (f.name === "end_date" && values.is_current) continue;
    const value = text(f.name);
    if (!value) {
      if (f.required) errors[f.name] = "trainerProfile.errRequired";
    } else if (f.type === "month" && !MONTH.test(value)) {
      errors[f.name] = "trainerProfile.errMonth";
    } else if (f.type === "year" && !YEAR.test(value)) {
      errors[f.name] = "trainerProfile.errYear";
    }
  }

  // Issue and start dates are in the past; expiry may be in the future.
  for (const name of ["issued_at", "start_date", "end_date"]) {
    if (name === "end_date" && values.is_current) continue;
    if (!errors[name] && text(name) > thisMonth) errors[name] = "trainerProfile.errFuture";
  }
  const pairs = [
    ["start_date", "end_date"],
    ["issued_at", "expires_at"],
  ];
  for (const [from, to] of pairs) {
    if (to === "end_date" && values.is_current) continue;
    if (text(from) && text(to) && !errors[from] && !errors[to] && text(to) < text(from)) {
      errors[to] = "trainerProfile.errOrder";
    }
  }
  return errors;
}

/** Trim strings and drop empty optional values before saving. */
export function cleanCredential(values: CredentialValues): CredentialValues {
  const out: CredentialValues = {};
  for (const [key, value] of Object.entries(values)) {
    const v = typeof value === "string" ? value.trim() : value;
    if (v !== "" && v !== undefined) out[key] = v;
  }
  if (out.is_current) delete out.end_date;
  return out;
}

/** Card text for a saved entry. `present` is the translated word for a current role. */
export function summarizeCredential(kind: CredentialKind, row: CredentialValues, present: string) {
  const join = (parts: unknown[], sep = " · ") => parts.filter(Boolean).join(sep);
  if (kind === "certificates") {
    return { title: row.title, subtitle: row.issuer, meta: join([row.issued_at, row.expires_at], " – ") };
  }
  if (kind === "work_experience") {
    return {
      title: row.title,
      subtitle: join([row.company, row.location]),
      meta: join([row.start_date, row.is_current ? present : row.end_date], " – "),
    };
  }
  return {
    title: join([row.degree, row.field_of_study], ", "),
    subtitle: row.institution,
    meta: join([row.location, row.graduation_year]),
  };
}
