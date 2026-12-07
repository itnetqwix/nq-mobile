/** Text-input version of a promo code, so partly typed numbers aren't reset. */

import { isDate } from "../../../lib/forms/validators";
import type { TrainerPromoForm } from "../api/trainerPromoApi";

const NUMERIC = ["discount_value", "min_order_amount", "max_discount_amount", "usage_limit", "per_user_limit"] as const;
type NumericKey = (typeof NUMERIC)[number];

export type PromoDraft = Omit<TrainerPromoForm, NumericKey | "description" | "display_label"> &
  Record<NumericKey | "description" | "display_label", string>;

export const maskCode = (v: string) => v.toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 20);

export function draftFromForm(form: TrainerPromoForm): PromoDraft {
  const text = (n: number | undefined) => (n ? String(n) : "");
  return {
    ...form,
    description: form.description ?? "",
    display_label: form.display_label ?? "",
    discount_value: text(form.discount_value),
    min_order_amount: text(form.min_order_amount),
    max_discount_amount: text(form.max_discount_amount),
    usage_limit: text(form.usage_limit),
    per_user_limit: text(form.per_user_limit),
  };
}

export function formFromDraft(draft: PromoDraft): TrainerPromoForm {
  const num = (v: string) => Number(v) || 0;
  return {
    ...draft,
    code: draft.code.trim(),
    description: draft.description.trim(),
    display_label: draft.display_label.trim(),
    discount_value: num(draft.discount_value),
    min_order_amount: num(draft.min_order_amount),
    max_discount_amount: num(draft.max_discount_amount),
    usage_limit: num(draft.usage_limit),
    per_user_limit: num(draft.per_user_limit),
  };
}

export function validatePromoDraft(draft: PromoDraft): Partial<Record<keyof PromoDraft, string>> {
  const errors: Partial<Record<keyof PromoDraft, string>> = {};
  const value = Number(draft.discount_value);
  if (draft.code.trim().length < 4) errors.code = "trainerPromo.errors.codeLength";
  if (!(value > 0)) errors.discount_value = "trainerPromo.errors.discount";
  else if (draft.discount_type === "percentage" && value > 100) errors.discount_value = "trainerPromo.errors.percentMax";
  if (!isDate(draft.start_date)) errors.start_date = "trainerPromo.errors.dateFormat";
  if (!isDate(draft.end_date)) errors.end_date = "trainerPromo.errors.dateFormat";
  else if (!errors.start_date && draft.end_date <= draft.start_date) errors.end_date = "trainerPromo.errors.endAfterStart";
  return errors;
}
