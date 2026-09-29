import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import {
  Button,
  HelpBubble,
  MorphRefreshHeader,
  SegmentedControl,
  TimeZoneSearchModal,
  TrainerScheduleSkeleton,
} from "../../../components/ui";
import { useMorphRefreshBundle } from "../../../lib/refresh/useMorphRefreshBundle";
import { invalidateTrainerSchedule } from "../../../lib/queryInvalidation";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { useFloatingTabBarBottomInset } from "../../../navigation/useFloatingTabBarBottomInset";
import {
  fetchTrainerSlots,
  postTrainerSlots,
  putProfile,
  type TrainerScheduleDay,
} from "../../home/api/homeApi";
import { queryKeys } from "../../../lib/queryKeys";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { useAuth } from "../../auth/context/AuthContext";
import { FadeInView } from "../../../lib/motion/FadeInView";
import {
  WeeklyAvailabilityPainter,
  type PainterDay,
} from "../components/trainer/WeeklyAvailabilityPainter";
import { SCHEDULE_BOOKING_HORIZON_DAYS } from "../../scheduled-booking/constants";
import { Icon } from "@/components/ui";

/** Same day order/casing as web `weekDays` in `nq-frontend-main/app/common/constants.js`. */
const WEEKDAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

type Slot = { start_time: string; end_time: string };
type DayState = { day: string; slots: Slot[] };

/** Web saves `start_time`/`end_time` in `"h:mm:ss"` (24-hour). Use plain HH:mm:ss strings. */
function toHmsString(hour: number, minute: number): string {
  const hh = String(Math.max(0, Math.min(23, hour)));
  const mm = String(minute).padStart(2, "0");
  return `${hh}:${mm}:00`;
}

function parseHms(s?: string): { hour: number; minute: number } {
  if (!s) return { hour: 9, minute: 0 };
  const [h, m] = s.split(":");
  return { hour: Number(h) || 0, minute: Number(m) || 0 };
}

function fmt12(time?: string): string {
  if (!time) return "—";
  const { hour, minute } = parseHms(time);
  const period = hour >= 12 ? "PM" : "AM";
  const h12 = hour % 12 || 12;
  return `${h12}:${String(minute).padStart(2, "0")} ${period}`;
}

function compare(a: string, b: string): number {
  /** `"h:mm:ss"` strings sort correctly except when hour has 1 vs 2 digits → normalize. */
  const norm = (s: string) => {
    const { hour, minute } = parseHms(s);
    return hour * 60 + minute;
  };
  return norm(a) - norm(b);
}

function buildDefaultDays(): DayState[] {
  return WEEKDAYS.map((day) => ({ day, slots: [] }));
}

function mergeServerWithDefaults(server: TrainerScheduleDay[]): DayState[] {
  const map = new Map<string, Slot[]>();
  for (const d of server) {
    if (typeof d?.day === "string") {
      map.set(d.day.toLowerCase(), Array.isArray(d.slots) ? d.slots : []);
    }
  }
  return WEEKDAYS.map((day) => ({ day, slots: map.get(day) ?? [] }));
}

function hasOverlap(slots: Slot[]): boolean {
  const sorted = [...slots]
    .map((s) => ({ s: parseHms(s.start_time), e: parseHms(s.end_time) }))
    .map((t) => ({
      start: t.s.hour * 60 + t.s.minute,
      end: t.e.hour * 60 + t.e.minute,
    }))
    .sort((a, b) => a.start - b.start);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].start < sorted[i - 1].end) return true;
  }
  return false;
}

function validate(days: DayState[]): string | null {
  for (const d of days) {
    for (const slot of d.slots) {
      if (compare(slot.end_time, slot.start_time) <= 0) {
        return `On ${d.day}, end time must be after start time.`;
      }
    }
    if (hasOverlap(d.slots)) {
      return `On ${d.day}, two time ranges overlap.`;
    }
  }
  return null;
}

/** Full-day grid: every 30 min, 12:00 AM (hour 0) through 11:30 PM; end can also be 11:59 PM. */
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const START_MINUTES = [0, 30];
const END_MINUTES = [0, 30, 59];

function TimePickerModal({
  visible,
  initial,
  title,
  allowEndOfDay = false,
  onCancel,
  onConfirm,
}: {
  visible: boolean;
  initial: string;
  title: string;
  /** When editing end time, include :59 for end-of-day (11:59 PM). */
  allowEndOfDay?: boolean;
  onCancel: () => void;
  onConfirm: (next: string) => void;
}) {
  const { t  } = useAppTranslation();
  const styles = useStyles();
  const init = parseHms(initial);
  const [hour, setHour] = useState(init.hour);
  const [minute, setMinute] = useState(init.minute);
  const minuteOptions = allowEndOfDay ? END_MINUTES : START_MINUTES;

  useEffect(() => {
    if (visible) {
      setHour(init.hour);
      setMinute(init.minute);
    }
    // We intentionally only refresh when modal opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      statusBarTranslucent
      onRequestClose={onCancel}
    >
      <View style={styles.pickerBackdrop}>
        <View style={styles.pickerCard}>
          <Text style={styles.pickerTitle}>{title}</Text>

          <View style={styles.pickerRow}>
            <View style={styles.pickerCol}>
              <Text style={styles.pickerColTitle}>{t("trainerAvailability.pickerHour")}</Text>
              <ScrollView style={styles.pickerScroll} showsVerticalScrollIndicator={false}>
                {HOURS.map((h) => {
                  const on = hour === h;
                  const period = h >= 12 ? "PM" : "AM";
                  const h12 = h % 12 || 12;
                  return (
                    <Pressable
                      key={h}
                      style={[styles.pickerItem, on && styles.pickerItemOn]}
                      onPress={() => setHour(h)}
                    >
                      <Text style={[styles.pickerItemText, on && styles.pickerItemTextOn]}>
                        {h12} {period}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
            <View style={styles.pickerCol}>
              <Text style={styles.pickerColTitle}>{t("trainerAvailability.pickerMinute")}</Text>
              <ScrollView style={styles.pickerScroll} showsVerticalScrollIndicator={false}>
                {minuteOptions.map((m) => {
                  const on = minute === m;
                  return (
                    <Pressable
                      key={m}
                      style={[styles.pickerItem, on && styles.pickerItemOn]}
                      onPress={() => setMinute(m)}
                    >
                      <Text style={[styles.pickerItemText, on && styles.pickerItemTextOn]}>
                        :{String(m).padStart(2, "0")}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          </View>

          <View style={styles.pickerBtnRow}>
            <Pressable style={styles.pickerCancel} onPress={onCancel}>
              <Text style={styles.pickerCancelText}>{t("common.cancel")}</Text>
            </Pressable>
            <Pressable
              style={styles.pickerConfirm}
              onPress={() => onConfirm(toHmsString(hour, minute))}
            >
              <Text style={styles.pickerConfirmText}>{t("common.ok")}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function TrainerScheduleScreen() {
  const { t  } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const queryClient = useQueryClient();
  const { user, accountType, refreshUser, patchUser } = useAuth();
  const bottomPad = useFloatingTabBarBottomInset(space.md);
  const [editMode, setEditMode] = useState<"grid" | "list">("grid");
  const [isPainting, setIsPainting] = useState(false);

  const defaultTz = "America/New_York";
  const [profileTz, setProfileTz] = useState(defaultTz);
  const [tzModalOpen, setTzModalOpen] = useState(false);
  const [tzBusy, setTzBusy] = useState(false);

  useEffect(() => {
    setProfileTz(
      typeof user?.time_zone === "string" && user.time_zone.trim()
        ? (user.time_zone as string).trim()
        : defaultTz
    );
  }, [user?.time_zone]);

  const tzDirty = useMemo(() => {
    const saved =
      typeof user?.time_zone === "string" && user.time_zone.trim()
        ? (user.time_zone as string).trim()
        : defaultTz;
    return profileTz.trim() !== saved;
  }, [user?.time_zone, profileTz]);

  const saveTimezoneOnly = async () => {
    if (accountType !== "Trainer") return;
    setTzBusy(true);
    try {
      const next = profileTz.trim() || defaultTz;
      await putProfile("Trainer", { time_zone: next });
      await refreshUser();
      patchUser({ time_zone: next });
      Alert.alert(
        t("trainerAvailability.timezoneSaved"),
        t("trainerAvailability.timezoneSavedBody")
      );
    } catch (e) {
      Alert.alert(t("trainerAvailability.timezoneError"), getApiErrorMessage(e));
    } finally {
      setTzBusy(false);
    }
  };

  const { data, isLoading, isRefetching, refetch } = useQuery({
    queryKey: queryKeys.trainer.schedule,
    queryFn: fetchTrainerSlots,
    staleTime: 30_000,
  });

  const [days, setDays] = useState<DayState[]>(buildDefaultDays);

  useEffect(() => {
    if (Array.isArray(data)) setDays(mergeServerWithDefaults(data));
  }, [data]);

  const [editing, setEditing] = useState<
    | null
    | {
        dayIdx: number;
        slotIdx: number;
        field: "start_time" | "end_time";
      }
  >(null);

  const dirty = useMemo(() => {
    return JSON.stringify(mergeServerWithDefaults(data ?? [])) !== JSON.stringify(days);
  }, [data, days]);

  const updateSlot = (
    dayIdx: number,
    slotIdx: number,
    field: "start_time" | "end_time",
    value: string
  ) => {
    setDays((prev) =>
      prev.map((d, di) =>
        di !== dayIdx
          ? d
          : {
              ...d,
              slots: d.slots.map((s, si) =>
                si !== slotIdx ? s : { ...s, [field]: value }
              ),
            }
      )
    );
  };

  const addSlot = (dayIdx: number, fullDay = false) => {
    setDays((prev) =>
      prev.map((d, di) =>
        di !== dayIdx
          ? d
          : {
              ...d,
              slots: [
                ...d.slots,
                fullDay
                  ? { start_time: "0:00:00", end_time: "23:59:00" }
                  : { start_time: "9:00:00", end_time: "10:00:00" },
              ],
            }
      )
    );
  };

  const copyDayToAll = (dayIdx: number) => {
    setDays((prev) =>
      prev.map((d) => ({ ...d, slots: prev[dayIdx].slots.map((s) => ({ ...s })) }))
    );
  };

  const removeSlot = (dayIdx: number, slotIdx: number) => {
    setDays((prev) =>
      prev.map((d, di) =>
        di !== dayIdx
          ? d
          : { ...d, slots: d.slots.filter((_, si) => si !== slotIdx) }
      )
    );
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const err = validate(days);
      if (err) throw new Error(err);
      const filtered = days.map((d) => ({
        ...d,
        slots: d.slots.filter((s) => s.start_time && s.end_time),
      }));
      await postTrainerSlots(filtered);
    },
    onSuccess: () => {
      invalidateTrainerSchedule(queryClient);
      queryClient.invalidateQueries({ queryKey: queryKeys.trainer.slots });
      queryClient.invalidateQueries({ queryKey: queryKeys.trainer.availabilityAll });
      queryClient.invalidateQueries({
        predicate: (q) => q.queryKey[0] === "scheduledCheckSlot",
      });
      Alert.alert(
        t("trainerAvailability.savedTitle"),
        t("trainerAvailability.savedBody")
      );
    },
    onError: (err: any) => {
      Alert.alert(
        t("trainerAvailability.saveErrorTitle"),
        err?.message ?? t("common.error")
      );
    },
  });

  const morph = useMorphRefreshBundle(refetch, isRefetching);

  if (isLoading) {
    return <TrainerScheduleSkeleton />;
  }

  return (
    <View style={styles.root}>
      <MorphRefreshHeader {...morph.headerProps} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottomPad }]}
        scrollEnabled={!isPainting}
        onScroll={morph.onMorphScroll}
        scrollEventThrottle={morph.scrollEventThrottle}
        refreshControl={
          <RefreshControl
            refreshing={morph.refreshing}
            onRefresh={morph.onRefreshControl}
            tintColor={c.brandNavy}
          />
        }
      >
        {/* <Text style={styles.lead}>
          Same shape as the website schedule (`POST /trainer/update-slots`). Add as many
          time ranges as you want per day. Tap a time to change it.
        </Text> */}

        <FadeInView>
        <View style={styles.tzCard}>
          <View style={styles.tzTitleRow}>
            <Text style={styles.tzTitle}>{t("trainerAvailability.timezoneTitle")}</Text>
            <HelpBubble
              topic={t("help.slotLength.topic", { defaultValue: "Slot length & timezone" })}
            >
              {t("help.slotLength.body", {
                defaultValue: "Enthusiasts see your weekly slots in their own timezone. Each block is the duration of one bookable session — keep it consistent so bookings don't overlap. Update the timezone if you travel so the slots line up with your local hours.",
              })}
            </HelpBubble>
          </View>
          <Text style={styles.tzHint}>{t("trainerAvailability.timezoneSubtitle")}</Text>
          <Pressable
            onPress={() => setTzModalOpen(true)}
            style={styles.tzChip}
            accessibilityRole="button"
            accessibilityLabel={t("trainerAvailability.timezoneTitle")}
          >
            <Icon name="globe-outline" size={18} color={c.brandNavy} />
            <Text style={styles.tzChipText} numberOfLines={2}>
              {profileTz}
            </Text>
            <Icon name="chevron-down" size={20} color={c.brandNavy} />
          </Pressable>
          {tzDirty ? (
            <Button
              label={t("trainerAvailability.saveTimezone")}
              leftIcon="save-outline"
              loading={tzBusy}
              disabled={tzBusy}
              onPress={() => void saveTimezoneOnly()}
              style={{ marginTop: space.sm }}
            />
          ) : null}
        </View>
        </FadeInView>

        <Text style={styles.lead}>
          {t("trainerAvailability.weeklyLead", {
            defaultValue: "Paint or list your hours for each day. Enthusiasts book inside these windows for the next {{days}} days.",
            days: SCHEDULE_BOOKING_HORIZON_DAYS,
          })}
        </Text>

        <SegmentedControl
          options={[
            { key: "grid", label: t("trainerAvailability.editModeGrid", { defaultValue: "Paint grid" }) },
            { key: "list", label: t("trainerAvailability.editModeList", { defaultValue: "List editor" }) },
          ]}
          value={editMode}
          onChange={setEditMode}
        />

        {editMode === "grid" ? (
          <WeeklyAvailabilityPainter
            initialDays={days as PainterDay[]}
            onChange={(next) => setDays(next as DayState[])}
            onPaintingChange={setIsPainting}
          />
        ) : (
          days.map((d, dayIdx) => (
          <View key={d.day} style={styles.dayCard}>
            <View style={styles.dayHeader}>
              <Text style={styles.dayTitle}>{d.day}</Text>
              <View style={styles.dayHeaderActions}>
                {d.slots.length > 0 ? (
                  <Pressable
                    style={styles.addBtn}
                    onPress={() => copyDayToAll(dayIdx)}
                    accessibilityLabel={t("trainerAvailability.copyToAllA11y")}
                  >
                    <Icon name="copy-outline" size={16} color={c.brandNavy} />
                    <Text style={styles.addBtnText}>{t("trainerAvailability.copyToAll")}</Text>
                  </Pressable>
                ) : null}
                <Pressable style={styles.addBtn} onPress={() => addSlot(dayIdx, true)}>
                  <Icon name="sunny-outline" size={16} color={c.brandNavy} />
                  <Text style={styles.addBtnText}>{t("trainerAvailability.add24h")}</Text>
                </Pressable>
                <Pressable style={styles.addBtn} onPress={() => addSlot(dayIdx)}>
                  <Icon name="add" size={18} color={c.brandNavy} />
                  <Text style={styles.addBtnText}>{t("trainerAvailability.addRange")}</Text>
                </Pressable>
              </View>
            </View>

            {d.slots.length === 0 ? (
              <Text style={styles.dayEmpty}>{t("trainerAvailability.dayEmpty")}</Text>
            ) : (
              d.slots.map((slot, slotIdx) => (
                <View key={slotIdx} style={styles.slotRow}>
                  <Pressable
                    style={styles.timeChip}
                    onPress={() => setEditing({ dayIdx, slotIdx, field: "start_time" })}
                  >
                    <Icon name="time-outline" size={14} color={c.brandNavy} />
                    <Text style={styles.timeChipText}>{fmt12(slot.start_time)}</Text>
                  </Pressable>
                  <Text style={styles.toLabel}>{t("trainerAvailability.toLabel")}</Text>
                  <Pressable
                    style={styles.timeChip}
                    onPress={() => setEditing({ dayIdx, slotIdx, field: "end_time" })}
                  >
                    <Icon name="time-outline" size={14} color={c.brandNavy} />
                    <Text style={styles.timeChipText}>{fmt12(slot.end_time)}</Text>
                  </Pressable>
                  <Pressable
                    style={styles.removeBtn}
                    onPress={() => removeSlot(dayIdx, slotIdx)}
                    hitSlop={8}
                    accessibilityLabel={t("trainerAvailability.removeSlotA11y")}
                  >
                    <Icon name="close-circle" size={20} color={c.danger} />
                  </Pressable>
                </View>
              ))
            )}
          </View>
        ))
        )}

        <Button
          label={dirty ? t("trainerAvailability.saveSchedule") : t("trainerAvailability.upToDate")}
          leftIcon="save-outline"
          loading={saveMutation.isPending}
          disabled={!dirty || saveMutation.isPending}
          onPress={() => saveMutation.mutate()}
          style={{ marginTop: space.sm }}
        />
      </ScrollView>

      {editing && (
        <TimePickerModal
          visible
          title={
            editing.field === "start_time"
              ? t("trainerAvailability.setStartTime")
              : t("trainerAvailability.setEndTime")
          }
          allowEndOfDay={editing.field === "end_time"}
          initial={
            days[editing.dayIdx]?.slots[editing.slotIdx]?.[editing.field] ?? "9:00:00"
          }
          onCancel={() => setEditing(null)}
          onConfirm={(next) => {
            updateSlot(editing.dayIdx, editing.slotIdx, editing.field, next);
            setEditing(null);
          }}
        />
      )}
      <TimeZoneSearchModal
        visible={tzModalOpen}
        selectedId={profileTz}
        onClose={() => setTzModalOpen(false)}
        onConfirm={(iana) => setProfileTz(iana)}
      />
    </View>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: c.surface },
      center: { flex: 1, alignItems: "center", justifyContent: "center" },
      content: { padding: space.md, gap: space.md, paddingBottom: space.xl * 2 },
      lead: { ...typography.bodySm, color: c.textMuted },

      tzCard: {
        backgroundColor: c.surfaceElevated,
        borderRadius: radii.xl,
        padding: space.md,
        borderWidth: 1,
        borderColor: c.border,
        gap: space.sm,
      },
      tzTitle: { ...typography.titleSm, color: c.brandNavy, fontWeight: "800" },
      tzTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
      tzHint: { ...typography.bodySm, color: c.textMuted },
      tzChip: {
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        backgroundColor: c.brandSubtle,
        borderRadius: radii.pill,
        paddingHorizontal: 12,
        paddingVertical: 12,
      },
      tzChipText: { ...typography.bodySm, fontWeight: "600", color: c.brandNavy, flex: 1 },

      dayCard: {
        backgroundColor: c.surfaceElevated,
        borderRadius: radii.xl,
        padding: space.md,
        borderWidth: 1,
        borderColor: c.border,
        gap: 8,
      },
      dayHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
      dayTitle: {
        ...typography.titleSm,
        color: c.brandNavy,
        textTransform: "capitalize",
        fontWeight: "800",
      },
      addBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 4 },
      addBtnText: { ...typography.bodySm, fontWeight: "700", color: c.brandNavy },
      dayEmpty: { ...typography.bodySm, fontStyle: "italic", color: c.textMuted, paddingVertical: 6 },

      slotRow: { flexDirection: "row", alignItems: "center", gap: 8 },
      timeChip: {
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        backgroundColor: c.brandSubtle,
        borderRadius: radii.pill,
        paddingHorizontal: 10,
        paddingVertical: 8,
        flex: 1,
      },
      timeChipText: { ...typography.bodySm, fontWeight: "600", color: c.brandNavy },
      toLabel: { ...typography.caption, color: c.textMuted, paddingHorizontal: 2 },
      removeBtn: { padding: 2 },

      pickerBackdrop: {
        flex: 1,
        backgroundColor: c.overlay,
        alignItems: "center",
        justifyContent: "center",
        padding: space.md,
      },
      pickerCard: {
        backgroundColor: c.surfaceElevated,
        borderRadius: radii.xl,
        padding: space.md,
        width: "100%",
        maxWidth: 360,
        gap: space.sm,
        ...(Platform.OS === "android" ? { elevation: 6 } : null),
      },
      pickerTitle: { ...typography.titleSm, color: c.text, textAlign: "center" },
      pickerRow: { flexDirection: "row", gap: 12 },
      pickerCol: { flex: 1 },
      pickerColTitle: {
        ...typography.caption,
        fontWeight: "700",
        color: c.textMuted,
        textAlign: "center",
        marginBottom: 4,
      },
      pickerScroll: { maxHeight: 280, borderRadius: radii.sm, backgroundColor: c.surface },
      dayHeaderActions: { flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1 },
      pickerItem: { paddingVertical: 10, alignItems: "center" },
      pickerItemOn: { backgroundColor: c.brandAccentSubtle },
      pickerItemText: { ...typography.bodyMd, color: c.text },
      pickerItemTextOn: { color: c.brandNavy, fontWeight: "700" },

      pickerBtnRow: { flexDirection: "row", gap: 12, marginTop: 8 },
      pickerCancel: {
        flex: 1,
        backgroundColor: c.surfaceMuted,
        borderRadius: radii.sm,
        paddingVertical: 12,
        alignItems: "center",
      },
      pickerCancelText: { ...typography.bodyMd, fontWeight: "700", color: c.textSecondary },
      pickerConfirm: {
        flex: 1,
        backgroundColor: c.brandNavy,
        borderRadius: radii.sm,
        paddingVertical: 12,
        alignItems: "center",
      },
      pickerConfirmText: { ...typography.bodyMd, fontWeight: "700", color: c.brandTextOn },
      modeLink: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        alignSelf: "flex-start",
        paddingVertical: space.xs,
      },
      modeLinkText: { ...typography.bodySm, fontWeight: "700", color: c.brandNavy },
      painterHint: { ...typography.caption, color: c.textMuted, marginBottom: 4 },
    })
  );
}
