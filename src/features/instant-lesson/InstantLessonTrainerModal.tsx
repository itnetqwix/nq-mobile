import React, { useEffect, useRef, useState } from "react";
import { Animated, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useInstantLesson } from "./InstantLessonContext";
import { getS3ImageUrl } from "../../lib/imageUtils";
import { Button, ImageWithSkeleton } from "../../components/ui";
import { InstantLessonDeadlineChip } from "./components/InstantLessonDeadlineChip";
import { useAppTranslation } from "../../i18n/useAppTranslation";
import { useOverlaySheetStyles } from "../../lib/ui/useOverlaySheetStyles";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";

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
  } = useInstantLesson();
  const [avatarFailed, setAvatarFailed] = useState(false);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const pulseRef = useRef<Animated.CompositeAnimation | null>(null);

  const showModal =
    !!trainerIncoming &&
    trainerIncoming.step === "accepted" &&
    !trainerIncoming.minimized;

  const avatarUrl = trainerIncoming
    ? getS3ImageUrl(trainerIncoming.traineeInfo?.profile_picture)
    : "";

  useEffect(() => {
    setAvatarFailed(false);
  }, [avatarUrl]);

  useEffect(() => {
    if (!showModal) {
      pulseRef.current?.stop();
      return;
    }

    pulseRef.current = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.08, duration: 600, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
      ])
    );
    pulseRef.current.start();

    return () => {
      pulseRef.current?.stop();
    };
  }, [showModal, pulseAnim]);

  if (!trainerIncoming || !showModal) return null;

  const trainee = trainerIncoming.traineeInfo;
  const traineeName = trainee?.fullname || t("instantLesson.traineeDefault");
  const accepted = trainerIncoming.step === "accepted";

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent>
      <View style={[overlay.backdrop, styles.backdropCentered]}>
        <View style={styles.card}>
          {accepted ? (
            <>
              <View style={styles.successBadge}>
                <Ionicons name="checkmark-circle" size={64} color={c.success} />
              </View>
              <Text style={styles.title}>{t("instantLesson.sessionConfirmed")}</Text>
              <Text style={styles.sub}>
                {t("instantLesson.trainerWaitingBody", { name: traineeName })}
              </Text>
              <InstantLessonDeadlineChip
                deadlineMs={
                  trainerIncoming.joinDeadlineAt ?? trainerIncoming.expiresAt
                }
                label={t("instantLesson.joinWithin")}
                variant="urgent"
              />
              <Pressable
                style={({ pressed }) => [
                  styles.joinNowBtn,
                  pressed && { opacity: 0.92, transform: [{ scale: 0.99 }] },
                ]}
                onPress={joinTrainerLesson}
                accessibilityRole="button"
                accessibilityLabel={t("instantLesson.joinNowA11y")}
              >
                <Ionicons name="videocam" size={18} color={c.brandTextOn} />
                <Text style={styles.joinNowBtnText}>{t("instantLesson.joinNow")}</Text>
              </Pressable>
              <Pressable style={styles.secondaryBtn} onPress={minimizeTrainerAccepted}>
                <Text style={styles.secondaryBtnText}>{t("instantLesson.joinLater")}</Text>
              </Pressable>
            </>
          ) : (
            <>
              <View style={styles.header}>
                <Ionicons name="flash" size={22} color={c.brandNavy} />
                <Text style={styles.headerTitle}>{t("instantLesson.requestTitle")}</Text>
              </View>

              <Animated.View style={[styles.avatarWrap, { transform: [{ scale: pulseAnim }] }]}>
                {avatarUrl && !avatarFailed ? (
                  <ImageWithSkeleton
                    uri={avatarUrl}
                    width={88}
                    height={88}
                    borderRadius={44}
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
                <View style={styles.onlineDot} />
              </Animated.View>

              <Text style={styles.traineeName}>{traineeName}</Text>
              <Text style={styles.subtitle}>{t("instantLesson.wantsLessonWithYou")}</Text>

              <InstantLessonDeadlineChip
                deadlineMs={trainerIncoming.expiresAt}
                label={t("instantLesson.respondWithin")}
              />

              <View style={styles.btnRow}>
                <Button
                  label={t("instantLesson.decline")}
                  leftIcon="close-circle-outline"
                  variant="danger"
                  onPress={declineRequest}
                  size="md"
                  style={styles.flex1}
                />
                <Button
                  label={t("instantLesson.accept")}
                  leftIcon="checkmark-circle-outline"
                  onPress={acceptRequest}
                  size="md"
                  style={styles.flex1}
                />
              </View>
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
      bold: { fontWeight: "700" },
      avatarWrap: { marginBottom: space.sm, position: "relative" },
      avatarRing: { borderWidth: 3, borderColor: c.brandAccent },
      avatarFallback: {
        width: 88,
        height: 88,
        borderRadius: 44,
        backgroundColor: c.surfaceMuted,
        alignItems: "center",
        justifyContent: "center",
      },
      avatarInitial: { fontSize: 32, fontWeight: "700", color: c.brandNavy },
      onlineDot: {
        position: "absolute",
        right: 4,
        bottom: 4,
        width: 14,
        height: 14,
        borderRadius: 7,
        backgroundColor: c.success,
        borderWidth: 2,
        borderColor: c.surfaceElevated,
      },
      traineeName: { ...typography.titleMd, fontWeight: "800", color: c.text },
      subtitle: { ...typography.bodyMd, color: c.textMuted, marginTop: 4, marginBottom: space.sm },
      btnRow: { flexDirection: "row", gap: space.sm, marginTop: space.md, width: "100%" },
      flex1: { flex: 1 },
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
