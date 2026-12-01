import React, { useEffect, useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { FullWindowOverlay } from "react-native-screens";
import { useInstantLesson } from "./InstantLessonContext";
import { getS3ImageUrl } from "../../lib/imageUtils";
import { Button, ImageWithSkeleton } from "../../components/ui";
import { InstantLessonDeadlineChip } from "./components/InstantLessonDeadlineChip";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useOverlaySheetStyles } from "../../lib/ui/useOverlaySheetStyles";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";
import { Icon } from "@/components/ui";
import { formatMinor } from "../tips/tipsApi";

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
    acceptError,
  } = useInstantLesson();
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [confirmDecline, setConfirmDecline] = useState(false);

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
    setConfirmDecline(false);
  }, [showModal, trainerIncoming?.lessonId]);

  useEffect(() => {
    if (!confirmDecline) return;
    const id = setTimeout(() => setConfirmDecline(false), 4000);
    return () => clearTimeout(id);
  }, [confirmDecline]);

  if (!trainerIncoming || !showModal) return null;

  const trainee = trainerIncoming.traineeInfo;
  const traineeName = trainee?.fullname || t("instantLesson.traineeDefault");
  const accepted = trainerIncoming.step === "accepted";
  const minutes = trainerIncoming.duration ?? 30;
  const lessonLabel =
    trainerIncoming.lessonType?.trim() || t("instantLesson.lessonLabel", { minutes });

  // Native Alert opens beneath the iOS FullWindowOverlay and silently blocks touches.
  const promptDecline = () => {
    if (accepting) return;
    if (!confirmDecline) {
      setConfirmDecline(true);
      return;
    }
    setConfirmDecline(false);
    declineRequest();
  };

  const onAccept = () => {
    if (accepting) return;
    setAccepting(true);
    void acceptRequest().finally(() => setAccepting(false));
  };

  const content = (
      <View style={[overlay.backdrop, styles.backdropCentered]}>
        <View style={styles.card}>
          {accepted ? (
            <View style={styles.acceptedBody}>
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
            </View>
          ) : (
            <>
              <View style={styles.headerRow}>
                <View style={styles.header}>
                  <Icon name="flash" size={18} color={c.brandNavy} />
                  <Text style={styles.headerTitle} numberOfLines={1}>
                    {t("instantLesson.requestTitle")}
                  </Text>
                </View>
                <Pressable
                  style={styles.headerClose}
                  onPress={minimizeTrainerIncoming}
                  hitSlop={12}
                  disabled={accepting}
                  accessibilityRole="button"
                  accessibilityLabel={t("instantLesson.notNowA11y")}
                >
                  <Icon name="chevron-down" size={22} color={c.textMuted} />
                </Pressable>
              </View>

              <View style={styles.traineeRow}>
                {avatarUrl && !avatarFailed ? (
                  <ImageWithSkeleton
                    uri={avatarUrl}
                    width={56}
                    height={56}
                    borderRadius={28}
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
                <View style={styles.traineeText}>
                  <Text style={styles.traineeName} numberOfLines={1}>
                    {traineeName}
                  </Text>
                  <Text style={styles.subtitle} numberOfLines={2}>
                    {t("instantLesson.wantsLessonWithYou")}
                  </Text>
                </View>
              </View>

              <View style={styles.incomingFacts}>
                <View style={styles.factChip}>
                  <Icon name="time-outline" size={14} color={c.brandNavy} />
                  <Text style={styles.factChipText}>
                    {t("instantLesson.durationChip", { minutes })}
                  </Text>
                </View>
                <View style={styles.factChip}>
                  <Icon name="cash-outline" size={14} color={c.brandNavy} />
                  <Text style={styles.factChipText}>
                    {t("instantLesson.youEarn")}{" "}
                    {trainerIncoming.trainerNetMinor != null &&
                    Number.isFinite(trainerIncoming.trainerNetMinor)
                      ? formatMinor(
                          trainerIncoming.trainerNetMinor,
                          trainerIncoming.currency ?? "USD"
                        )
                      : "—"}
                  </Text>
                </View>
                <InstantLessonDeadlineChip
                  deadlineMs={trainerIncoming.expiresAt}
                  label={t("instantLesson.respondWithin")}
                  variant="urgent"
                />
              </View>

              <View style={styles.btnRow}>
                <Button
                  label={
                    confirmDecline
                      ? t("instantLesson.tapAgainToDecline")
                      : t("instantLesson.decline")
                  }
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
              {acceptError ? (
                <Text style={styles.errorText} accessibilityLiveRegion="polite">
                  {acceptError}
                </Text>
              ) : null}
              <Pressable
                style={styles.notNowBtn}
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
  );

  // iOS can't present a second Modal over an open native-stack modal/sheet; the
  // overlay window sits above every presented controller so requests never drop.
  if (Platform.OS === "ios") {
    return (
      <FullWindowOverlay unstable_accessibilityContainerViewIsModal>
        <View style={StyleSheet.absoluteFill}>{content}</View>
      </FullWindowOverlay>
    );
  }

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={accepted ? minimizeTrainerAccepted : promptDecline}
    >
      {content}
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
        padding: space.md,
      },
      acceptedBody: { alignItems: "center", paddingTop: space.sm },
      closeBtn: { position: "absolute", top: -space.xs, right: -space.xs, padding: 4, zIndex: 1 },
      headerRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: space.sm,
      },
      header: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
      },
      headerClose: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: c.surfaceMuted,
      },
      headerTitle: { ...typography.bodyMdStrong, color: c.brandNavy, flexShrink: 1 },
      traineeRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginTop: space.md,
      },
      traineeText: { flex: 1, minWidth: 0 },
      incomingFacts: {
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: space.xs,
        marginTop: space.md,
      },
      errorText: {
        ...typography.bodySm,
        color: c.danger,
        textAlign: "center",
        marginTop: space.sm,
      },
      notNowBtn: {
        alignSelf: "center",
        marginTop: space.xs,
        paddingVertical: space.sm,
        paddingHorizontal: space.md,
      },
      successBadge: { marginBottom: space.sm },
      title: { ...typography.titleMd, color: c.text, textAlign: "center" },
      sub: {
        ...typography.bodyMd,
        color: c.textMuted,
        textAlign: "center",
        marginTop: space.sm,
        marginBottom: space.md,
        lineHeight: 22,
      },
      avatarRing: { borderWidth: 2, borderColor: c.brandAccent },
      avatarFallback: {
        width: 56,
        height: 56,
        borderRadius: 28,
        backgroundColor: c.surfaceMuted,
        alignItems: "center",
        justifyContent: "center",
      },
      avatarInitial: { ...typography.titleLg, color: c.brandNavy },
      traineeName: { ...typography.titleSm, color: c.text },
      subtitle: { ...typography.bodySm, color: c.textMuted, marginTop: 2 },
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
        ...typography.labelStrong,
        color: c.brandNavy,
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
      factChipText: { ...typography.captionStrong, color: c.brandNavy },
      btnRow: {
        flexDirection: "row",
        gap: space.sm,
        marginTop: space.lg,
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
      joinNowBtnText: { ...typography.bodyMdStrong, color: c.brandTextOn },
      secondaryBtn: {
        marginTop: space.md,
        paddingVertical: space.sm,
        paddingHorizontal: space.md,
      },
      secondaryBtnText: { ...typography.labelStrong, color: c.brandNavy },
    })
  );
}
