import { useQuery } from "@tanstack/react-query";
import { DateTime } from "luxon";
import React, { useMemo, useState } from "react";
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { pageSheetPaddingTop } from "../../../lib/ui/useOverlaySheetStyles";
import { useAuth } from "../../auth/context/AuthContext";
import { resolveTraineeTimeZone } from "../../../lib/user/resolveTraineeTimeZone";
import { queryKeys } from "../../../lib/queryKeys";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { fetchDayAvailability } from "../../scheduled-booking/scheduledBookingApi";
import { ScheduleStepDateTime } from "../../scheduled-booking/steps/ScheduleStepDateTime";
import { buildStartCandidates, toHHmm, windowsFromApiSlots } from "../../scheduled-booking/timeSlotUtils";
import { buildOccupiedSlotChips } from "../../scheduled-booking/daySlotChips";
import { requestReschedule } from "../../home/api/homeApi";
import { getRescheduleInfo, sessionDurationMinutes } from "../../../lib/sessions/reschedule";

type Props = {
  visible: boolean;
  session: any;
  otherName: string;
  currentWhen: string;
  onClose: () => void;
  onDone: () => void;
};

export function RescheduleSessionSheet({ visible, session, otherName, currentWhen, onClose, onDone }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const traineeTz = resolveTraineeTimeZone(user as Record<string, unknown> | undefined);
  const trainerId = String(session?.trainer_id ?? session?.trainer_info?._id ?? "");
  const duration = sessionDurationMinutes(session) ?? 30;
  const isRequest = getRescheduleInfo(session)?.mode === "request";

  const [selectedDate, setSelectedDate] = useState(() => DateTime.now().setZone(traineeTz).toISODate()!);
  const [selectedStartIso, setSelectedStartIso] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const bookedDateIso = selectedDate.split("T")[0]!;

  const sessionId = String(session?._id ?? session?.id ?? "");
  const currentStartMs = useMemo(() => {
    const dt = session?.start_time ? DateTime.fromISO(String(session.start_time)) : null;
    return dt?.isValid ? dt.toMillis() : null;
  }, [session?.start_time]);

  const dayQ = useQuery({
    queryKey: [...queryKeys.scheduled.checkSlot(trainerId, bookedDateIso, traineeTz), "exclude", sessionId],
    queryFn: () =>
      fetchDayAvailability({ trainerId, bookedDateIso, traineeTimeZone: traineeTz, excludeSessionId: sessionId || undefined }),
    enabled: visible && !!trainerId,
    staleTime: 30_000,
  });

  // Own slot is excluded server-side, so overlapping starts are offered; only the exact current start is not.
  const startCandidates = useMemo(
    () =>
      buildStartCandidates(windowsFromApiSlots(dayQ.data?.availableSlots ?? [], bookedDateIso, traineeTz), duration, 15, {
        now: DateTime.now().setZone(traineeTz),
      }).filter((d) => d.toMillis() !== currentStartMs),
    [dayQ.data?.availableSlots, bookedDateIso, traineeTz, duration, currentStartMs]
  );
  const occupiedChips = useMemo(() => {
    const chips = buildOccupiedSlotChips(
      dayQ.data?.daySlots ?? [],
      bookedDateIso,
      traineeTz,
      startCandidates.map((d) => d.toMillis())
    );
    if (currentStartMs == null) return chips;
    const current = DateTime.fromMillis(currentStartMs).setZone(traineeTz);
    if (current.toISODate() !== bookedDateIso || chips.some((c) => c.dt.toMillis() === currentStartMs)) return chips;
    return [...chips, { kind: "yours" as const, dt: current }].sort(
      (a, b) => a.dt.toMillis() - b.dt.toMillis()
    );
  }, [dayQ.data?.daySlots, bookedDateIso, traineeTz, startCandidates, currentStartMs]);

  const submit = async () => {
    if (!selectedStartIso || submitting) return;
    const start = DateTime.fromISO(selectedStartIso, { zone: traineeTz });
    setSubmitting(true);
    try {
      const res = await requestReschedule(String(session?._id ?? session?.id), {
        booked_date: start.toISODate()!,
        session_start_time: toHHmm(start),
        session_end_time: toHHmm(start.plus({ minutes: duration })),
        time_zone: traineeTz,
      });
      Alert.alert(
        t("sessions.reschedule.sentTitle"),
        res?.mode === "request"
          ? t("sessions.reschedule.sentRequestBody", { name: otherName })
          : t("sessions.reschedule.sentPendingBody", { name: otherName })
      );
      onDone();
      onClose();
    } catch (e: unknown) {
      Alert.alert(t("sessions.reschedule.failedTitle"), getApiErrorMessage(e, t("sessions.reschedule.failed")));
      void dayQ.refetch();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.shell, { paddingTop: pageSheetPaddingTop(insets) }]}>
        <View style={styles.header}>
          <Text style={styles.title}>{t("sessions.reschedule.title")}</Text>
          <Pressable
            onPress={onClose}
            hitSlop={12}
            style={styles.close}
            accessibilityRole="button"
            accessibilityLabel={t("sessions.actionModal.close")}
          >
            <Icon name="close" size={22} color={c.textMuted} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.infoCard}>
            <Text style={styles.infoTitle}>{t("sessions.reschedule.current", { when: currentWhen })}</Text>
            <Text style={styles.infoBody}>
              {isRequest
                ? t("sessions.reschedule.requestExplainer", { name: otherName })
                : t("sessions.reschedule.pendingExplainer", { name: otherName })}
            </Text>
          </View>
          <ScheduleStepDateTime
            trainerId={trainerId}
            trainerName={otherName}
            traineeTz={traineeTz}
            trainerTimezone={dayQ.data?.trainerTimezone ?? null}
            selectedDate={selectedDate}
            onSelectDate={(iso) => {
              setSelectedDate(iso);
              setSelectedStartIso(null);
            }}
            durationMinutes={duration}
            onDurationChange={() => {}}
            availableDurations={[duration]}
            startCandidates={startCandidates}
            occupiedChips={occupiedChips}
            selectedStartIso={selectedStartIso}
            onSelectStart={setSelectedStartIso}
            loading={dayQ.isLoading}
            errorMessage={dayQ.isError ? t("scheduledBooking.availabilityLoadError") : dayQ.data?.message}
            onNext={() => void submit()}
            stepTransitioning={submitting}
            continueLabel={isRequest ? t("sessions.reschedule.sendRequest") : t("sessions.reschedule.moveBooking")}
          />
        </ScrollView>
      </View>
    </Modal>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      shell: { flex: 1, backgroundColor: palette.surface },
      header: {
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: space.lg,
        paddingBottom: space.sm,
      },
      title: { ...typography.titleSm, fontWeight: "700", color: palette.text, flex: 1 },
      close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
      scroll: { paddingHorizontal: space.md, paddingBottom: space.xl, gap: space.md },
      infoCard: {
        padding: space.md,
        borderRadius: 12,
        backgroundColor: palette.surfaceMuted,
        borderWidth: 1,
        borderColor: palette.border,
        gap: 4,
      },
      infoTitle: { ...typography.label, fontWeight: "700", color: palette.text },
      infoBody: { ...typography.bodySm, color: palette.textMuted, lineHeight: 20 },
    })
  );
}
