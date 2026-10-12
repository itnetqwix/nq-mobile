import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Button, Icon, type IconName } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, typography, useStaticStyles, useThemeColors } from "../../../theme";

type Props = {
  trainerName: string;
  whenSummary: string;
  durationMinutes: number;
  onAddToCalendar: () => void;
  onViewSessions: () => void;
  onDone: () => void;
};

/** Receipt-style confirmation shown inside the booking wizard after the request is sent. */
export function BookingConfirmedView({
  trainerName,
  whenSummary,
  durationMinutes,
  onAddToCalendar,
  onViewSessions,
  onDone,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();

  return (
    <View testID="booking-confirmed" style={styles.root}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.badge}>
          <Icon name="checkmark" size={36} color={c.brandTextOn} />
        </View>
        <Text style={styles.title}>{t("scheduledBooking.requestSentTitle")}</Text>
        <Text style={styles.body}>{t("scheduledBooking.requestSentBody")}</Text>

        <View style={styles.card}>
          <Row icon="person-outline" label={t("scheduledBooking.confirm.coach")} value={trainerName} />
          <View style={styles.divider} />
          <Row icon="calendar-outline" label={t("scheduledBooking.confirm.when")} value={whenSummary} />
          <View style={styles.divider} />
          <Row
            icon="time-outline"
            label={t("scheduledBooking.confirm.duration")}
            value={t("scheduledBooking.confirm.durationValue", { minutes: durationMinutes })}
          />
        </View>
      </ScrollView>

      <View style={styles.actions}>
        <Button
          testID="booking-confirmed-view-sessions"
          label={t("scheduledBooking.viewSessions", { defaultValue: "View my sessions" })}
          onPress={onViewSessions}
        />
        <Button
          testID="booking-confirmed-calendar"
          variant="secondary"
          leftIcon="calendar-outline"
          label={t("scheduledBooking.addToCalendar")}
          onPress={onAddToCalendar}
        />
        <Button testID="booking-confirmed-done" variant="ghost" label={t("scheduledBooking.done")} onPress={onDone} />
      </View>
    </View>
  );

  function Row({ icon, label, value }: { icon: IconName; label: string; value: string }) {
    return (
      <View style={styles.row}>
        <Icon name={icon} size={20} color={c.brandNavy} />
        <View style={{ flex: 1 }}>
          <Text style={styles.rowLabel}>{label}</Text>
          <Text style={styles.rowValue}>{value}</Text>
        </View>
      </View>
    );
  }
}

function useStyles() {
  return useStaticStyles((palette) =>
    StyleSheet.create({
      root: { flex: 1 },
      content: { alignItems: "center", paddingTop: space.xl, paddingHorizontal: space.md, gap: space.md },
      badge: {
        width: 72,
        height: 72,
        borderRadius: 36,
        backgroundColor: palette.success,
        alignItems: "center",
        justifyContent: "center",
      },
      title: { ...typography.titleLg, color: palette.text, textAlign: "center" },
      body: { ...typography.bodySm, color: palette.textMuted, textAlign: "center", lineHeight: 20 },
      card: {
        alignSelf: "stretch",
        marginTop: space.md,
        padding: space.md,
        borderRadius: radii.lg,
        backgroundColor: palette.surfaceElevated,
        borderWidth: 1,
        borderColor: palette.border,
      },
      divider: { height: StyleSheet.hairlineWidth, backgroundColor: palette.border, marginVertical: space.sm },
      row: { flexDirection: "row", alignItems: "center", gap: space.sm },
      rowLabel: { ...typography.caption, color: palette.textMuted },
      rowValue: { ...typography.bodySm, color: palette.text, fontWeight: "700" },
      actions: { gap: space.sm, paddingHorizontal: space.md, paddingTop: space.sm, paddingBottom: space.md },
    })
  );
}
