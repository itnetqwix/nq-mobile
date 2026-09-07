import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { queryKeys } from "../../lib/queryKeys";
import { fetchScheduledMeetings } from "../home/api/homeApi";
import {
  canRejoinLesson,
  isInstantLesson,
  isLessonEffectivelyEnded,
  normalizeSessionStatus,
} from "../../lib/sessions/sessionUtils";
import { navigationRef } from "../../navigation/navigationRef";
import { useAuth } from "../auth/context/AuthContext";
import { AccountType } from "../../constants/accountType";
import { confirmTrainerDecline } from "./confirmTrainerDecline";
import { useInstantLesson } from "./InstantLessonContext";
import { InstantLessonDeadlineChip } from "./components/InstantLessonDeadlineChip";
import { radii, typography, useTheme, useThemeColors, useThemedStyles, themedShadow } from "../../theme";
import { Icon } from "@/components/ui";
import { useActiveCallSessionId } from "../calling/activeCallRegistry";

export function InstantLessonStatusBanner() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const { scheme } = useTheme();
  const isDark = scheme === "dark";
  const styles = useStyles(isDark);
  const insets = useSafeAreaInsets();
  const { accountType } = useAuth();
  const isTrainer = accountType === AccountType.TRAINER;
  const {
    traineeBooking,
    trainerIncoming,
    restoreBooking,
    joinAcceptedLesson,
    clearTraineeBooking,
    joinTrainerLesson,
    restoreTrainerIncoming,
    declineRequest,
    clearTrainerIncoming,
  } = useInstantLesson();
  const activeCallSessionId = useActiveCallSessionId();
  const isActiveLesson = (lessonId: string | undefined | null) =>
    !!lessonId && activeCallSessionId === String(lessonId);

  const { data: sessions = [] } = useQuery({
    queryKey: queryKeys.sessions.upcoming,
    queryFn: () => fetchScheduledMeetings("upcoming"),
    staleTime: 30_000,
  });
  const rejoinSession = (sessions as Record<string, unknown>[]).find(
    (s) => isInstantLesson(s) && canRejoinLesson(s)
  );
  const rejoinLessonId = rejoinSession
    ? String(rejoinSession._id ?? rejoinSession.id ?? "")
    : "";
  const showRejoinPillBase =
    isTrainer &&
    !!rejoinLessonId &&
    !trainerIncoming &&
    !isActiveLesson(rejoinLessonId);
  const [dismissedRejoin, setDismissedRejoin] = useState(false);
  const showRejoinPill = showRejoinPillBase && !dismissedRejoin;

  // Drop stale "Session in progress" when booking already ended server-side.
  useEffect(() => {
    const ended = (id: string | undefined | null) => {
      if (!id) return false;
      const row = (sessions as Record<string, unknown>[]).find(
        (s) => String(s._id ?? s.id ?? "") === String(id)
      );
      if (!row) return false;
      const status = normalizeSessionStatus(row.status);
      return status === "completed" || status === "cancelled" || isLessonEffectivelyEnded(row);
    };
    if (ended(traineeBooking?.lessonId)) clearTraineeBooking();
    if (ended(trainerIncoming?.lessonId)) clearTrainerIncoming();
  }, [
    sessions,
    traineeBooking?.lessonId,
    trainerIncoming?.lessonId,
    clearTraineeBooking,
    clearTrainerIncoming,
  ]);

  const fade = useRef(new Animated.Value(0)).current;
  const slide = useRef(new Animated.Value(-32)).current;
  const pulse = useRef(new Animated.Value(1)).current;
  const rejoinDragY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (showRejoinPillBase) {
      setDismissedRejoin(false);
      rejoinDragY.setValue(0);
    }
  }, [showRejoinPillBase, rejoinLessonId, rejoinDragY]);

  const traineeMinimized = !!traineeBooking?.minimized;
  const traineeAccepted = traineeBooking?.step === "accepted" && traineeMinimized;
  const traineeWaiting = traineeBooking?.step === "waiting" && traineeMinimized;

  const trainerAccepted =
    trainerIncoming?.step === "accepted" && !!trainerIncoming.minimized;
  const trainerWaiting =
    trainerIncoming?.step === "incoming" && !!trainerIncoming.minimized;

  const traineeAcceptedVisible =
    traineeAccepted && traineeBooking && !isActiveLesson(traineeBooking.lessonId);
  const traineeWaitingVisible =
    traineeWaiting && traineeBooking && !isActiveLesson(traineeBooking.lessonId);
  const trainerAcceptedVisible =
    trainerAccepted && trainerIncoming && !isActiveLesson(trainerIncoming.lessonId);
  const trainerWaitingVisible =
    trainerWaiting && trainerIncoming && !isActiveLesson(trainerIncoming.lessonId);

  const visible =
    traineeAcceptedVisible ||
    traineeWaitingVisible ||
    trainerAcceptedVisible ||
    trainerWaitingVisible ||
    showRejoinPill;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }),
        Animated.timing(slide, {
          toValue: 0,
          duration: 260,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(fade, { toValue: 0, duration: 180, useNativeDriver: true }),
        Animated.timing(slide, {
          toValue: -32,
          duration: 200,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible, fade, slide]);

  useEffect(() => {
    if (!traineeAccepted && !trainerAccepted) {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.04, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [traineeAccepted, trainerAccepted, pulse]);

  // Keep mounted briefly while exit animation runs.
  const [mounted, setMounted] = useState(visible);
  useEffect(() => {
    if (visible) {
      setMounted(true);
      return;
    }
    const t = setTimeout(() => setMounted(false), 220);
    return () => clearTimeout(t);
  }, [visible]);

  if (!mounted) return null;

  const dismissRejoinBanner = () => {
    setDismissedRejoin(true);
    rejoinDragY.setValue(0);
  };

  const rejoinPanResponder = PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) =>
      showRejoinPill && Math.abs(gesture.dy) > 8,
    onPanResponderMove: (_, gesture) => {
      if (!showRejoinPill) return;
      rejoinDragY.setValue(Math.min(0, gesture.dy));
    },
    onPanResponderRelease: (_, gesture) => {
      if (!showRejoinPill) return;
      if (gesture.dy < -36) {
        Animated.timing(rejoinDragY, {
          toValue: -80,
          duration: 130,
          useNativeDriver: true,
        }).start(() => dismissRejoinBanner());
      } else {
        Animated.spring(rejoinDragY, {
          toValue: 0,
          useNativeDriver: true,
          bounciness: 0,
        }).start();
      }
    },
    onPanResponderTerminate: () => {
      if (!showRejoinPill) return;
      Animated.spring(rejoinDragY, {
        toValue: 0,
        useNativeDriver: true,
        bounciness: 0,
      }).start();
    },
  });

  const traineeDefault = t("instantLesson.traineeDefault");

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrap,
        { top: insets.top + 6 },
        { opacity: fade, transform: [{ translateY: slide }] },
      ]}
    >
      {trainerAcceptedVisible && trainerIncoming ? (
        <Animated.View style={[styles.acceptedBanner, { transform: [{ scale: pulse }] }]}>
          <View style={styles.acceptedIcon}>
            <Icon name="checkmark" size={18} color={c.brandTextOn} />
          </View>
          <View style={styles.acceptedText}>
            <Text style={styles.acceptedTitle}>{t("instantLesson.readyTitle")}</Text>
            <Text style={styles.acceptedSub} numberOfLines={2}>
              {t("instantLesson.traineeWaitingJoin", {
                name: trainerIncoming.traineeInfo?.fullname ?? traineeDefault,
              })}
            </Text>
          </View>
          <View style={styles.acceptedActions}>
            <InstantLessonDeadlineChip
              deadlineMs={
                trainerIncoming.joinDeadlineAt ?? trainerIncoming.expiresAt
              }
              label={t("instantLesson.joinWithin")}
              variant="urgent"
            />
            <Pressable style={styles.joinBtn} onPress={joinTrainerLesson}>
              <Text style={styles.joinBtnText}>{t("instantLesson.join")}</Text>
            </Pressable>
          </View>
          <Pressable hitSlop={8} onPress={clearTrainerIncoming} style={styles.closeIcon}>
            <Icon name="close" size={16} color={c.brandTextOn} />
          </Pressable>
        </Animated.View>
      ) : traineeAcceptedVisible && traineeBooking ? (
        <Animated.View style={[styles.acceptedBanner, { transform: [{ scale: pulse }] }]}>
          <View style={styles.acceptedIcon}>
            <Icon name="checkmark" size={18} color={c.brandTextOn} />
          </View>
          <View style={styles.acceptedText}>
            <Text style={styles.acceptedTitle}>
              {t("instantLesson.trainerConfirmed", { name: traineeBooking.trainerName })}
            </Text>
            <Text style={styles.acceptedSub} numberOfLines={1}>
              {t("instantLesson.lessonReadyJoin")}
            </Text>
          </View>
          <View style={styles.acceptedActions}>
            {traineeBooking.joinDeadlineAt ? (
              <InstantLessonDeadlineChip
                deadlineMs={traineeBooking.joinDeadlineAt}
                label={t("instantLesson.joinWithin")}
                variant="urgent"
              />
            ) : null}
            <Pressable style={styles.joinBtn} onPress={joinAcceptedLesson}>
              <Text style={styles.joinBtnText}>{t("instantLesson.join")}</Text>
            </Pressable>
          </View>
          <Pressable hitSlop={8} onPress={clearTraineeBooking} style={styles.closeIcon}>
            <Icon name="close" size={16} color={c.brandTextOn} />
          </Pressable>
        </Animated.View>
      ) : trainerWaitingVisible && trainerIncoming ? (
        <View style={styles.pillColumn}>
          <Pressable style={styles.pill} onPress={restoreTrainerIncoming}>
            <Icon name="flash" size={16} color={c.brandNavy} />
            <Text style={styles.pillText} numberOfLines={1}>
              {t("instantLesson.instantRequestFrom", {
                name: trainerIncoming.traineeInfo?.fullname ?? traineeDefault,
              })}
            </Text>
            <Icon name="chevron-up" size={16} color={c.brandNavy} />
          </Pressable>
          <View style={styles.pillFooterRow}>
            <InstantLessonDeadlineChip
              deadlineMs={trainerIncoming.expiresAt}
              label={t("instantLesson.respondWithin")}
            />
            <Pressable
              hitSlop={8}
              onPress={() =>
                confirmTrainerDecline(
                  trainerIncoming.traineeInfo?.fullname ?? traineeDefault,
                  declineRequest
                )
              }
              style={styles.pillDismiss}
            >
              <Icon name="close" size={18} color={c.textMuted} />
            </Pressable>
          </View>
        </View>
      ) : traineeWaitingVisible && traineeBooking ? (
        <Pressable style={styles.pillColumn} onPress={restoreBooking}>
          <View style={styles.pill}>
            <Icon name="time-outline" size={16} color={c.brandNavy} />
            <Text style={styles.pillText} numberOfLines={1}>
              {t("instantLesson.waitingFor", { name: traineeBooking.trainerName })}
            </Text>
            <Icon name="chevron-up" size={16} color={c.brandNavy} />
          </View>
          {traineeBooking.acceptDeadlineAt ? (
            <InstantLessonDeadlineChip
              deadlineMs={traineeBooking.acceptDeadlineAt}
              label={t("instantLesson.coachHas")}
            />
          ) : null}
        </Pressable>
      ) : showRejoinPill ? (
        <Animated.View
          style={[
            styles.acceptedBanner,
            { transform: [{ translateY: rejoinDragY }] },
          ]}
          {...rejoinPanResponder.panHandlers}
        >
          <View style={styles.acceptedIcon}>
            <Icon name="videocam" size={18} color={c.brandTextOn} />
          </View>
          <View style={styles.acceptedText}>
            <Text style={styles.acceptedTitle}>{t("instantLesson.lessonInProgress")}</Text>
            <Text style={styles.acceptedSub} numberOfLines={2}>
              {t("instantLesson.rejoinHint")}
            </Text>
          </View>
          <Pressable
            style={styles.joinBtn}
            onPress={() => {
              if (rejoinLessonId && navigationRef.isReady()) {
                navigationRef.navigate("Meeting", { lessonId: rejoinLessonId });
              }
            }}
          >
            <Text style={styles.joinBtnText}>{t("instantLesson.rejoinLesson")}</Text>
          </Pressable>
          <Pressable hitSlop={8} onPress={dismissRejoinBanner} style={styles.closeIcon}>
            <Icon name="close" size={16} color={c.brandTextOn} />
          </Pressable>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

function useStyles(isDark: boolean) {
  return useThemedStyles((c) =>
    StyleSheet.create({
      wrap: {
        position: "absolute",
        left: 12,
        right: 12,
        alignItems: "center",
        zIndex: 9999,
      },
      pillColumn: { alignItems: "center", gap: 6, width: "100%" },
      pillFooterRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        width: "100%",
      },
      pillDismiss: { padding: 4 },
      pill: {
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        backgroundColor: c.surfaceElevated,
        borderRadius: radii.pill,
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderWidth: 1,
        borderColor: c.border,
        maxWidth: "100%",
        ...themedShadow("md", isDark),
      },
      pillText: { ...typography.bodySm, fontWeight: "700", color: c.brandNavy, maxWidth: 220 },

      acceptedBanner: {
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        backgroundColor: c.success,
        borderRadius: radii.md,
        paddingHorizontal: 12,
        paddingVertical: 10,
        width: "100%",
        ...themedShadow("lg", isDark),
      },
      acceptedIcon: {
        width: 28,
        height: 28,
        borderRadius: 14,
        backgroundColor: c.brandTextOn + "38",
        alignItems: "center",
        justifyContent: "center",
      },
      acceptedText: { flex: 1 },
      acceptedTitle: { ...typography.bodyMd, fontWeight: "800", color: c.brandTextOn },
      acceptedSub: {
        ...typography.caption,
        color: c.brandTextOn,
        opacity: 0.92,
        marginTop: 1,
      },
      acceptedActions: { alignItems: "flex-end", gap: 6 },
      joinBtn: {
        backgroundColor: c.brandTextOn,
        borderRadius: radii.sm,
        paddingHorizontal: 12,
        paddingVertical: 6,
      },
      joinBtnText: { ...typography.bodySm, fontWeight: "800", color: c.success },
      closeIcon: { padding: 4 },
    })
  );
}
