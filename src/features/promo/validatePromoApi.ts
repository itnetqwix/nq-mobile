import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";

export type PromoBookingType = "instant" | "scheduled" | "session_extension";

export type ValidatePromoResult = {
  valid: boolean;
  reason?: string;
  discount_type?: string;
  discount_value?: number;
  discount_amount?: number;
  final_amount?: number;
  display_label?: string;
  sponsor_type?: string;
};

export async function validatePromoCode(payload: {
  code: string;
  booking_type: PromoBookingType;
  amount: number;
  trainer_id?: string;
}): Promise<ValidatePromoResult> {
  const res = await apiClient.post(API_ROUTES.promo.validate, payload);
  const body = res.data as { data?: ValidatePromoResult };
  return (body?.data ?? res.data) as ValidatePromoResult;
}
