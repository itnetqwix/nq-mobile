import React from "react";
import { Modal, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useOverlaySheetStyles } from "../../../lib/ui/useOverlaySheetStyles";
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
import { RecordingCheckoutToggle } from "../../booking/RecordingCheckoutToggle";

/**
 * Trainee instant-lesson booking: multi-step flow (duration → clips → confirm).
 * Mirrors the website which opens directly on the time / duration step (no intro page).
 */
export function InstantLessonBookingWizardModal({ visible, trainer, onDismiss }: InstantLessonBookingWizardModalProps) {
  const insets = useSafeAreaInsets();
  const overlay = useOverlaySheetStyles();
  const w = useInstantLessonBookingWizard({ visible, trainer, onDismiss });

  if (!trainer) return null;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onDismiss}>
      <View style={[overlay.root, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }]}>
        <WizardHeader step={w.step} stepNum={w.stepNum} totalSteps={w.totalSteps} onGoBack={w.goBack} />

        <ScrollView
          style={overlay.body}
          contentContainerStyle={{ paddingHorizontal: space.md, paddingBottom: space.xl }}
          keyboardShouldPersistTaps="handled"
        >
          <WizardTitleBlock trainerName={w.trainerName} />

          <WizardStepMotion stepKey={w.step}>
          {w.step === "duration" && (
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
            />
          )}

          {w.step === "clips" && (
            <WizardStepClips
              clipsQuery={w.clipsQuery}
              flatClips={w.flatClips}
              selectedClipIds={w.selectedClipIds}
              onToggleClip={w.toggleClip}
              onSkip={w.goNext}
              onNext={w.goNext}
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
              onNext={() => w.goNext()}
              onAddFunds={(shortfall) => navigateToWalletTopUp(shortfall)}
              onSetupPin={navigateToWalletSecurity}
            />
          )}

          {w.step === "confirm" && (
            <WizardStepConfirm
              trainerName={w.trainerName}
              durationMinutes={w.durationMinutes}
              selectedClipIds={w.selectedClipIds}
              couponCode={w.couponCode}
              expectedPrice={w.expectedPrice}
              promoResult={w.promoResult}
              promoDiscountAmount={w.promoDiscountAmount}
              promoLabel={w.promoLabel}
              chargingPrice={w.chargingPrice}
              pricingQuote={w.pricingQuote}
              confirmQuoteLoading={w.confirmQuoteLoading}
              hourlyRate={w.hourlyRate}
              payableAmount={w.payableAmount}
              paymentMethod={w.paymentMethod}
              walletAmount={w.walletAmount}
              isSubmitting={w.submitIsPending}
              onSubmit={w.handleSendRequest}
            />
          )}
          {w.step === "confirm" ? (
            <RecordingCheckoutToggle
              traineeEnabled={w.traineeRecordingEnabled}
              trainerEnabled={w.trainerRecordingEnabled}
              requested={w.recordingRequested}
              onRequestedChange={w.setRecordingRequested}
            />
          ) : null}
          </WizardStepMotion>
        </ScrollView>
      </View>
    </Modal>
  );
}
