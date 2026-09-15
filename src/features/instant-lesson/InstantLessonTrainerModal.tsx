import React, { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useInstantLesson } from "./InstantLessonContext";
import { getS3ImageUrl } from "../../lib/imageUtils";
import { Button, ImageWithSkeleton } from "../../components/ui";
import { InstantLessonDeadlineChip } from "./components/InstantLessonDeadlineChip";
import { confirmTrainerDecline } from "./confirmTrainerDecline";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useOverlaySheetStyles } from "../../lib/ui/useOverlaySheetStyles";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";
import { Icon } from "@/components/ui";

export function InstantLessonTrainerModal() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const overlay = useOverlaySheetStyles();
  const styles = useStyles();
  const {
    trainerIncoming,
    acceptRequest,
    declineRequest,
    joinTrainerLesson,
    minimizeTrainerAccepted,
    minimizeTrainerIncoming,
  } = useInstantLesson();
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [accepting, setAccepting] = useState(false);

  const showModal =
    !!trainerIncoming &&
    !trainerIncoming.minimized &&
    (trainerIncoming.step === "incoming" || trainerIncoming.step === "accepted");

  const avatarUrl = trainerIncoming
    ? getS3ImageUrl(trainerIncoming.traineeInfo?.profile_picture)
    : "";

  useEffect(() => {
    setAvatarFailed(false);
  }, [avatarUrl]);

  useEffect(() => {
    if (!showModal) setAccepting(false);
  }, [showModal]);

  if (!trainerIncoming || !showModal) return null;

  const trainee = trainerIncoming.traineeInfo;
  const traineeName = trainee?.fullname || t("instantLesson.traineeDefault");
  const accepted = trainerIncoming.step === "accepted";
  const minutes = trainerIncoming.duration ?? 30;
  const lessonLabel =
    trainerIncoming.lessonType?.trim() || t("instantLesson.lessonLabel", { minutes });

  const promptDecline = () => {
    if (accepting) return;
    confirmTrainerDecline(traineeName, declineRequest);
  };

  const onAccept = () => {
    if (accepting) return;
    setAccepting(true);
    void acceptRequest().finally(() => setAccepting(false));
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={accepted ? minimizeTrainerAccepted : promptDecline}
    >
      <View style={[overlay.backdrop, styles.backdropCentered]}>
        <View style={styles.card}>
          {accepted ? (
            <>
              <Pressable style={styles.closeBtn} onPress={minimizeTrainerAccepted} hitSlop={12}>
                <Icon name="chevron-down" size={22} color={c.textMuted} />
              </Pressable>
              <View style={styles.successBadge}>
                <Icon name="checkmark-circle" size={64} color={c.success} />
              </View>
              <Text style={styles.title}>{t("instantLesson.sessionConfirmed")}</Text>
              <Text style={styles.sub}>
                {t("instantLesson.trainerWaitingBody", { name: traineeName })}
              </Text>
              <View style={styles.sessionInfoCard}>
                <Text style={styles.sessionInfoTitle}>{t("instantLesson.sessionWindow")}</Text>
                <View style={styles.factRow}>
                  <View style={styles.factChip}>
                    <Icon name="time-outline" size={14} color={c.brandNavy} />
                    <Text style={styles.factChipText}>{lessonLabel}</Text>
                  </View>
                </View>
                <InstantLessonDeadlineChip
                  deadlineMs={trainerIncoming.joinDeadlineAt ?? trainerIncoming.expiresAt}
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
                onPress={joinTrainerLesson}
                accessibilityRole="button"
                accessibilityLabel={t("instantLesson.joinNowA11y")}
              >
                <Icon name="videocam" size={18} color={c.brandTextOn} />
                <Text style={styles.joinNowBtnText}>{t("instantLesson.joinNow")}</Text>
              </Pressable>
              <Pressable style={styles.secondaryBtn} onPress={minimizeTrainerAccepted}>
                <Text style={styles.secondaryBtnText}>{t("instantLesson.joinLater")}</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Pressable
                style={styles.closeBtn}
                onPress={minimizeTrainerIncoming}
                hitSlop={12}
                disabled={accepting}
                accessibilityLabel={t("instantLesson.notNowA11y")}
              >
                <Icon name="chevron-down" size={22} color={c.textMuted} />
              </Pressable>
              <View style={styles.header}>
                <Icon name="flash" size={22} color={c.brandNavy} />
                <Text style={styles.headerTitle}>{t("instantLesson.requestTitle")}</Text>
              </View>

              <View style={styles.avatarWrap}>
                {avatarUrl && !avatarFailed ? (
                  <ImageWithSkeleton
                    uri={avatarUrl}
                    width={72}
                    height={72}
                    borderRadius={36}
                    resizeMode="cover"
                    style={styles.avatarRing}
                    onLoadError={() => setAvatarFailed(true)}
                    accessibilityLabel={`${traineeName} profile photo`}
                  />
                ) : (
                  <View style={styles.avatarFallback}>
                    <Text style={styles.avatarInitial}>{traineeName[0]?.toUpperCase()}</Text>
                  </View>
                )}
              </View>

              <Text style={styles.traineeName}>{traineeName}</Text>
              <Text style={styles.subtitle}>{t("instantLesson.wantsLessonWithYou")}</Text>
              <Text style={styles.incomingBody}>{t("instantLesson.incomingBody")}</Text>

              <View style={styles.sessionInfoCard}>
                <View style={styles.factRow}>
                  <View style={styles.factChip}>
                    <Icon name="time-outline" size={14} color={c.brandNavy} />
                    <Text style={styles.factChipText}>
                      {t("instantLesson.durationChip", { minutes })}
                    </Text>
                  </View>
                  <View style={styles.factChip}>
                    <Icon name="flash" size={14} color={c.brandNavy} />
                    <Text style={styles.factChipText}>{t("instantLesson.title")}</Text>
                  </View>
                </View>
                <InstantLessonDeadlineChip
                  deadlineMs={trainerIncoming.expiresAt}
                  label={t("instantLesson.respondWithin")}
                  variant="urgent"
                />
              </View>

              <View style={styles.btnRow}>
                <Button
                  label={t("instantLesson.decline")}
                  leftIcon="close-circle-outline"
                  variant="danger"
                  onPress={promptDecline}
                  disabled={accepting}
                  size="md"
                  fullWidth={false}
                  style={styles.flex1}
                />
                <Button
                  label={
                    accepting
                      ? t("instantLesson.confirming")
                      : t("instantLesson.accept")
                  }
                  leftIcon={accepting ? undefined : "checkmark-circle-outline"}
                  onPress={onAccept}
                  disabled={accepting}
                  loading={accepting}
                  size="md"
                  fullWidth={false}
                  style={styles.flex1}
                />
              </View>
              <Pressable
                style={styles.secondaryBtn}
                onPress={minimizeTrainerIncoming}
                disabled={accepting}
                accessibilityLabel={t("instantLesson.notNowA11y")}
              >
                <Text style={styles.secondaryBtnText}>{t("instantLesson.notNow")}</Text>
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
        alignItems: "center",
        justifyContent: "center",
        padding: space.lg,
      },
      card: {
        width: "100%",
        maxWidth: 400,
        backgroundColor: c.surfaceElevated,
        borderRadius: radii.lg,
        padding: space.lg,
        alignItems: "center",
      },
      closeBtn: { position: "absolute", top: space.sm, right: space.sm, padding: 4, zIndex: 1 },
      header: {
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        marginBottom: space.md,
      },
      headerTitle: { ...typography.titleSm, color: c.brandNavy, fontWeight: "800" },
      successBadge: { marginBottom: space.sm },
      title: { ...typography.titleMd, fontWeight: "800", color: c.text, textAlign: "center" },
      sub: {
        ...typography.bodyMd,
        color: c.textMuted,
        textAlign: "center",
        marginTop: space.sm,
        marginBottom: space.md,
        lineHeight: 22,
      },
      incomingBody: {
        ...typography.bodySm,
        color: c.textMuted,
        textAlign: "center",
        marginTop: space.xs,
      },
      avatarWrap: { marginBottom: space.sm, position: "relative" },
      avatarRing: { borderWidth: 3, borderColor: c.brandAccent },
      avatarFallback: {
        width: 72,
        height: 72,
        borderRadius: 36,
        backgroundColor: c.surfaceMuted,
        alignItems: "center",
        justifyContent: "center",
      },
      avatarInitial: { fontSize: 28, fontWeight: "700", color: c.brandNavy },
      traineeName: { ...typography.titleMd, fontWeight: "800", color: c.text },
      subtitle: { ...typography.bodyMd, color: c.textMuted, marginTop: 4, textAlign: "center" },
      sessionInfoCard: {
        width: "100%",
        marginTop: space.md,
        padding: space.md,
        borderRadius: radii.md,
        backgroundColor: c.surfaceMuted,
        gap: space.sm,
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
        backgroundColor: c.surfaceElevated,
        borderRadius: radii.pill,
        paddingHorizontal: 10,
        paddingVertical: 6,
      },
      factChipText: { ...typography.caption, fontWeight: "700", color: c.brandNavy },
      btnRow: {
        flexDirection: "row",
        gap: space.sm,
        marginTop: space.md,
        width: "100%",
        alignItems: "stretch",
      },
      flex1: { flex: 1, minWidth: 0 },
      joinNowBtn: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        backgroundColor: c.brandNavy,
        borderRadius: radii.md,
        paddingVertical: 14,
        paddingHorizontal: space.lg,
        width: "100%",
        marginTop: space.sm,
      },
      joinNowBtnText: { ...typography.bodyMd, fontWeight: "800", color: c.brandTextOn },
      secondaryBtn: {
        marginTop: space.md,
        paddingVertical: space.sm,
        paddingHorizontal: space.md,
      },
      secondaryBtnText: { ...typography.bodySm, fontWeight: "700", color: c.brandNavy },
    })
  );
}
