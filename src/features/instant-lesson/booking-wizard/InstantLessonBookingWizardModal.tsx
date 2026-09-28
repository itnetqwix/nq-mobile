import React from "react";
import { Modal, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  pageSheetPaddingBottom,
  pageSheetPaddingTop,
  useOverlaySheetStyles,
} from "../../../lib/ui/useOverlaySheetStyles";
import { space } from "../../../theme";
import { navigateToWalletSecurity, navigateToWalletTopUp } from "../../../navigation/navigationRef";
import type { InstantLessonBookingWizardModalProps } from "./types";
import { useInstantLessonBookingWizard } from "./useInstantLessonBookingWizard";
import { WizardHeader } from "./WizardHeader";
import { WizardStepMotion } from "./WizardStepMotion";
import { WizardTitleBlock } from "./WizardTitleBlock";
import { WizardStepClips } from "./steps/WizardStepClips";
import { WizardStepConfirm } from "./steps/WizardStepConfirm";
import { WizardStepDuration } from "./steps/WizardStepDuration";
import { WizardStepPayment } from "./steps/WizardStepPayment";

/**
 * Trainee instant-lesson booking: duration → clips → review → pay & send (web parity).
 */
export function InstantLessonBookingWizardModal({ visible, trainer, onDismiss }: InstantLessonBookingWizardModalProps) {
  const insets = useSafeAreaInsets();
  const overlay = useOverlaySheetStyles();
  const w = useInstantLessonBookingWizard({ visible, trainer, onDismiss });

  if (!trainer) return null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onDismiss}
      onDismiss={w.revealBookingAfterDismiss}
    >
      <View
        style={[
          overlay.root,
          {
            paddingTop: pageSheetPaddingTop(insets),
            paddingBottom: pageSheetPaddingBottom(insets, 12),
          },
        ]}
      >
        <WizardHeader step={w.step} stepNum={w.stepNum} totalSteps={w.totalSteps} onGoBack={w.goBack} />

        {w.step === "duration" ? (
          <View style={overlay.body}>
            <WizardTitleBlock trainerName={w.trainerName} compact />
            <WizardStepMotion stepKey={w.step} style={{ flex: 1 }}>
              <WizardStepDuration
                durationMinutes={w.durationMinutes}
                onDurationChange={w.setDurationMinutes}
                couponCode={w.couponCode}
                onCouponCodeChange={w.setCouponCode}
                couponError={w.couponError}
                onCouponErrorClear={() => w.setCouponError("")}
                onNext={w.goNext}
                promoValidating={w.promoValidating}
                promoResult={w.promoResult}
                onApplyPromo={w.handleApplyPromo}
                onRemovePromo={w.handleRemovePromo}
                visiblePromos={w.visiblePromos}
                expectedPrice={w.expectedPrice}
                durationPreviewQuote={w.durationPreviewQuote}
                durationQuoteLoading={w.durationQuoteLoading}
                hourlyRate={w.hourlyRate}
                payableAmount={w.payableAmount}
                eligibility={w.eligibility}
                eligibilityLoading={w.eligibilityLoading}
                fitScreen
              />
            </WizardStepMotion>
          </View>
        ) : (
        <ScrollView
          style={overlay.body}
          contentContainerStyle={{ paddingBottom: space.xl }}
          keyboardShouldPersistTaps="handled"
        >
          <WizardTitleBlock trainerName={w.trainerName} />

          <WizardStepMotion stepKey={w.step}>
          {w.step === "clips" && (
            <WizardStepClips
              clipsQuery={w.clipsQuery}
              flatClips={w.flatClips}
              selectedClipIds={w.selectedClipIds}
              onToggleClip={w.toggleClip}
              onNext={w.goNext}
              submitting={w.submitIsPending}
            />
          )}

          {w.step === "confirm" && (
            <WizardStepConfirm
              trainer={trainer}
              trainerName={w.trainerName}
              durationMinutes={w.durationMinutes}
              selectedClipIds={w.selectedClipIds}
              selectedClips={w.selectedClips}
              expectedPrice={w.expectedPrice}
              promoResult={w.promoResult}
              promoDiscountAmount={w.promoDiscountAmount}
              promoLabel={w.promoLabel}
              pricingQuote={w.durationPreviewQuote}
              quoteLoading={w.durationQuoteLoading}
              hourlyRate={w.hourlyRate}
              payableAmount={w.payableAmount}
              isSubmitting={w.submitIsPending}
              onContinue={w.goNext}
            />
          )}

          {w.step === "payment" && (
            <WizardStepPayment
              trainer={trainer as Record<string, unknown>}
              durationMinutes={w.durationMinutes}
              expectedPrice={w.expectedPrice}
              promoResult={w.promoResult}
              couponCode={w.couponCode}
              userStripeId={w.userStripeId}
              bookingType="instant"
              payableAmount={w.payableAmount}
              promoDiscountAmount={w.promoDiscountAmount}
              promoSponsorType={w.promoSponsorType}
              promoLabel={w.promoLabel}
              onPaymentComplete={w.handlePaymentComplete}
              onPayAndConfirm={w.handlePayAndConfirm}
              onNext={() => {}}
              onAddFunds={(shortfall) => navigateToWalletTopUp(shortfall)}
              onSetupPin={navigateToWalletSecurity}
              confirming={w.submitIsPending}
            />
          )}
          </WizardStepMotion>
        </ScrollView>
        )}
      </View>
    </Modal>
  );
}
