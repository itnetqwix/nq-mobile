/**
 * RatingsModal — native port of `nq-frontend-main/app/components/bookings/ratings/index.jsx`
 *
 * Shown after the call ends. Submits via `postRating` which hits the same
 * `PUT /user/rating` endpoint the web uses, so trainer & trainee reviews are
 * stored under one schema regardless of where they were entered.
 *
 * Trainee fills `recommendRating` too; trainer skips it (web parity).
 */

import React, { useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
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
import Animated, { FadeIn, ZoomIn } from "react-native-reanimated";
import { haptics } from "../../../lib/haptics";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";

type Props = {
  visible: boolean;
  onClose: () => void;
  bookingId: string;
  accountType: string | null;
  /** When true, the modal hides the "title + remarks" requirement (web sets
   *  this when ratings open immediately after a call). */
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
        borderRadius: radii.lg + 2,
        padding: space.lg - 2,
        gap: space.sm + 6,
      },
      modalCloseBtn: {
        position: "absolute",
        top: space.sm + 4,
        right: space.sm + 4,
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
      starsRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        paddingVertical: 6,
      },
      starsLabel: {
        ...typography.bodySm,
        color: palette.text,
        flex: 1,
        paddingRight: space.sm,
      },
      starsInner: { flexDirection: "row", gap: space.xs },
      input: {
        borderWidth: 1,
        borderColor: palette.border,
        borderRadius: radii.sm + 2,
        paddingHorizontal: space.sm + 4,
        paddingVertical: space.sm + 2,
        fontSize: 14,
        color: palette.text,
      },
      textarea: {
        minHeight: 90,
        textAlignVertical: "top",
      },
      row: {
        flexDirection: "row",
        justifyContent: "space-between",
        gap: space.sm + 4,
        marginTop: 6,
      },
      btn: {
        flex: 1,
        paddingVertical: space.sm + 4,
        borderRadius: radii.sm + 2,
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
  const [session, setSession] = useState(0);
  const [audio, setAudio] = useState(0);
  const [recommend, setRecommend] = useState(0);
  const [title, setTitle] = useState("");
  const [remarks, setRemarks] = useState("");
  const { submitting, guard: guardSubmit } = useSubmitGuard();
  const [formError, setFormError] = useState<string | null>(null);
  const reduceMotion = useReduceMotion();
  const fail = (message: string) => {
    haptics.error();
    setFormError(message);
  };

  const isTrainer = accountType === AccountType.TRAINER;
  /** Trainee and trainer both submit after an in-call lesson before leaving. */
  const mandatorySubmit = isFromCall;

  const reset = () => {
    setSession(0);
    setAudio(0);
    setRecommend(0);
    setTitle("");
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
      if (!isFromCall && (!title.trim() || !remarks.trim())) {
        fail(
          t("postSessionRating.alertDetailsBody", {
            defaultValue: "Please include a title and short remark.",
          })
        );
        return;
      }
      setFormError(null);
      try {
        await postRating({
          booking_id: bookingId,
          sessionRating: session,
          audioVideoRating: audio,
          recommendRating: isTrainer ? null : recommend,
          title: title.trim() || undefined,
          remarksInfo: remarks.trim() || undefined,
          accountType: accountType ?? undefined,
        });
        reset();
        haptics.success();
        setSubmitted(true);
        onSubmitted?.();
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
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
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
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                bounces={false}
                contentContainerStyle={!submitted ? { paddingTop: space.lg } : undefined}
              >
                {!submitted ? (
                  <>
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

                    <StarsRow
                      value={session}
                      onChange={setSession}
                      label={t("postSessionRating.overall", { defaultValue: "Overall" })}
                      styles={styles}
                    />
                    <StarsRow
                      value={audio}
                      onChange={setAudio}
                      label={t("postSessionRating.av", { defaultValue: "Audio / Video" })}
                      styles={styles}
                    />
                    {!isTrainer && (
                      <StarsRow
                        value={recommend}
                        onChange={setRecommend}
                        label={t("postSessionRating.recommend", {
                          defaultValue: "Would you recommend?",
                        })}
                        styles={styles}
                      />
                    )}

                    <TextInput
                      placeholder={
                        isFromCall
                          ? t("postSessionRating.remarksPlaceholderCall")
                          : t("postSessionRating.remarksPlaceholder")
                      }
                      placeholderTextColor={c.textMuted}
                      value={remarks}
                      onChangeText={setRemarks}
                      style={[styles.input, styles.textarea]}
                      multiline
                      numberOfLines={isFromCall ? 3 : 4}
                    />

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
                  </>
                ) : (
                  <>
                    <Animated.View
                      entering={reduceMotion ? undefined : ZoomIn.springify().damping(10)}
                      style={styles.thanksBadge}
                    >
                      <Icon name="star" size={34} color={c.warning} />
                    </Animated.View>
                    <Text style={[styles.title, { textAlign: "center" }]}>
                      {t("postSessionRating.thanksTitle", {
                        defaultValue: "Thank you for your feedback!",
                      })}
                    </Text>
                    <LessonSummaryCard sessionId={bookingId} />
                    <View style={[styles.row, { marginTop: space.sm + 4 }]}>
                      <Pressable
                        onPress={() => {
                          setSubmitted(false);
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
            </Pressable>
          </View>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function StarsRow({
  value,
  onChange,
  label,
  styles,
}: {
  value: number;
  onChange: (n: number) => void;
  label: string;
  styles: {
    starsRow: object;
    starsLabel: object;
    starsInner: object;
  };
}) {
  const c = useThemeColors();
  return (
    <View style={styles.starsRow}>
      <Text style={styles.starsLabel}>
        {label} · {value.toFixed(1)}
      </Text>
      <View style={styles.starsInner}>
        {[1, 2, 3, 4, 5].map((n) => {
          const fill = Math.max(0, Math.min(1, value - (n - 1)));
          return (
            <View key={n} style={{ width: 30, height: 30 }}>
              <Icon
                name="star-outline"
                size={26}
                color={c.neutral300}
                style={{ position: "absolute", left: 2, top: 2 }}
              />
              <View
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  bottom: 0,
                  width: `${fill * 100}%`,
                  overflow: "hidden",
                }}
              >
                <Icon
                  name="star"
                  size={26}
                  color={c.warning}
                  style={{ marginLeft: 2, marginTop: 2 }}
                />
              </View>
              <Pressable
                onPress={() => onChange(n - 0.5)}
                hitSlop={2}
                style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: "50%" }}
                accessibilityLabel={`${n - 0.5} stars`}
              />
              <Pressable
                onPress={() => onChange(n)}
                hitSlop={2}
                style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: "50%" }}
                accessibilityLabel={`${n} stars`}
              />
            </View>
          );
        })}
      </View>
    </View>
  );
}
