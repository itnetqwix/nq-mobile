import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { Icon, PressableScale } from "../../../../components/ui";
import { useReduceMotion } from "../../../../lib/a11y/useReduceMotion";
import { getOtherParty, isWithinBookedLessonWindow } from "../../../../lib/sessions/sessionUtils";
import { useFloatingTabBarBottomInset } from "../../../../navigation/useFloatingTabBarBottomInset";
import { useZizzyStore } from "../../../ai/zizzyStore";
import { durations, radii, space, typography, useThemeColors, useThemedStyles } from "../../../../theme";

export function LockerLiveLessonBanner({
  nowSessions,
  upcomingConfirmed,
  onOpenSession,
  isTrainer,
}: {
  nowSessions: any[];
  upcomingConfirmed: any[];
  onOpenSession: (session: any) => void;
  isTrainer: boolean;
}) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      banner: {
        position: "absolute",
        bottom: 0,
        left: space.md,
        right: space.md,
        backgroundColor: palette.surfaceElevated,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
        borderRadius: radii.xl,
        zIndex: 1000,
      },
      bannerInner: {
        paddingHorizontal: space.md,
        paddingVertical: space.smd,
        flexDirection: "row",
        alignItems: "center",
      },
      iconWrap: {
        width: 38,
        height: 38,
        borderRadius: 19,
        alignItems: "center",
        justifyContent: "center",
        marginRight: 10,
      },
      iconWrapActive: { backgroundColor: palette.successSubtle },
      iconWrapUpcoming: { backgroundColor: palette.warningSubtle },
      meta: { flex: 1 },
      partnerName: { ...typography.subtitle, color: palette.textHeading },
      status: { ...typography.caption, color: palette.textMuted, marginTop: 2 },
      cta: {
        borderRadius: radii.pill,
        paddingHorizontal: 12,
        paddingVertical: 6,
        alignItems: "center",
        justifyContent: "center",
      },
      ctaActive: { backgroundColor: palette.success },
      ctaUpcoming: { backgroundColor: palette.warning },
      ctaText: { ...typography.micro, color: palette.brandTextOn },
    })
  );
  const bottomPad = useFloatingTabBarBottomInset(space.md);
  const reduceMotion = useReduceMotion();

  // Tick so the banner drops as soon as booked end passes (not after a stale list filter).
  const [clockTick, setClockTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setClockTick((n) => n + 1), 15_000);
    return () => clearInterval(id);
  }, []);

  const activeSession = useMemo(() => {
    void clockTick;
    return nowSessions.find((s) => isWithinBookedLessonWindow(s)) ?? null;
  }, [nowSessions, clockTick]);

  const upcomingSession = useMemo(() => {
    void clockTick;
    return upcomingConfirmed.find((s: any) => {
      const startMs = new Date(s.booked_date).getTime();
      const diff = startMs - Date.now();
      return Number.isFinite(startMs) && diff > 0 && diff <= 15 * 60 * 1000;
    });
  }, [upcomingConfirmed, clockTick]);

  const session = activeSession || upcomingSession;

  useEffect(() => {
    if (!session) {
      useZizzyStore.getState().clearAvoid("banner");
      return;
    }
    useZizzyStore.getState().setAvoid("banner", 72);
    return () => useZizzyStore.getState().clearAvoid("banner");
  }, [session]);

  if (!session) return null;

  const partner = getOtherParty(session, isTrainer);
  const partnerName = partner?.fullname || partner?.fullName || t("dashboardHome.coachDefault");
  const isActive = !!activeSession;

  let timeStr = "";
  if (!isActive && upcomingSession) {
    const diffMs = new Date(upcomingSession.booked_date).getTime() - Date.now();
    const diffMins = Math.max(1, Math.round(diffMs / 60000));
    timeStr = t("dashboardHome.startsInMins", { count: diffMins });
  } else {
    timeStr = t("dashboardHome.lessonActiveNow");
  }

  return (
    <Animated.View
      style={[styles.banner, { bottom: bottomPad + 12 }]}
      entering={reduceMotion ? undefined : FadeInDown.springify().damping(18)}
      exiting={reduceMotion ? undefined : FadeOutDown.duration(durations.base)}
    >
    <PressableScale
      onPress={() => onOpenSession(session)}
      pressedScale={0.98}
      style={styles.bannerInner}
    >
      <View
        style={[
          styles.iconWrap,
          isActive ? styles.iconWrapActive : styles.iconWrapUpcoming,
        ]}
      >
        <Icon
          name={isActive ? "radio-button-on" : "calendar-outline"}
          size={20}
          color={isActive ? c.success : c.warning}
        />
      </View>
      <View style={styles.meta}>
        <Text style={styles.partnerName} numberOfLines={1}>
          {partnerName}
        </Text>
        <Text style={styles.status}>
          {isActive ? t("dashboardHome.lessonInProgress") : t("dashboardHome.scheduledSession")}
        </Text>
      </View>

      <View style={[styles.cta, isActive ? styles.ctaActive : styles.ctaUpcoming]}>
        <Text style={styles.ctaText}>
          {isActive ? t("dashboardHome.joinNow") : timeStr.toUpperCase()}
        </Text>
      </View>
    </PressableScale>
    </Animated.View>
  );
}

