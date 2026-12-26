/**
 * Cards for the Sessions list. Time comes first, then who it's with; a button
 * appears only when there is something to do right now.
 */

import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import React, { useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AppText, Avatar, Button, Icon, ListRow, Pill, Sheet } from "../../../components/ui";
import { AccountType } from "../../../constants/accountType";
import { addSessionToCalendar } from "../../../lib/calendar/addToCalendar";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { getSessionRefundChip } from "../../../lib/payments/paymentStatusLabels";
import { dayRelation, sessionDayKey } from "../../../lib/sessions/sessionDay";
import { sameTimeNextWeekIso } from "../../../lib/sessions/rebook";
import {
  canEnterLesson,
  canPromptEarlySessionEnd,
  formatSessionWhen,
  getInstantAcceptDeadlineMs,
  getInstantJoinDeadlineMs,
  getJoinDisabledReason,
  getOtherParty,
  getSessionEnd,
  getSessionOutcomeI18nKey,
  getSessionStart,
  isInstantLesson,
  isPendingBooking,
  isSessionTerminalForUI,
  normalizeSessionStatus,
  shouldShowRejoin,
  meetingParamsForSession,
} from "../../../lib/sessions/sessionUtils";
import { navigateToBookTrainer } from "../../../navigation/navigationRef";
import type { RootStackParamList } from "../../../navigation/types";
import { layout, radii, space, useThemeColors, useThemedStyles } from "../../../theme";
import { InstantLessonDeadlineChip } from "../../instant-lesson/components/InstantLessonDeadlineChip";
import { InstantLessonSessionActions } from "../../instant-lesson/components/InstantLessonSessionActions";
import { useSessionBooking } from "../SessionBookingContext";
import { SessionEarlyEndActions } from "./SessionEarlyEndActions";

export type SessionStatusTab = "upcoming" | "completed" | "cancelled";

type Translate = (key: string, options?: any) => string;

function startsInLabel(session: any, t: Translate): string {
  const start = getSessionStart(session);
  if (!start) return "";
  const mins = Math.round((start.getTime() - Date.now()) / 60000);
  if (mins <= 0) return t("sessions.startingNow", { defaultValue: "Starting now" });
  if (mins < 60) return t("sessions.startsInMin", { defaultValue: "Starts in {{n}} min", n: mins });
  const h = Math.floor(mins / 60);
  if (h < 24) {
    const m = mins % 60;
    return t("sessions.startsInHours", {
      defaultValue: m ? "Starts in {{h}}h {{m}}m" : "Starts in {{h}}h",
      h,
      m,
    });
  }
  return "";
}

function durationLabel(session: any, t: Translate): string {
  let minutes = Number(session?.duration ?? session?.lesson_duration);
  if (!(minutes > 0)) {
    const start = getSessionStart(session);
    const end = getSessionEnd(session);
    minutes = start && end ? Math.round((end.getTime() - start.getTime()) / 60000) : 0;
  }

  return minutes > 0 ? t("sessions.bookingDetails.durationValue", { minutes }) : "";
}

/** The one lesson that matters next: big time, who, and the action you'd want. */
export function NextUpCard({ session, accountType }: { session: any; accountType: string | null }) {
  const { t } = useAppTranslation();
  const styles = useStyles();
  const c = useThemeColors();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { openSession } = useSessionBooking();
  const other = getOtherParty(session, accountType === AccountType.TRAINER);
  const name = other?.fullname || other?.fullName || t("sessions.unknown");
  const instant = isInstantLesson(session);
  const { dateLabel, timeLabel } = formatSessionWhen(session);
  const dayKey = sessionDayKey(session);
  const relation = dayKey ? dayRelation(dayKey) : "other";
  const day =
    relation === "today" ? t("sessions.today") : relation === "tomorrow" ? t("sessions.tomorrow") : dateLabel;
  const enter = canEnterLesson(session);
  const startsIn = startsInLabel(session, t);
  const lessonId = session._id ?? session.id;

  return (
    <Pressable
      onPress={() => openSession(session)}
      style={({ pressed }) => [styles.hero, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${t("sessions.nextUp", { defaultValue: "Next up" })}: ${name}, ${day}, ${timeLabel}`}
    >
      <View style={styles.spread}>
        <AppText variant="captionStrong" style={styles.heroMuted}>
          {t("sessions.nextUp", { defaultValue: "Next up" })}
        </AppText>
        {startsIn ? (
          <View style={styles.heroBadge}>
            <AppText variant="captionStrong" style={styles.heroText}>
              {startsIn}
            </AppText>
          </View>
        ) : null}
      </View>
      <View>
        <AppText variant="titleLg" style={styles.heroText}>
          {instant ? t("sessions.instantLesson") : timeLabel || day}
        </AppText>
        <AppText variant="bodyMd" style={styles.heroMuted}>
          {[day, durationLabel(session, t)].filter(Boolean).join(" · ")}
        </AppText>
      </View>
      <View style={styles.party}>
        <Avatar user={other} uri={other?.profile_picture} name={name} size="md" />
        <View style={styles.fill}>
          <AppText variant="subtitle" style={styles.heroText} numberOfLines={1}>
            {name}
          </AppText>
          {session.category ? (
            <AppText variant="caption" style={styles.heroMuted} numberOfLines={1}>
              {session.category}
            </AppText>
          ) : null}
        </View>
        <Icon name="chevron-forward" size={18} color={c.brandTextOn} />
      </View>
      {enter ? (
        <Pressable
          onPress={() => {
            if (lessonId) navigation.navigate("Meeting", meetingParamsForSession(session) as never);
          }}
          style={({ pressed }) => [styles.heroJoin, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={t("sessions.joinSession")}
        >
          <Icon name="videocam" size={18} color={c.brandNavy} />
          <AppText variant="labelStrong" style={{ color: c.brandNavy }}>
            {shouldShowRejoin(session) ? t("sessions.rejoinSession", "Rejoin Now") : t("sessions.joinSession")}
          </AppText>
        </Pressable>
      ) : null}
    </Pressable>
  );
}

type SecondaryAction = {
  key: string;
  icon: React.ComponentProps<typeof Icon>["name"];
  title: string;
  destructive?: boolean;
  onPress: () => void;
};

export function SessionCard({
  session,
  accountType,
  activeTab,
  index = 0,
  showDate,
  onSessionActionComplete,
}: {
  session: any;
  accountType: string | null;
  activeTab: SessionStatusTab;
  index?: number;
  /** For cards that aren't under a day heading. */
  showDate?: boolean;
  onSessionActionComplete?: () => void;
}) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const isTrainer = accountType === AccountType.TRAINER;
  const other = getOtherParty(session, isTrainer);
  const name = other?.fullname || other?.fullName || t("sessions.unknown");
  const theirRole = isTrainer ? t("sessions.student") : t("sessions.trainer");
  const instant = isInstantLesson(session);
  const pending = isPendingBooking(session);
  const status = normalizeSessionStatus(session.status);
  const terminal = activeTab === "cancelled" || isSessionTerminalForUI(session);
  const outcomeKey = getSessionOutcomeI18nKey(session);
  const outcomeLabel = outcomeKey ? t(outcomeKey as any) : null;
  const { openSession } = useSessionBooking();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { dateLabel, timeLabel } = formatSessionWhen(session);
  const joinEnabled = !terminal && canEnterLesson(session);
  const showEarlyEnd =
    activeTab === "upcoming" && !terminal && !pending && canPromptEarlySessionEnd(session, isTrainer);
  const acceptDeadlineMs = getInstantAcceptDeadlineMs(session);
  const joinDeadlineMs = getInstantJoinDeadlineMs(session);
  const startMs = getSessionStart(session)?.getTime();
  const traineeCanCancel =
    !isTrainer &&
    !instant &&
    !terminal &&
    (pending || (status === "confirmed" && startMs != null && startMs > Date.now()));
  const refundChip = getSessionRefundChip(session);
  const rebookStartIso =
    !isTrainer && !instant && status === "completed"
      ? sameTimeNextWeekIso(getSessionStart(session)?.toISOString())
      : null;

  const [moreOpen, setMoreOpen] = useState(false);
  /** Menu choice waiting for the sheet to leave the screen (it may open another modal). */
  const chosen = useRef<(() => void) | null>(null);
  const runChosen = () => {
    const run = chosen.current;
    chosen.current = null;
    run?.();
  };

  const secondary: SecondaryAction[] = [];
  if (!terminal && !pending && !joinEnabled && !instant && session.start_time) {
    secondary.push({
      key: "calendar",
      icon: "calendar-outline",
      title: t("sessions.addToCalendar", { defaultValue: "Add to calendar" }),
      onPress: () =>
        void addSessionToCalendar(String(session._id ?? session.id ?? ""), {
          title: t("sessions.calendarTitle", { name, defaultValue: "NetQwix lesson with {{name}}" }),
          startsAt: session.start_time,
          endsAt: session.end_time || undefined,
          description: t("sessions.calendarDetails", {
            defaultValue: "Open NetQwix a few minutes before the start time to join.",
          }),
        }),
    });
  }
  if (traineeCanCancel) {
    secondary.push({
      key: "cancel",
      icon: "close-circle-outline",
      destructive: true,
      title: pending
        ? t("sessions.cancelBookingCta", { defaultValue: "Cancel booking" })
        : t("sessions.cancelConfirmedCta", { defaultValue: "Cancel session" }),
      onPress: () => openSession(session, { intent: "cancel" }),
    });
  }

  /** At most one thing to do, and only when it can be done now. */
  let action: React.ReactNode = null;
  if (!terminal && isTrainer && pending && instant) {
    action = (
      <InstantLessonSessionActions
        session={session}
        layout="row"
        size="md"
        onActionComplete={onSessionActionComplete}
      />
    );
  } else if (!terminal && isTrainer && pending) {
    action = <Button label={t("sessions.reviewAndConfirm")} onPress={() => openSession(session)} />;
  } else if (joinEnabled && (!pending || instant)) {
    action = (
      <Button
        label={shouldShowRejoin(session) ? t("sessions.rejoinSession", "Rejoin Now") : t("sessions.joinSession")}
        leftIcon="videocam"
        onPress={() => {
          const lessonId = session._id ?? session.id;
          if (lessonId) navigation.navigate("Meeting", meetingParamsForSession(session) as never);
        }}
      />
    );
  } else if (rebookStartIso && other?._id) {
    action = (
      <Button
        label={t("sessions.bookSameTimeNextWeek", { defaultValue: "Book same time next week" })}
        variant="secondary"
        onPress={() =>
          navigateToBookTrainer(String(other._id), {
            startIso: rebookStartIso,
            durationMinutes: Number(session.duration ?? session.lesson_duration) || undefined,
          })
        }
      />
    );
  }

  /** One line saying why there's no button yet. */
  let note: string | null = null;
  if (!terminal && !instant && pending && !isTrainer) {
    note = t("sessions.waitingConfirm");
  } else if (!terminal && !pending && !joinEnabled && status === "confirmed" && startMs != null) {
    note = startMs <= Date.now() ? getJoinDisabledReason(session) : null;
  }

  const startsIn = activeTab === "upcoming" && !terminal && !instant ? startsInLabel(session, t) : "";
  const meta = [showDate ? dateLabel : "", durationLabel(session, t), startsIn].filter(Boolean).join(" · ");
  const when = instant ? t("sessions.instantLesson") : timeLabel || dateLabel;
  const accent = joinEnabled
    ? c.brandAccent
    : status === "cancelled"
      ? c.danger
      : terminal || status === "completed"
        ? c.border
        : pending
          ? c.warning
          : c.success;

  return (
    <FadeInView index={index}>
      <View style={styles.card}>
        <View style={[styles.rail, { backgroundColor: accent }]} />
        <View style={styles.cardContent}>
          <View style={styles.cardTop}>
            <Pressable
              style={({ pressed }) => [styles.fill, styles.cardBody, pressed && styles.pressed]}
              onPress={() => openSession(session)}
              accessibilityRole="button"
              accessibilityLabel={[name, showDate ? dateLabel : "", when].filter(Boolean).join(", ")}
            >
              <View style={styles.spread}>
                <View style={styles.fill}>
                  <AppText variant="titleSm">{when}</AppText>
                  {meta ? (
                    <AppText variant="caption" tone="muted">
                      {meta}
                    </AppText>
                  ) : null}
                </View>
                {activeTab === "upcoming" && !terminal ? (
                  <Pill
                    label={t(`sessions.status.${pending ? "booked" : status}`, { defaultValue: status })}
                    tone={pending ? "warning" : status === "confirmed" ? "success" : "info"}
                  />
                ) : null}
              </View>
              <View style={styles.party}>
                <Avatar user={other} uri={other?.profile_picture} name={name} size="md" />
                <View style={styles.fill}>
                  <AppText variant="subtitle" numberOfLines={1}>
                    {name}
                  </AppText>
                  <AppText variant="caption" tone="muted" numberOfLines={1}>
                    {[theirRole, session.category].filter(Boolean).join(" · ")}
                  </AppText>
                </View>
              </View>
            </Pressable>
            {secondary.length > 0 ? (
              <Pressable
                style={({ pressed }) => [styles.more, pressed && styles.pressed]}
                onPress={() => setMoreOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={t("sessions.moreActions", { defaultValue: "More actions" })}
              >
                <Icon name="ellipsis-vertical" size={18} color={c.textMuted} />
              </Pressable>
            ) : null}
          </View>

          {refundChip ? <Pill label={refundChip.label} tone={refundChip.tone} /> : null}
          {outcomeLabel ? (
            <AppText variant="caption" tone="danger">
              {outcomeLabel}
            </AppText>
          ) : null}
          {note ? (
            <AppText variant="caption" tone="muted">
              {note}
            </AppText>
          ) : null}

          {instant && acceptDeadlineMs && pending && !terminal ? (
            <InstantLessonDeadlineChip
              deadlineMs={acceptDeadlineMs}
              label={isTrainer ? t("sessions.respondWithin") : t("sessions.coachHas")}
            />
          ) : null}
          {instant && joinDeadlineMs && !pending && !terminal ? (
            <InstantLessonDeadlineChip
              deadlineMs={joinDeadlineMs}
              label={isTrainer ? t("sessions.traineeMustJoinWithin") : t("sessions.joinWithin")}
            />
          ) : null}

          {showEarlyEnd ? (
            <SessionEarlyEndActions
              session={session}
              isTrainer={isTrainer}
              layout="column"
              size="md"
              onActionComplete={onSessionActionComplete}
            />
          ) : null}
          {action}
        </View>

        <Sheet visible={moreOpen} onClose={() => setMoreOpen(false)} onClosed={runChosen} title={name}>
          {secondary.map((item) => (
            <ListRow
              key={item.key}
              icon={item.icon}
              title={item.title}
              destructive={item.destructive}
              hideChevron
              onPress={() => {
                chosen.current = item.onPress;
                setMoreOpen(false);
              }}
            />
          ))}
        </Sheet>
      </View>
    </FadeInView>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      fill: { flex: 1, minWidth: 0 },
      pressed: { opacity: 0.9 },
      spread: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: space.sm },
      party: { flexDirection: "row", alignItems: "center", gap: space.smd },

      card: {
        flexDirection: "row",
        overflow: "hidden",
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.lg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
      },
      rail: { width: 4 },
      cardContent: { flex: 1, minWidth: 0, padding: space.md, gap: space.sm },
      cardTop: { flexDirection: "row", alignItems: "flex-start" },
      cardBody: { gap: space.smd },
      more: {
        width: layout.minTapTarget,
        height: layout.minTapTarget,
        marginTop: -space.sm,
        marginRight: -space.smd,
        alignItems: "center",
        justifyContent: "center",
      },

      hero: { backgroundColor: palette.brandNavy, borderRadius: radii.xl, padding: space.md, gap: space.md },
      heroText: { color: palette.brandTextOn },
      heroMuted: { color: palette.brandTextOn, opacity: 0.8 },
      heroBadge: {
        paddingHorizontal: space.sm,
        paddingVertical: 4,
        borderRadius: radii.pill,
        backgroundColor: "rgba(255,255,255,0.16)",
      },
      heroJoin: {
        minHeight: 48,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: space.sm,
        borderRadius: radii.pill,
        backgroundColor: palette.brandTextOn,
      },
    })
  );
}
