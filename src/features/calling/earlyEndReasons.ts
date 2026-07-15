/**
 * Early session-end reason codes — shared + role-specific + Other.
 */

export type EarlyEndRole = "trainer" | "trainee";

export type EarlyEndReasonOption = {
  code: string;
  /** Default English label (UI may i18n later). */
  label: string;
  roles: EarlyEndRole[] | "both";
};

export const EARLY_END_REASON_OPTIONS: EarlyEndReasonOption[] = [
  {
    code: "session_completed_early",
    label: "Session completed early",
    roles: "both",
  },
  {
    code: "technical_issue",
    label: "Technical / connection issue",
    roles: "both",
  },
  {
    code: "scheduling_conflict",
    label: "Scheduling conflict",
    roles: "both",
  },
  {
    code: "enthusiasm_not_responsive",
    label: "Enthu. is not responsive",
    roles: ["trainer"],
  },
  {
    code: "trainee_left_unexpectedly",
    label: "Trainee left unexpectedly",
    roles: ["trainer"],
  },
  {
    code: "coach_not_responsive",
    label: "Coach is not responsive",
    roles: ["trainee"],
  },
  {
    code: "coach_left_unexpectedly",
    label: "Coach left unexpectedly",
    roles: ["trainee"],
  },
  {
    code: "other",
    label: "Other",
    roles: "both",
  },
];

export type EarlyEndReasonPayload = {
  reasonCode: string;
  reasonText?: string;
};

export function earlyEndReasonsForRole(role: EarlyEndRole): EarlyEndReasonOption[] {
  return EARLY_END_REASON_OPTIONS.filter(
    (o) => o.roles === "both" || o.roles.includes(role)
  );
}

export function labelForEarlyEndReasonCode(code: string | null | undefined): string {
  if (!code) return "";
  const hit = EARLY_END_REASON_OPTIONS.find((o) => o.code === code);
  return hit?.label ?? code;
}

export function formatEarlyEndReasonDisplay(args: {
  code?: string | null;
  text?: string | null;
}): string | null {
  const code = String(args.code ?? "").trim();
  const text = String(args.text ?? "").trim();
  if (!code && !text) return null;
  if (code === "other" || !code) return text || "Other";
  const label = labelForEarlyEndReasonCode(code);
  return text ? `${label}: ${text}` : label;
}

export function isValidEarlyEndReason(payload: EarlyEndReasonPayload): boolean {
  const code = String(payload.reasonCode ?? "").trim();
  if (!code) return false;
  const known = EARLY_END_REASON_OPTIONS.some((o) => o.code === code);
  if (!known) return false;
  if (code === "other") {
    return String(payload.reasonText ?? "").trim().length > 0;
  }
  return true;
}
