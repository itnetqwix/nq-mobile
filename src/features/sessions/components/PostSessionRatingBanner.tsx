import React, { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { AccountType } from "../../../constants/accountType";
import { RatingsModal } from "../../calling/components/RatingsModal";
import {
  confirmViewerRated,
  consumePendingSessionRating,
  dismissRatingBanner,
  isRatingBannerDismissed,
  markSessionRatingShown,
} from "../../calling/postSessionRatingStore";
import { shouldOfferSessionRating } from "../../../lib/sessions/shouldOfferSessionRating";
import { getSessionStart } from "../../../lib/sessions/sessionUtils";
import {
  hasViewerRated,
  optimisticViewerRatingsPatch,
} from "../../../lib/sessions/sessionRatingUtils";
import {
  invalidateSessionsNow,
  patchSessionInQueryCaches,
} from "../../../lib/queryInvalidation";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { Icon } from "@/components/ui";
import { TipSheet } from "../../tips/TipSheet";
import { dismissTipPrompt } from "../../tips/TipPromptBanner";
import { fetchTipQuote } from "../../tips/tipsApi";

type Props = {
  session: Record<string, unknown>;
  accountType: string | null;
  otherPartyName?: string;
  /** Upcoming / live sessions — suppress rating while any lesson is in progress. */
  activeSessions?: Array<Record<string, unknown>>;
  /** When set, show even if the session row is not yet marked completed (departed-stay flow). */
  pendingStashSessionId?: string | null;
  /** Open the rating sheet immediately (locker queue / first pending banner). */
  autoOpen?: boolean;
  /** Hide skip/dismiss until this session is rated. */
  lockUntilRated?: boolean;
  /** Parent can clear forced pending IDs after a successful submit. */
  onRated?: (sessionId: string) => void;
};

/**
 * Surfaces on the home dashboard when a recent lesson has no rating yet.
 * Catches users who skipped the in-call modal or left before submitting.
 */
export function PostSessionRatingBanner({
  session,
  accountType,
  otherPartyName,
  activeSessions,
  pendingStashSessionId,
  autoOpen = false,
  lockUntilRated = false,
  onRated,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const queryClient = useQueryClient();
  const sessionId = String(session._id ?? session.id ?? "");
  const isTrainer = accountType === AccountType.TRAINER;
  const alreadyRated = hasViewerRated(session, isTrainer);
  const eligible = shouldOfferSessionRating(session, isTrainer, { activeSessions });
  const forcedFromDepartedStay =
    !!pendingStashSessionId && pendingStashSessionId === sessionId;

  const [hidden, setHidden] = useState(false);
  /** null = still asking the server; "unknown" = offline → show banner, never auto-open. */
  const [rated, setRated] = useState<boolean | "unknown" | null>(alreadyRated ? true : null);
  const [modalOpen, setModalOpen] = useState(false);
  const [tipOpen, setTipOpen] = useState(false);

  useEffect(() => {
    if (!sessionId) return;
    if (alreadyRated) {
      setRated(true);
      setModalOpen(false);
      return;
    }
    let cancelled = false;
    void confirmViewerRated(sessionId, isTrainer).then((r) => {
      if (cancelled) return;
      setRated(r);
      if (r === true) setModalOpen(false);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, isTrainer, alreadyRated]);

  useEffect(() => {
    if (!sessionId || rated === null || rated === true) return;
    const confirmedUnrated = rated === false;
    if (autoOpen && confirmedUnrated) setModalOpen(true);
    if (lockUntilRated) return;
    let cancelled = false;
    void (async () => {
      const dismissed = await isRatingBannerDismissed(sessionId);
      if (cancelled || dismissed) {
        setHidden(true);
        return;
      }
      if (!confirmedUnrated) return;
      const pending = await consumePendingSessionRating();
      if (!cancelled && pending === sessionId) {
        setModalOpen(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId, rated, autoOpen, lockUntilRated]);

  const handleDismiss = useCallback(() => {
    if (lockUntilRated) return;
    void dismissRatingBanner(sessionId);
    setHidden(true);
  }, [lockUntilRated, sessionId]);

  const handleRated = useCallback(() => {
    void markSessionRatingShown(sessionId);
    patchSessionInQueryCaches(
      queryClient,
      sessionId,
      optimisticViewerRatingsPatch(session, isTrainer)
    );
    invalidateSessionsNow(queryClient);
    setRated(true);
    setModalOpen(false);
    onRated?.(sessionId);
    if (!isTrainer) {
      // Offer a tip only when the server says tipping is on and allowance remains.
      void fetchTipQuote({ sessionId })
        .then((q) => setTipOpen(q.remainingMinor >= q.minTipMinor))
        .catch(() => undefined);
    }
  }, [queryClient, sessionId, session, isTrainer, onRated]);

  if (rated === true && tipOpen) {
    return (
      <TipSheet
        visible
        sessionId={sessionId}
        trainerName={otherPartyName}
        onClose={() => {
          void dismissTipPrompt(sessionId);
          setTipOpen(false);
        }}
        onTipped={() => invalidateSessionsNow(queryClient)}
      />
    );
  }
  if (hidden || rated === null || rated === true || !sessionId) return null;
  if (!eligible && !forcedFromDepartedStay) return null;

  const name =
    otherPartyName?.trim() ||
    (isTrainer
      ? t("postSessionRating.enthusiastFallback", { defaultValue: "your Enthusiast" })
      : t("postSessionRating.coachFallback", { defaultValue: "your Expert" }));
  // `booked_date` is a date stored at midnight UTC, not the lesson's time.
  const when = getSessionStart(session);
  const whenLabel = when
    ? when.toLocaleString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "";

  return (
    <>
      <View style={styles.banner}>
        <Icon name="star" size={22} color={c.brandNavy} />
        <View style={styles.textCol}>
          <Text style={styles.title}>
            {t("postSessionRating.title", { defaultValue: "Rate this session" })}
          </Text>
          <Text style={styles.sub}>
            {t("postSessionRating.bodyWithWhen", {
              name,
              when: whenLabel,
              defaultValue: whenLabel
                ? "Session with {{name}} · {{when}}"
                : "How was your session with {{name}}?",
            })}
          </Text>
        </View>
        <Pressable
          style={styles.cta}
          onPress={() => setModalOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={t("postSessionRating.rateA11y", { defaultValue: "Rate session" })}
        >
          <Text style={styles.ctaText}>
            {t("postSessionRating.rate", { defaultValue: "Rate" })}
          </Text>
        </Pressable>
        {lockUntilRated ? null : (
          <Pressable
            onPress={handleDismiss}
            hitSlop={8}
            accessibilityLabel={t("postSessionRating.dismissA11y", { defaultValue: "Dismiss" })}
          >
            <Icon name="close" size={20} color={c.textMuted} />
          </Pressable>
        )}
      </View>
      <RatingsModal
        visible={modalOpen}
        bookingId={sessionId}
        accountType={accountType}
        isFromCall={lockUntilRated}
        onClose={() => setModalOpen(false)}
        onSkip={lockUntilRated ? undefined : handleDismiss}
        onSubmitted={handleRated}
        peerName={name}
        sessionWhen={whenLabel}
      />
    </>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      banner: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginHorizontal: space.md,
        marginBottom: space.md,
        padding: space.md,
        borderRadius: radii.md,
        backgroundColor: palette.brandSubtle,
        borderWidth: 1,
        borderColor: palette.borderFocus,
      },
      textCol: { flex: 1 },
      title: { ...typography.bodyMdStrong, color: palette.text },
      sub: { ...typography.caption, color: palette.textMuted, marginTop: 2 },
      cta: {
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: radii.sm,
        backgroundColor: palette.brandNavy,
      },
      ctaText: { ...typography.captionStrong, color: palette.brandTextOn },
    })
  );
}
