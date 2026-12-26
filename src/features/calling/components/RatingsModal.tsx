/**
 * RatingsModal — native port of `nq-frontend-main/app/components/bookings/ratings/index.jsx`
 *
 * Shown after the call ends. Submits via `postRating` which hits the same
 * `PUT /user/rating` endpoint the web uses, so trainer & trainee reviews are
 * stored under one schema regardless of where they were entered.
 *
 * Trainee fills `recommendRating` too; trainer skips it (web parity).
 *
 * UI: one large "overall" star control with a live label, compact secondary
 * ratings, and a remarks box. Whole-star values only (half stars were too
 * fiddly to hit on a phone). Props and the `postRating` payload are unchanged.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../../../lib/queryKeys";
import { fetchPointsEarnedForBooking } from "../../points/api/pointsApi";
import { usePointsFeatures } from "../../points/hooks/usePointsFeatures";
import {
  ActivityIndicator,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";

import { AccountType } from "../../../constants/accountType";
import { postRating } from "../postSessionApi";
import LessonSummaryCard from "../../ai/LessonSummaryCard";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useSubmitGuard } from "../../../lib/timing";
import { useOverlaySheetStyles } from "../../../lib/ui/useOverlaySheetStyles";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { Icon } from "@/components/ui";
import Animated, { FadeIn } from "react-native-reanimated";
import { haptics } from "../../../lib/haptics";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import { StarRatingInput } from "../../reviews/StarRatingInput";
import { ratingLabel } from "../../reviews/ratingUtils";
import Constants from "expo-constants";
import { FeedbackSheet } from "../../feedback/FeedbackSheet";
import { PlanRecordingCard } from "../../plans/components/PlanRecordingCard";
import {
  markPromptShown,
  isPositiveRating,
  recordRatingAndCheckPrompt,
  requestStoreReview,
  snoozeStorePrompt,
} from "../../reviews/storeReviewPrompt";
import { KeyboardLiftView } from "../../../components/ui/KeyboardLiftView";

const REMARKS_MAX = 500;

type Props = {
  visible: boolean;
  onClose: () => void;
  bookingId: string;
  accountType: string | null;
  /** When true, the popup cannot be closed or skipped. The written review is always optional. */
  isFromCall?: boolean;
  /** Fired after a successful submit (home banner + in-call flow). */
  onSubmitted?: () => void;
  /** Skip / not now — caller may stash a dashboard reminder. */
  onSkip?: () => void;
  peerName?: string;
  sessionWhen?: string;
};

export function RatingsModal({
  visible,
  onClose,
  bookingId,
  accountType,
  isFromCall = true,
  onSubmitted,
  onSkip,
  peerName,
  sessionWhen,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const overlay = useOverlaySheetStyles();
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      flex: { flex: 1 },
      card: {
        width: "100%",
        maxWidth: 380,
        maxHeight: "88%",
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.lg,
        padding: space.lg,
        gap: space.md,
      },
      modalCloseBtn: {
        position: "absolute",
        top: space.sm,
        right: space.sm,
        zIndex: 2,
        padding: space.xs,
      },
      title: {
        ...typography.titleSm,
        fontWeight: "700",
        color: palette.text,
        textAlign: "center",
      },
      subtitle: {
        ...typography.caption,
        color: palette.textMuted,
        textAlign: "center",
        marginBottom: space.xs,
      },
      heroBadge: {
        alignSelf: "center",
        width: 52,
        height: 52,
        borderRadius: 26,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.warningSubtle,
        marginBottom: space.xs,
      },
      heroStars: { alignItems: "center", gap: space.xs, paddingVertical: space.sm },
      heroLabel: { ...typography.titleSm, fontWeight: "800", color: palette.text, minHeight: 26 },
      heroHint: { ...typography.caption, color: palette.textMuted, minHeight: 18 },
      sectionTitle: {
        ...typography.caption,
        fontWeight: "700",
        color: palette.textMuted,
        textTransform: "uppercase",
        letterSpacing: 0.6,
        marginTop: space.sm,
        marginBottom: space.xs,
      },
      detailCard: {
        borderRadius: radii.md,
        backgroundColor: palette.surfaceMuted,
        paddingHorizontal: space.sm,
      },
      detailRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: space.sm,
        paddingVertical: space.sm,
      },
      detailRowDivider: {
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: palette.border,
      },
      detailLabel: { ...typography.bodySm, color: palette.text, flexShrink: 1 },
      counter: { ...typography.caption, color: palette.textMuted, alignSelf: "flex-end", marginTop: 4 },
      input: {
        borderWidth: 1,
        borderColor: palette.border,
        borderRadius: radii.md,
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        ...typography.bodyMd,
        color: palette.text,
        backgroundColor: palette.surface,
        marginTop: space.xs,
      },
      textarea: {
        minHeight: 90,
        textAlignVertical: "top",
      },
      row: {
        flexDirection: "row",
        justifyContent: "space-between",
        gap: space.sm,
        marginTop: space.xs,
      },
      btn: {
        flex: 1,
        paddingVertical: space.md,
        borderRadius: radii.pill,
        alignItems: "center",
        justifyContent: "center",
      },
      btnGhost: {
        backgroundColor: "transparent",
        borderWidth: 1,
        borderColor: palette.border,
      },
      btnGhostText: { color: palette.textMuted, fontWeight: "600" },
      btnPrimary: { backgroundColor: palette.brandNavy },
      btnPrimaryFull: { flex: 1, width: "100%" },
      btnPrimaryText: { color: palette.brandTextOn, fontWeight: "700" },
      errorRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.xs,
        marginTop: space.sm,
        padding: space.sm,
        borderRadius: radii.md,
        backgroundColor: palette.dangerSubtle,
      },
      errorText: { ...typography.bodySm, color: palette.danger, flex: 1 },
      thanksBadge: {
        alignSelf: "center",
        width: 64,
        height: 64,
        borderRadius: 32,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.warningSubtle,
        marginTop: space.md,
        marginBottom: space.sm,
      },
    })
  );
  const [submitted, setSubmitted] = useState(false);
  const [askStoreReview, setAskStoreReview] = useState(false);
  const [lowRating, setLowRating] = useState(false);
  /** True once the review-ask decision is known, so only one extra ask shows on the thank-you step. */
  const [askDecided, setAskDecided] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  /** Bumped whenever the thank-you step ends so late async results are ignored. */
  const thanksSeq = useRef(0);

  // Closing the modal by any route (Done, back, parent) must not leak this lesson's
  // thank-you state, store ask or feedback sheet into the next lesson's rating.
  useEffect(() => {
    if (visible) return;
    thanksSeq.current += 1;
    setSubmitted(false);
    setAskStoreReview(false);
    setLowRating(false);
    setAskDecided(false);
    setFeedbackOpen(false);
  }, [visible]);
  const [earnedPoints, setEarnedPoints] = useState(0);
  const queryClient = useQueryClient();
  const pointsFeatures = usePointsFeatures();
  const [session, setSession] = useState(0);
  const [audio, setAudio] = useState(0);
  const [recommend, setRecommend] = useState(0);
  const [remarks, setRemarks] = useState("");
  const { submitting, guard: guardSubmit } = useSubmitGuard();
  const [formError, setFormError] = useState<string | null>(null);
  const reduceMotion = useReduceMotion();
  // The review box sits low in the card: keep it in view while the keyboard or the text resizes it.
  const scrollRef = useRef<ScrollViewInstance>(null);
  const typingRef = useRef(false);
  const revealRemarks = useCallback(() => {
    if (typingRef.current) scrollRef.current?.scrollToEnd({ animated: true });
  }, []);
  // The layout callback can run while the keyboard is still animating, so reveal again after it.
  useEffect(() => {
    const sub = Keyboard.addListener("keyboardDidShow", revealRemarks);
    return () => sub.remove();
  }, [revealRemarks]);
  const fail = (message: string) => {
    haptics.error();
    setFormError(message);
  };

  const isTrainer = accountType === AccountType.TRAINER;
  const overallLabel = ratingLabel(session);
  /** Trainee and trainer both submit after an in-call lesson before leaving. */
  const mandatorySubmit = isFromCall;

  const reset = () => {
    setSession(0);
    setAudio(0);
    setRecommend(0);
    setRemarks("");
  };

  const handleSubmit = async () => {
    await guardSubmit(async () => {
      if (session === 0 || audio === 0) {
        fail(
          t("postSessionRating.alertStarsBody", {
            defaultValue: "Choose stars for session and audio/video.",
          })
        );
        return;
      }
      if (!isTrainer && recommend === 0) {
        fail(
          t("postSessionRating.alertRecommend", {
            defaultValue: "Tell us whether you'd recommend your Expert.",
          })
        );
        return;
      }
      setFormError(null);
      try {
        const stars = { session, audio, recommend };
        await postRating({
          booking_id: bookingId,
          sessionRating: session,
          audioVideoRating: audio,
          recommendRating: isTrainer ? null : recommend,
          remarksInfo: remarks.trim() || undefined,
          accountType: accountType ?? undefined,
        });
        reset();
        haptics.success();
        setSubmitted(true);
        onSubmitted?.();
        // Happy-moment store review ask: trainees only, 4–5★ only, gated + rate-limited.
        if (!isTrainer && !isPositiveRating(stars)) {
          setLowRating(true);
        }
        if (!isTrainer) {
          const appVersion = Constants.expoConfig?.version ?? "0";
          const seq = ++thanksSeq.current;
          void recordRatingAndCheckPrompt(stars, appVersion)
            .then((ok) => {
              // The thank-you step may have been closed (or replaced by another lesson) meanwhile:
              // never show, or count, an ask the user did not see.
              if (!ok || seq !== thanksSeq.current) return;
              setAskStoreReview(true);
              void markPromptShown(appVersion);
            })
            .finally(() => {
              if (seq === thanksSeq.current) setAskDecided(true);
            });
        } else {
          setAskDecided(true);
        }
        // Points are awarded server-side right after the rating lands; give that a moment, then show the result.
        setTimeout(() => {
          if (!pointsFeatures.master || !pointsFeatures.earnedFeedback) return;
          fetchPointsEarnedForBooking(bookingId)
            .then((r) => setEarnedPoints(r?.total ?? 0))
            .catch(() => undefined)
            .finally(() => {
              void queryClient.invalidateQueries({ queryKey: queryKeys.points.balance });
              void queryClient.invalidateQueries({ queryKey: queryKeys.points.ledger });
            });
        }, 1500);
      } catch (err: any) {
        fail(
          err?.response?.data?.message ??
            err?.message ??
            t("postSessionRating.submitFailedBody", { defaultValue: "Please try again." })
        );
      }
    });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={mandatorySubmit && !submitted ? undefined : onClose}
    >
      <KeyboardLiftView
        style={styles.flex}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <View
            style={[
              overlay.backdrop,
              { alignItems: "center", justifyContent: "center", padding: space.lg },
            ]}
          >
            <Pressable
              style={styles.card}
              onPress={(e) => e.stopPropagation()}
            >
              {!submitted ? (
                <Pressable
                  onPress={() => {
                    if (mandatorySubmit) return;
                    onSkip?.();
                    onClose();
                  }}
                  style={styles.modalCloseBtn}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t("common.close")}
                  disabled={mandatorySubmit}
                >
                  <Icon
                    name="close"
                    size={22}
                    color={mandatorySubmit ? "transparent" : c.textMuted}
                  />
                </Pressable>
              ) : null}

              <ScrollView
                ref={scrollRef}
                onLayout={revealRemarks}
                onContentSizeChange={revealRemarks}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                bounces={false}
                contentContainerStyle={!submitted ? { paddingTop: space.lg } : undefined}
              >
                {!submitted ? (
                  <>
                    <View style={styles.heroBadge}>
                      <Icon name="star" size={26} color={c.warning} />
                    </View>
                    <Text style={styles.title}>
                      {t("postSessionRating.modalTitle", { defaultValue: "Rate this session" })}
                    </Text>
                    <Text style={styles.subtitle}>
                      {[
                        peerName
                          ? t("postSessionRating.modalSubNamed", {
                              name: peerName,
                              defaultValue: "How was this session with {{name}}?",
                            })
                          : t("postSessionRating.modalSub", {
                              defaultValue: "Your feedback helps us improve every lesson.",
                            }),
                        sessionWhen,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>

                    <View style={styles.heroStars}>
                      <StarRatingInput
                        value={session}
                        onChange={setSession}
                        size={44}
                        label={t("postSessionRating.overall", { defaultValue: "Overall" })}
                      />
                      <Text style={styles.heroLabel} accessibilityLiveRegion="polite">
                        {overallLabel ? t(overallLabel.key, { defaultValue: overallLabel.defaultValue }) : ""}
                      </Text>
                      {session === 0 ? (
                        <Text style={styles.heroHint}>
                          {t("reviews.tapToRate", { defaultValue: "Tap a star to rate" })}
                        </Text>
                      ) : null}
                    </View>

                    <Text style={styles.sectionTitle}>
                      {t("reviews.moreDetails", { defaultValue: "A bit more detail" })}
                    </Text>
                    <View style={styles.detailCard}>
                      <View style={styles.detailRow}>
                        <Text style={styles.detailLabel}>
                          {t("postSessionRating.av", { defaultValue: "Audio / Video" })}
                        </Text>
                        <StarRatingInput
                          value={audio}
                          onChange={setAudio}
                          size={26}
                          label={t("postSessionRating.av", { defaultValue: "Audio / Video" })}
                        />
                      </View>
                      {!isTrainer ? (
                        <View style={[styles.detailRow, styles.detailRowDivider]}>
                          <Text style={styles.detailLabel}>
                            {t("postSessionRating.recommend", { defaultValue: "Would you recommend?" })}
                          </Text>
                          <StarRatingInput
                            value={recommend}
                            onChange={setRecommend}
                            size={26}
                            label={t("postSessionRating.recommend", { defaultValue: "Would you recommend?" })}
                          />
                        </View>
                      ) : null}
                    </View>

                    <TextInput
                      placeholder={
                        isFromCall
                          ? t("postSessionRating.remarksPlaceholderCall")
                          : t("postSessionRating.remarksPlaceholder")
                      }
                      placeholderTextColor={c.textMuted}
                      value={remarks}
                      onChangeText={setRemarks}
                      onFocus={() => {
                        typingRef.current = true;
                        revealRemarks();
                      }}
                      onBlur={() => {
                        typingRef.current = false;
                      }}
                      style={[styles.input, styles.textarea]}
                      multiline
                      maxLength={REMARKS_MAX}
                      numberOfLines={isFromCall ? 3 : 4}
                    />
                    <Text style={styles.counter}>
                      {remarks.length}/{REMARKS_MAX}
                    </Text>
                  </>
                ) : (
                  <>
                    <Animated.View
                      entering={reduceMotion ? undefined : FadeIn.duration(160)}
                      style={styles.thanksBadge}
                    >
                      <Icon name="star" size={34} color={c.warning} />
                    </Animated.View>
                    <Text style={[styles.title, { textAlign: "center" }]}>
                      {t("postSessionRating.thanksTitle", {
                        defaultValue: "Thank you for your feedback!",
                      })}
                    </Text>
                    {earnedPoints > 0 ? (
                      <Text style={[styles.title, { textAlign: "center", color: c.success }]}>
                        {t("points.earnedToast", { points: earnedPoints })}
                      </Text>
                    ) : null}
                    <LessonSummaryCard sessionId={bookingId} />
                    {lowRating ? (
                      <View style={[styles.row, { marginTop: space.md }]}>
                        <Pressable
                          onPress={() => setFeedbackOpen(true)}
                          style={[styles.btn, styles.btnGhost]}
                        >
                          <Text style={styles.btnGhostText}>
                            {t("storeReview.lowRatingCta", {
                              defaultValue: "Tell us what went wrong",
                            })}
                          </Text>
                        </Pressable>
                      </View>
                    ) : null}
                    {askStoreReview ? (
                      <View style={[styles.row, { marginTop: space.md, flexDirection: "column" }]}>
                        <Text style={[styles.title, { textAlign: "center" }]}>
                          {t("storeReview.title", {
                            defaultValue: "Glad you enjoyed it! Mind rating NetQwix?",
                          })}
                        </Text>
                        <View style={styles.row}>
                          <Pressable
                            onPress={() => {
                              setAskStoreReview(false);
                              void snoozeStorePrompt();
                            }}
                            style={[styles.btn, styles.btnGhost]}
                          >
                            <Text style={styles.btnGhostText}>
                              {t("storeReview.later", { defaultValue: "Not now" })}
                            </Text>
                          </Pressable>
                          <Pressable
                            onPress={() => {
                              setAskStoreReview(false);
                              void requestStoreReview();
                            }}
                            style={[styles.btn, styles.btnPrimary]}
                          >
                            <Text style={styles.btnPrimaryText}>
                              {t("storeReview.rate", { defaultValue: "Rate us" })}
                            </Text>
                          </Pressable>
                        </View>
                      </View>
                    ) : null}
                    {askDecided && !askStoreReview && !lowRating ? <PlanRecordingCard sessionId={bookingId} /> : null}
                    <View style={[styles.row, { marginTop: space.md }]}>
                      <Pressable
                        onPress={() => {
                          thanksSeq.current += 1;
                          setSubmitted(false);
                          setAskStoreReview(false);
                          setLowRating(false);
                          setAskDecided(false);
                          setEarnedPoints(0);
                          onClose();
                        }}
                        style={[styles.btn, styles.btnPrimary]}
                      >
                        <Text style={styles.btnPrimaryText}>
                          {t("common.done", { defaultValue: "Done" })}
                        </Text>
                      </Pressable>
                    </View>
                  </>
                )}
              </ScrollView>

              {!submitted ? (
                <View>
                  {formError ? (
                    <Animated.View
                      entering={reduceMotion ? undefined : FadeIn.duration(160)}
                      style={styles.errorRow}
                      accessibilityLiveRegion="polite"
                    >
                      <Icon name="alert-circle-outline" size={16} color={c.danger} />
                      <Text style={styles.errorText}>{formError}</Text>
                    </Animated.View>
                  ) : null}

                  <View style={styles.row}>
                    {!mandatorySubmit ? (
                      <Pressable
                        onPress={() => {
                          onSkip?.();
                          onClose();
                        }}
                        style={[styles.btn, styles.btnGhost]}
                      >
                        <Text style={styles.btnGhostText}>
                          {t("postSessionRating.skip", { defaultValue: "Not now" })}
                        </Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      onPress={() => void handleSubmit()}
                      style={[
                        styles.btn,
                        styles.btnPrimary,
                        mandatorySubmit && styles.btnPrimaryFull,
                      ]}
                      disabled={submitting}
                    >
                      {submitting ? (
                        <ActivityIndicator color={c.brandTextOn} />
                      ) : (
                        <Text style={styles.btnPrimaryText}>
                          {t("postSessionRating.submit", { defaultValue: "Submit" })}
                        </Text>
                      )}
                    </Pressable>
                  </View>
                </View>
              ) : null}
            </Pressable>
          </View>
        </TouchableWithoutFeedback>
      </KeyboardLiftView>
      <FeedbackSheet
        visible={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
        isSignedIn
        source="post_lesson"
      />
    </Modal>
  );
}
