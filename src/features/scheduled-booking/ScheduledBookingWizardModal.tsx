import { typography } from "../../theme";
import React, { useEffect, useRef, useState } from "react";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { haptics } from "../../lib/haptics";
import { useReduceMotion } from "../../lib/a11y/useReduceMotion";
import { Modal, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { space, useThemedStyles } from "../../theme";
import { useKeyboardScrollPadding } from "../../lib/keyboard";
import {
  pageSheetKeyboardOffset,
  pageSheetPaddingTop,
} from "../../lib/ui/useOverlaySheetStyles";
import { WizardHeader, WizardStepClips, WizardStepPayment } from "../booking-core";
import { WizardClipsContinueButton } from "../booking-core/components/WizardStepClips";
import { navigateToWalletSecurity, navigateToWalletTopUp } from "../../navigation/navigationRef";
import {
  ScheduleActionFooterView,
  ScheduleFooterSlotContext,
  ScheduleInlineBanner,
  type ActionFooterProps,
} from "./components/ScheduleStepChrome";
import { BookingConfirmedView } from "./components/BookingConfirmedView";
import { ScheduleStepConfirm } from "./steps/ScheduleStepConfirm";
import { ScheduleStepDateTime } from "./steps/ScheduleStepDateTime";
import { ScheduleStepPromo } from "./steps/ScheduleStepPromo";
import { useScheduledBookingWizard } from "./useScheduledBookingWizard";
import { RecordingCheckoutToggle } from "../booking/RecordingCheckoutToggle";
import { PackageCreditBanner } from "../packages/PackageCreditBanner";
import { KeyboardLiftView } from "../../components/ui/KeyboardLiftView";

type Props = {
  visible: boolean;
  trainer: Record<string, unknown> | null;
  onDismiss: () => void;
  onBooked?: () => void;
  preferredStartIso?: string | null;
  preferredDurationMinutes?: number | null;
  /** Videos pre-selected via the "Book" button on a clip (trainee can change them). */
  initialClipIds?: readonly string[];
};

export function ScheduledBookingWizardModal({
  visible,
  trainer,
  onDismiss,
  onBooked,
  preferredStartIso,
  preferredDurationMinutes,
  initialClipIds,
}: Props) {
  const { t  } = useAppTranslation();
  const insets = useSafeAreaInsets();
  const styles = useStyles();
  const scrollBottomPad = useKeyboardScrollPadding(space.xl);
  const [footer, setFooter] = useState<ActionFooterProps | null>(null);
  const w = useScheduledBookingWizard({
    visible,
    trainer,
    onDismiss,
    onBooked,
    preferredStartIso,
    preferredDurationMinutes,
    initialClipIds,
  });

  // Show hold countdown when < 120s remain so user knows to act quickly
  const [holdSecsLeft, setHoldSecsLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!w.holdExpiresAt || w.step !== "confirm") {
      setHoldSecsLeft(null);
      return;
    }
    const tick = () => {
      const left = Math.max(0, Math.ceil((w.holdExpiresAt! - Date.now()) / 1000));
      setHoldSecsLeft(left);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [w.holdExpiresAt, w.step]);

  if (!trainer) return null;

  const dayMsg =
    w.dayAvailabilityQuery.data?.message ??
    (w.dayAvailabilityQuery.isError ? t("scheduledBooking.availabilityLoadError") : undefined);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onDismiss}>
      <View
        testID="scheduled-booking-wizard"
        style={[styles.shell, { paddingTop: pageSheetPaddingTop(insets) }]}
      >
        <KeyboardLiftView
          style={styles.flex}
          keyboardVerticalOffset={pageSheetKeyboardOffset(insets)}
        >
          {w.booked ? (
            <BookingConfirmedView
              trainerName={w.trainerName}
              whenSummary={w.booked.summary}
              durationMinutes={w.booked.durationMinutes}
              onAddToCalendar={() => void w.addBookedToCalendar()}
              onViewSessions={() => w.finishBooked(true)}
              onDone={() => w.finishBooked(false)}
            />
          ) : (
            <>
          <WizardHeader
            step={w.step as any}
            stepNum={w.stepNum}
            totalSteps={w.totalSteps}
            onGoBack={w.goBack}
          />

          {/* Outside the scroll: a refusal at the bottom of a long step must still be seen. */}
          {w.bannerMessage ? (
            <View style={styles.banner}>
              <ScheduleInlineBanner
                message={w.bannerMessage}
                tone={w.bannerTone}
                onDismiss={w.dismissBanner}
              />
            </View>
          ) : null}

          <ScheduleFooterSlotContext.Provider value={setFooter}>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[styles.scrollContent, { paddingBottom: scrollBottomPad }]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
          >
          {w.step !== "datetime" &&
          w.step !== "confirm" &&
          w.step !== "promo" &&
          w.step !== "clips" ? (
            <Text style={styles.title}>
              {t("scheduledBooking.scheduleWith", { name: w.trainerName })}
            </Text>
          ) : null}

          {w.step === "datetime" && (
            <ScheduleStepDateTime
              trainerId={w.trainerId}
              trainerName={w.trainerName}
              traineeTz={w.traineeTz}
              trainerTimezone={w.trainerTimezone}
              selectedDate={w.selectedDate}
              onSelectDate={w.setSelectedDate}
              durationMinutes={w.durationMinutes}
              onDurationChange={w.setDurationMinutes}
              availableDurations={w.durationsForPicker}
              startCandidates={w.startCandidates}
              occupiedChips={w.occupiedChips}
              selectedStartIso={w.selectedStartIso}
              onSelectStart={w.setSelectedStartIso}
              loading={w.dayAvailabilityQuery.isLoading}
              errorMessage={dayMsg}
              onRetry={() => void w.dayAvailabilityQuery.refetch()}
              selectionError={w.selectionError}
              smartSuggestions={w.smartScheduleSuggestions}
              smartSuggestionsLoading={w.smartScheduleLoading}
              onApplySuggestion={w.applySmartSuggestion}
              onNext={w.goNext}
              stepTransitioning={w.stepTransitioning}
              expectedPrice={w.expectedPrice}
            />
          )}

          {w.step === "promo" && (
            <ScheduleStepPromo
              couponCode={w.couponCode}
              onCouponCodeChange={w.setCouponCode}
              couponError={w.couponError}
              onCouponErrorClear={() => w.setCouponError("")}
              promoValidating={w.promoValidating}
              promoResult={w.promoResult}
              onApplyPromo={w.handleApplyPromo}
              onRemovePromo={w.handleRemovePromo}
              visiblePromos={w.visiblePromos}
              expectedPrice={w.expectedPrice}
              payableAmount={w.payableAmount}
              durationMinutes={w.durationMinutes}
              hourlyRate={w.hourlyRate}
              pricingQuote={w.durationPreviewQuote}
              quoteLoading={w.durationQuoteLoading}
              promoDiscountAmount={w.promoDiscountAmount}
              promoLabel={w.promoLabel}
              sessionTimeSummary={w.sessionTimeSummary}
              onNext={w.goNext}
              onSkip={w.skipPromo}
              stepTransitioning={w.stepTransitioning}
            />
          )}

          {w.step === "clips" && (
            <WizardStepClips
              clipsQuery={w.clipsQuery}
              flatClips={w.flatClips}
              selectedClipIds={w.selectedClipIds}
              onToggleClip={w.toggleClip}
              onNext={w.goNext}
              submitting={w.stepTransitioning}
              showContinueButton={false}
            />
          )}

          {(w.step === "promo" || w.step === "clips" || w.step === "payment") && w.packageCredit ? (
            <PackageCreditBanner
              credit={w.packageCredit}
              loading={w.submitIsPending}
              onUse={w.submitWithPackage}
            />
          ) : null}

          {w.step === "payment" && (
            <WizardStepPayment
              trainer={w.trainer}
              durationMinutes={w.durationMinutes}
              durationLabel={`${w.durationMinutes} min`}
              whenLabel={w.sessionTimeSummary}
              expectedPrice={w.expectedPrice}
              payableAmount={w.payableAmount}
              promoDiscountAmount={w.promoDiscountAmount}
              promoSponsorType={w.promoSponsorType}
              promoLabel={w.promoLabel}
              promoResult={w.promoResult}
              couponCode={w.couponCode}
              userStripeId={w.userStripeId}
              bookingType="scheduled"
              onPaymentComplete={w.handlePaymentComplete}
              onNext={w.advanceFromPayment}
              onAddFunds={(shortfall) => {
                onDismiss();
                navigateToWalletTopUp(shortfall);
              }}
              onSetupPin={() => {
                onDismiss();
                navigateToWalletSecurity();
              }}
            />
          )}

          {w.step === "confirm" && holdSecsLeft !== null && holdSecsLeft < 120 ? (
            <HoldCountdownBanner secsLeft={holdSecsLeft} styles={styles} />
          ) : null}

          {w.step === "confirm" && (
            <ScheduleStepConfirm
              trainerName={w.trainerName}
              sessionTimeSummary={w.sessionTimeSummary}
              trainerTimeLabel={w.trainerTimeLabel}
              durationMinutes={w.durationMinutes}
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
              couponCode={w.couponCode}
              selectedClipIds={w.selectedClipIds}
              selectedClips={w.selectedClips}
              isSubmitting={w.submitIsPending}
              onSubmit={async () => {
                const ok = await w.renewHoldIfNeeded();
                if (!ok) return; // slot expired — user sees the next validate error from handleSubmit
                w.handleSubmit();
              }}
            />
          )}
          {w.step === "confirm" ? <RecordingCheckoutToggle /> : null}
          </ScrollView>
          </ScheduleFooterSlotContext.Provider>
          {w.step === "clips" ? (
            <View
              testID="wizard-clips-footer"
              style={[styles.pinnedFooter, { paddingBottom: Math.max(insets.bottom, space.md) }]}
            >
              <WizardClipsContinueButton
                selectedCount={w.selectedClipIds.length}
                submitting={w.stepTransitioning}
                onPress={w.goNext}
                style={{ marginTop: 0 }}
              />
            </View>
          ) : footer ? (
            <View style={[styles.pinnedFooter, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
              <ScheduleActionFooterView {...footer} pinned />
            </View>
          ) : null}
            </>
          )}
        </KeyboardLiftView>
      </View>
    </Modal>
  );
}

const URGENT_HOLD_SECS = 30;

function HoldCountdownBanner({
  secsLeft,
  styles,
}: {
  secsLeft: number;
  styles: ReturnType<typeof useStyles>;
}) {
  const reduceMotion = useReduceMotion();
  const urgent = secsLeft > 0 && secsLeft <= URGENT_HOLD_SECS;
  const pulse = useSharedValue(1);
  const warned = useRef(false);

  useEffect(() => {
    if (urgent && !warned.current) {
      warned.current = true;
      haptics.warning();
    }
    if (urgent && !reduceMotion) {
      pulse.value = withRepeat(withTiming(1.03, { duration: 500 }), -1, true);
    } else {
      cancelAnimation(pulse);
      pulse.value = 1;
    }
  }, [urgent, reduceMotion, pulse]);

  const animated = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));

  return (
    <Animated.View
      style={[styles.holdCountdown, secsLeft === 0 && styles.holdExpired, animated]}
      accessibilityLiveRegion={urgent ? "assertive" : "polite"}
    >
      <Text style={[styles.holdCountdownText, secsLeft === 0 && styles.holdExpiredText]}>
        {secsLeft > 0
          ? `Slot held for ${secsLeft}s: confirm soon`
          : "Hold expired: slot may have been taken"}
      </Text>
    </Animated.View>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      shell: { flex: 1, backgroundColor: c.surface },
      flex: { flex: 1 },
      scroll: { flex: 1 },
      pinnedFooter: {
        paddingHorizontal: space.md,
        paddingTop: space.sm,
        backgroundColor: c.surface,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: c.border,
      },
      scrollContent: { paddingHorizontal: space.md, paddingBottom: space.xl },
      banner: { paddingHorizontal: space.md },
      title: {
        ...typography.titleLg,
        color: c.text,
        marginBottom: space.md,
        paddingHorizontal: space.xs,
      },
      holdCountdown: {
        marginHorizontal: space.md,
        marginTop: space.sm,
        paddingVertical: space.xs,
        paddingHorizontal: space.md,
        backgroundColor: c.warning,
        borderRadius: 8,
      },
      holdExpired: { backgroundColor: c.danger },
      holdCountdownText: {
        ...typography.label,
        color: c.warningTextOn,
        textAlign: "center",
      },
      holdExpiredText: { color: c.dangerTextOn },
    })
  );
}
