import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiClient } from "../../../api/client";
import { API_ROUTES } from "../../../config/apiRoutes";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { promoDisplayLabel, promoSponsorFromResult } from "../../../lib/promo/promoDisplay";
import { queryKeys } from "../../../lib/queryKeys";
import { postReferralPreviewCheckout } from "../../referral/api/referralApi";

export type BookingType = "instant" | "scheduled";

export type PromoResult = {
  valid: boolean;
  discount_type?: string;
  discount_value?: number;
  discount_amount?: number;
  final_amount?: number;
  display_label?: string;
  sponsor_type?: "platform" | "trainer";
} | null;

type Args = {
  visible: boolean;
  bookingType: BookingType;
  trainerId: string;
  /** Session price before any promo. */
  expectedPrice: number;
};

const MAX_COUPON_LENGTH = 50;

/**
 * Promo code + checkout-preview pricing shared by the instant and scheduled booking wizards:
 * coupon input state, validation against the API, visible promo chips, and the derived
 * discount / sponsor / label / payable amount.
 */
export function useBookingPromo({ visible, bookingType, trainerId, expectedPrice }: Args) {
  const queryClient = useQueryClient();
  const [couponCode, setCouponCode] = useState("");
  const [couponError, setCouponError] = useState("");
  const [promoValidating, setPromoValidating] = useState(false);
  const [promoResult, setPromoResult] = useState<PromoResult>(null);
  const [visiblePromos, setVisiblePromos] = useState<any[]>([]);

  useEffect(() => {
    if (!visible) return;
    const promoUrl = trainerId
      ? `${API_ROUTES.promo.visible}?trainer_id=${encodeURIComponent(trainerId)}`
      : API_ROUTES.promo.visible;
    apiClient
      .get(promoUrl)
      .then((res: any) => setVisiblePromos(res?.data?.data || []))
      .catch(() => {});
  }, [visible, trainerId]);

  /** Drop an applied promo (e.g. when the session length changes the price). */
  const clearPromoResult = useCallback(() => {
    setPromoResult(null);
    setCouponError("");
  }, []);

  /** Back to a clean slate (wizard closed). */
  const resetPromo = useCallback(() => {
    setCouponCode("");
    setCouponError("");
    setPromoResult(null);
    setPromoValidating(false);
  }, []);

  const validateCoupon = useCallback(() => {
    if (couponCode.length > MAX_COUPON_LENGTH) {
      setCouponError(`Promo code cannot exceed ${MAX_COUPON_LENGTH} characters.`);
      return false;
    }
    setCouponError("");
    return true;
  }, [couponCode]);

  const handleApplyPromo = useCallback(
    async (codeOverride?: string) => {
      // onPress handlers can pass a press event here; only accept real strings.
      const override = typeof codeOverride === "string" ? codeOverride : undefined;
      const code = (override ?? (typeof couponCode === "string" ? couponCode : "")).trim();
      if (!code) {
        setCouponError("Please enter a promo code.");
        return false;
      }
      if (code.length > MAX_COUPON_LENGTH) {
        setCouponError(`Promo code cannot exceed ${MAX_COUPON_LENGTH} characters.`);
        return false;
      }
      if (override) setCouponCode(override);
      setPromoValidating(true);
      try {
        const res = await apiClient.post(API_ROUTES.promo.validate, {
          code,
          booking_type: bookingType,
          amount: expectedPrice,
          trainer_id: trainerId || undefined,
        });
        const data = res?.data;
        if (data?.valid) {
          setPromoResult(data);
          setCouponError("");
          void queryClient.invalidateQueries({
            queryKey: queryKeys.referral.checkoutPreview(bookingType, expectedPrice, code, trainerId),
          });
          return true;
        } else {
          setPromoResult(null);
          setCouponError(data?.reason || "Invalid promo code.");
          return false;
        }
      } catch (err) {
        setPromoResult(null);
        // A generic message would hide the real cause (401 / network / 500).
        setCouponError(getApiErrorMessage(err, "Failed to validate promo code."));
        return false;
      } finally {
        setPromoValidating(false);
      }
    },
    [couponCode, expectedPrice, trainerId, bookingType, queryClient]
  );

  const handleRemovePromo = useCallback(() => {
    setCouponCode("");
    setPromoResult(null);
    setCouponError("");
  }, []);

  // The review step and the payment calls read `couponCode`, so past the promo step it must
  // hold either a code the server accepted or nothing.
  const dropUnappliedPromo = useCallback(() => {
    if (!promoResult) handleRemovePromo();
  }, [promoResult, handleRemovePromo]);

  /** "Continue" on the promo step. False = stay and show why the typed code was refused. */
  const settlePromo = useCallback(async () => {
    if (promoResult || !couponCode.trim()) return true;
    // Refusal already on screen and the text unchanged: go on without the code.
    if (couponError) {
      handleRemovePromo();
      return true;
    }
    return handleApplyPromo();
  }, [promoResult, couponCode, couponError, handleRemovePromo, handleApplyPromo]);

  const checkoutPreviewQuery = useQuery({
    queryKey: queryKeys.referral.checkoutPreview(bookingType, expectedPrice, couponCode.trim(), trainerId),
    queryFn: () =>
      postReferralPreviewCheckout({
        amount: expectedPrice,
        booking_type: bookingType,
        coupon_code: couponCode.trim() || undefined,
        trainer_id: trainerId || undefined,
      }),
    enabled: visible && expectedPrice > 0,
    staleTime: 20_000,
  });

  const promoDiscountAmount = useMemo(() => {
    const preview = checkoutPreviewQuery.data?.promoDiscount;
    if (preview != null && preview > 0) return Number(preview);
    if (promoResult?.valid && promoResult.discount_amount != null) {
      return Number(promoResult.discount_amount);
    }
    return 0;
  }, [checkoutPreviewQuery.data, promoResult]);

  const promoSponsorType = useMemo(
    () =>
      promoSponsorFromResult(promoResult) ?? checkoutPreviewQuery.data?.promoSponsorType ?? undefined,
    [promoResult, checkoutPreviewQuery.data]
  );

  const promoLabel = useMemo(
    () => promoDisplayLabel(promoSponsorType, promoResult?.display_label),
    [promoSponsorType, promoResult?.display_label]
  );

  const payableAmount = useMemo(() => {
    const preview = checkoutPreviewQuery.data;
    if (preview?.finalPrice != null) return Number(preview.finalPrice);
    if (promoResult?.valid && promoResult.final_amount != null) {
      return Number(promoResult.final_amount);
    }
    return expectedPrice;
  }, [checkoutPreviewQuery.data, promoResult, expectedPrice]);

  return {
    couponCode,
    setCouponCode,
    couponError,
    setCouponError,
    promoValidating,
    promoResult,
    visiblePromos,
    validateCoupon,
    handleApplyPromo,
    handleRemovePromo,
    dropUnappliedPromo,
    settlePromo,
    clearPromoResult,
    resetPromo,
    promoDiscountAmount,
    promoSponsorType,
    promoLabel,
    payableAmount,
  };
}
