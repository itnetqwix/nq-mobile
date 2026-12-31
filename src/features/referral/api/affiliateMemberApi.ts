import { apiClient } from "../../../api/client";

export type PartnerState = "none" | "applied" | "rejected" | "active" | "paused" | "ended";

export type HowItWorks = { reward: string; frequency: string; discount: string | null };

export type PartnerLink = {
  _id: string;
  slug: string;
  label?: string;
  status: "active" | "paused" | "archived";
  short_url: string;
  full_url: string;
};

export type PartnerMe = {
  state: PartnerState;
  can_apply?: boolean;
  blocked_reason?: string | null;
  min_account_age_days?: number;
  can_apply_after?: string;
  reject_reason?: string;
  paused_reason?: string;
  code?: string;
  links?: PartnerLink[];
  max_links?: number;
  how_it_works?: HowItWorks;
};

export type PartnerStats = {
  window_days: number;
  clicks: number;
  signups: number;
  qualified: number;
  pending_minor: number;
  approved_minor: number;
  earned_minor: number;
};

export type PartnerReferral = {
  _id: string;
  name: string;
  joined_at: string;
  status: "signed_up" | "pending_reward" | "approved" | "paid";
  reward_minor: number;
};

export type PartnerEarning = {
  id: string;
  kind: "first_lesson" | "repeat_lesson";
  amount_minor: number;
  status: "pending" | "approved" | "credited";
  at: string;
};

type Page<T> = { total: number; rows: T[] };

function inner<T>(res: { data?: unknown }): T {
  const root = res.data as Record<string, unknown> | undefined;
  return ((root?.data ?? root) as T) ?? ({} as T);
}

/** The API sends errors as { error: { code, message } }. */
export function partnerErrorMessage(e: unknown, fallback: string): string {
  const err = e as { response?: { data?: { error?: { message?: string } } } };
  return err?.response?.data?.error?.message || fallback;
}

export const fetchPartnerMe = async () => inner<PartnerMe>(await apiClient.get("/affiliate/me"));
export type QuestionType = "text" | "longtext" | "select" | "multiselect" | "yesno" | "url" | "number";
export type ApplicationQuestion = {
  key: string;
  label: string;
  help?: string;
  type: QuestionType;
  options?: string[];
  required: boolean;
  max_length?: number;
};
export type ApplicationForm = {
  policy: { version: number; title: string; body_html: string };
  form: { version: number; questions: ApplicationQuestion[] };
};
export type AnswerValue = string | string[];

export function partnerErrorCode(e: unknown): string | undefined {
  return (e as { response?: { data?: { error?: { code?: string } } } })?.response?.data?.error?.code;
}

export const fetchApplicationForm = async () => inner<ApplicationForm>(await apiClient.get("/affiliate/me/application-form"));
export const applyAsPartner = async (input: { policyVersion: number; answers: Record<string, AnswerValue> }) => {
  await apiClient.post("/affiliate/me/apply", { accept_terms: true, policy_version: input.policyVersion, answers: input.answers });
};
export const fetchPartnerStats = async (days: number) =>
  inner<PartnerStats>(await apiClient.get("/affiliate/me/stats", { params: { days } }));
export const fetchPartnerReferrals = async () =>
  inner<Page<PartnerReferral>>(await apiClient.get("/affiliate/me/referrals", { params: { page: 1, pageSize: 20 } }));
export const fetchPartnerEarnings = async () =>
  inner<Page<PartnerEarning>>(await apiClient.get("/affiliate/me/earnings", { params: { page: 1, pageSize: 20 } }));
export const createPartnerLink = async () => {
  await apiClient.post("/affiliate/me/links", {});
};
export const setPartnerLinkStatus = async (id: string, status: "active" | "paused") => {
  await apiClient.patch(`/affiliate/me/links/${encodeURIComponent(id)}/status`, { status });
};

export type PartnerMessageTemplate = {
  id: string;
  label: string;
  channel: "text" | "social" | "email";
  subject?: string;
  /** Contains {{link}}; the app swaps in the member's own link. */
  body: string;
};
export const fetchPartnerMessageTemplates = async () =>
  inner<{ templates: PartnerMessageTemplate[] }>(await apiClient.get("/affiliate/me/message-templates")).templates ?? [];
