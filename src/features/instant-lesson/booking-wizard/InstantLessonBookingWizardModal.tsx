import React from "react";
import { Modal, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  pageSheetKeyboardOffset,
  pageSheetPaddingBottom,
  pageSheetPaddingTop,
  useOverlaySheetStyles,
} from "../../../lib/ui/useOverlaySheetStyles";
import { space, useThemedStyles } from "../../../theme";
import { navigateToWalletSecurity, navigateToWalletTopUp } from "../../../navigation/navigationRef";
import type { InstantLessonBookingWizardModalProps } from "./types";
import { useInstantLessonBookingWizard } from "./useInstantLessonBookingWizard";
import { WizardHeader } from "../../booking-core/components/WizardHeader";
import { WizardStepMotion } from "./WizardStepMotion";
import { WizardTitleBlock } from "./WizardTitleBlock";
import { WizardClipsContinueButton, WizardStepClips } from "../../booking-core/components/WizardStepClips";
import {
  WizardConfirmButton,
  WizardStepConfirm,
} from "./steps/WizardStepConfirm";
import { WizardStepDuration } from "./steps/WizardStepDuration";
import { WizardStepPayment } from "../../booking-core/components/WizardStepPayment";
import { KeyboardLiftView } from "../../../components/ui/KeyboardLiftView";

/**
 * Trainee instant-lesson booking: duration → clips → review → pay & send (web parity).
 */
export function InstantLessonBookingWizardModal({ visible, trainer, onDismiss, initialClipIds }: InstantLessonBookingWizardModalProps) {
  const insets = useSafeAreaInsets();
  const overlay = useOverlaySheetStyles();
  const styles = useStyles();
  const w = useInstantLessonBookingWizard({ visible, trainer, onDismiss, initialClipIds });
  const bottomPadding = pageSheetPaddingBottom(insets, 12);

  if (!trainer) return null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onDismiss}
      onDismiss={w.revealBookingAfterDismiss}
    >
      <KeyboardLiftView style={overlay.root} keyboardVerticalOffset={pageSheetKeyboardOffset(insets)}>
        <View
          style={[
            overlay.root,
            {
              paddingTop: pageSheetPaddingTop(insets),
              paddingBottom: w.step === "confirm" || w.step === "clips" ? 0 : bottomPadding,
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
                showContinueButton={false}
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
                showContinueButton={false}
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

          {w.step === "clips" ? (
            <View
              testID="wizard-clips-footer"
              style={[styles.stickyFooter, { paddingBottom: bottomPadding }]}
            >
              <WizardClipsContinueButton
                selectedCount={w.selectedClipIds.length}
                submitting={w.submitIsPending}
                onPress={w.goNext}
                style={styles.footerButton}
              />
            </View>
          ) : null}

          {w.step === "confirm" ? (
            <View
              testID="wizard-confirm-footer"
              style={[styles.stickyFooter, { paddingBottom: bottomPadding }]}
            >
              <WizardConfirmButton
                pricingQuote={w.durationPreviewQuote}
                payableAmount={w.payableAmount}
                quoteLoading={w.durationQuoteLoading}
                isSubmitting={w.submitIsPending}
                onContinue={w.goNext}
                style={styles.footerButton}
              />
            </View>
          ) : null}
        </View>
      </KeyboardLiftView>
    </Modal>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      stickyFooter: {
        paddingHorizontal: space.md,
        paddingTop: space.sm,
        backgroundColor: c.surfaceElevated,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: c.border,
      },
      footerButton: {
        marginTop: 0,
      },
    })
  );
}
