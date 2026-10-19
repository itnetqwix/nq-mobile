import React from "react";
import { Alert, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useOverlaySheetStyles } from "../../lib/ui/useOverlaySheetStyles";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";
import {
  INSTANT_ACCEPT_WINDOW_MS,
  INSTANT_JOIN_AFTER_ACCEPT_MS,
} from "../../lib/sessions/instantLessonConstants";
import { InstantLessonDeadlineChip } from "./components/InstantLessonDeadlineChip";
import { useInstantLesson } from "./InstantLessonContext";
import { HomeUserAvatar } from "../dashboard/components/home/HomeUserAvatar";

export function InstantLessonTraineeModal() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const overlay = useOverlaySheetStyles();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { traineeBooking, cancelBooking, clearTraineeBooking, minimizeBooking, joinAcceptedLesson } =
    useInstantLesson();

  const visible = !!traineeBooking && !traineeBooking.minimized;
  if (!traineeBooking || !visible) return null;

  const { step, trainerName } = traineeBooking;
  const minutes = traineeBooking.durationMinutes ?? 30;

  const handleCancel = () => {
    Alert.alert(t("instantLesson.cancelRequestTitle"), t("instantLesson.cancelRequestBody"), [
      { text: t("instantLesson.keepWaiting"), style: "cancel" },
      {
        text: t("instantLesson.cancelLesson"),
        style: "destructive",
        onPress: () => cancelBooking(),
      },
    ]);
  };

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={minimizeBooking}>
      <View
        style={[
          overlay.backdrop,
          styles.backdropCentered,
          { paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.md },
        ]}
      >
        <View style={styles.card}>
          {step === "waiting" && (
            <>
              <Pressable style={styles.closeBtn} onPress={minimizeBooking} hitSlop={12}>
                <Icon name="chevron-down" size={22} color={c.textMuted} />
              </Pressable>
              <Text style={styles.title}>{t("instantLesson.waitingRoomTitle")}</Text>
              <Text style={styles.sub}>{t("instantLesson.waitingForAccept", { name: trainerName })}</Text>
              <View style={styles.waitingCard}>
                <View style={styles.waitingCardRow}>
                  <HomeUserAvatar name={trainerName} size={48} />
                  <View style={styles.waitingCardMeta}>
                    <Text style={styles.waitingCardName} numberOfLines={1}>
                      {trainerName}
                    </Text>
                    <Text style={styles.waitingCardSub}>
                      {t("instantLesson.durationChip", { minutes })}
                    </Text>
                  </View>
                </View>
                <InstantLessonDeadlineChip
                  deadlineMs={traineeBooking.acceptDeadlineAt ?? Date.now() + INSTANT_ACCEPT_WINDOW_MS}
                  label={t("instantLesson.coachHas")}
                  style={styles.waitingDeadline}
                />
              </View>
              <Text style={styles.hint}>{t("instantLesson.minimizeHint")}</Text>
              <View style={styles.waitingActions}>
                <Pressable style={styles.minimizeBtn} onPress={minimizeBooking}>
                  <Icon name="contract-outline" size={16} color={c.brandNavy} />
                  <Text style={styles.minimizeBtnText}>{t("instantLesson.waitInBackground")}</Text>
                </Pressable>
                <Pressable style={styles.secondaryBtn} onPress={handleCancel}>
                  <Text style={styles.secondaryBtnText}>{t("instantLesson.cancelRequest")}</Text>
                </Pressable>
              </View>
            </>
          )}

          {step === "accepted" && (
            <>
              <Pressable style={styles.closeBtn} onPress={minimizeBooking} hitSlop={12}>
                <Icon name="chevron-down" size={22} color={c.textMuted} />
              </Pressable>
              <View style={styles.successBadge}>
                <Icon name="checkmark-circle" size={64} color={c.success} />
              </View>
              <Text style={styles.title}>{t("instantLesson.sessionConfirmed")}</Text>
              <Text style={styles.sub}>{t("instantLesson.trainerReady", { name: trainerName })}</Text>
              <View style={styles.sessionInfoCard}>
                <Text style={styles.sessionInfoTitle}>{t("instantLesson.sessionWindow")}</Text>
                <View style={styles.factRow}>
                  <View style={styles.factChip}>
                    <Icon name="time-outline" size={14} color={c.brandNavy} />
                    <Text style={styles.factChipText}>
                      {t("instantLesson.durationChip", { minutes })}
                    </Text>
                  </View>
                </View>
                <InstantLessonDeadlineChip
                  deadlineMs={traineeBooking.joinDeadlineAt ?? Date.now() + INSTANT_JOIN_AFTER_ACCEPT_MS}
                  label={t("instantLesson.joinWithin")}
                  variant="urgent"
                />
                <Text style={styles.sessionInfoHint}>{t("instantLesson.minimizeAcceptedHint")}</Text>
              </View>
              <Pressable
                style={({ pressed }) => [
                  styles.joinNowBtn,
                  pressed && { opacity: 0.92, transform: [{ scale: 0.99 }] },
                ]}
                onPress={joinAcceptedLesson}
                accessibilityRole="button"
                accessibilityLabel={t("instantLesson.joinNowA11y")}
              >
                <Icon name="videocam" size={18} color={c.brandTextOn} />
                <Text style={styles.joinNowBtnText}>{t("instantLesson.joinNow")}</Text>
              </Pressable>
              <Pressable style={styles.secondaryBtn} onPress={minimizeBooking}>
                <Text style={styles.secondaryBtnText}>{t("instantLesson.joinLater")}</Text>
              </Pressable>
            </>
          )}

          {(step === "declined" || step === "expired") && (
            <>
              <Icon name="close-circle" size={52} color={c.danger} />
              <Text style={styles.title}>
                {step === "declined"
                  ? t("instantLesson.requestDeclined")
                  : traineeBooking.joinDeadlineAt
                    ? t("instantLesson.expertDidNotJoin")
                    : t("instantLesson.requestExpired")}
              </Text>
              <Text style={styles.sub}>
                {step === "declined"
                  ? t("instantLesson.declinedBody")
                  : traineeBooking.joinDeadlineAt
                    ? t("instantLesson.joinExpiredBody")
                    : t("instantLesson.expiredBody")}
              </Text>
              <Pressable style={styles.secondaryBtn} onPress={clearTraineeBooking}>
                <Text style={styles.secondaryBtnText}>{t("common.ok")}</Text>
              </Pressable>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      backdropCentered: {
        justifyContent: "center",
        padding: space.md,
      },
      card: {
        backgroundColor: c.surfaceElevated,
        borderRadius: radii.xl,
        padding: space.lg,
        maxHeight: "88%",
        gap: space.sm,
        alignItems: "center",
      },
      title: { ...typography.titleMd, fontWeight: "800", color: c.text, textAlign: "center" },
      sub: { ...typography.bodyMd, color: c.textMuted, textAlign: "center" },
      hint: { ...typography.caption, color: c.textMuted, textAlign: "center" },
      waitingCard: {
        width: "100%",
        marginTop: space.sm,
        padding: space.md,
        borderRadius: radii.lg,
        backgroundColor: c.surfaceMuted,
        gap: space.sm,
      },
      waitingCardRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
      waitingCardMeta: { flex: 1, minWidth: 0 },
      waitingCardName: { ...typography.titleSm, color: c.text },
      waitingCardSub: { ...typography.bodySm, color: c.textMuted, marginTop: 2 },
      waitingDeadline: {
        width: "100%",
        justifyContent: "space-between",
        paddingVertical: space.sm,
      },
      secondaryBtn: {
        marginTop: space.xs,
        backgroundColor: c.surfaceMuted,
        borderRadius: radii.md,
        paddingVertical: 12,
        alignItems: "center",
        width: "100%",
      },
      secondaryBtnText: { ...typography.button, color: c.textSecondary },
      closeBtn: { position: "absolute", top: space.sm, right: space.sm, padding: 4, zIndex: 1 },
      sessionInfoCard: {
        width: "100%",
        marginTop: space.sm,
        padding: space.md,
        borderRadius: radii.md,
        backgroundColor: c.surfaceMuted,
        gap: space.xs,
        alignItems: "center",
      },
      sessionInfoTitle: {
        ...typography.label,
        color: c.brandNavy,
        fontWeight: "800",
        textTransform: "uppercase",
        letterSpacing: 0.4,
      },
      sessionInfoHint: {
        ...typography.caption,
        color: c.textMuted,
        textAlign: "center",
        lineHeight: 18,
      },
      factRow: {
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: "center",
        gap: space.xs,
      },
      factChip: {
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        maxWidth: "100%",
        backgroundColor: c.surfaceElevated,
        borderRadius: radii.pill,
        paddingHorizontal: 10,
        paddingVertical: 6,
      },
      factChipText: { ...typography.caption, fontWeight: "700", color: c.brandNavy },
      waitingActions: { gap: space.xs, width: "100%" },
      successBadge: {
        alignSelf: "center",
        paddingVertical: space.xs,
      },
      joinNowBtn: {
        marginTop: space.sm,
        backgroundColor: c.brandNavy,
        borderRadius: radii.md,
        paddingVertical: 14,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        width: "100%",
      },
      joinNowBtnText: { ...typography.button, color: c.brandTextOn, fontSize: 16 },
      minimizeBtn: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        backgroundColor: c.brandSubtle,
        borderRadius: radii.md,
        paddingVertical: 12,
      },
      minimizeBtnText: { ...typography.bodyMd, fontWeight: "700", color: c.brandNavy },
    })
  );
}
