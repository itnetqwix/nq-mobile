/**
 * Background fallback incoming UI (call-style).
 * When the app is open, InstantLessonTrainerModal is the confirmation card instead.
 */

import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  AppState,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ImageWithSkeleton } from "../../../components/ui";
import { useReduceMotion } from "../../../lib/a11y";
import { getS3ImageUrl } from "../../../lib/imageUtils";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useOverlaySheetStyles } from "../../../lib/ui/useOverlaySheetStyles";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { confirmTrainerDecline } from "../confirmTrainerDecline";
import { useInstantLesson } from "../InstantLessonContext";
import { useNativeIncomingCallUi } from "../useNativeIncomingCallUi";
import { InstantLessonDeadlineChip } from "./InstantLessonDeadlineChip";
import { Icon } from "@/components/ui";

export function InstantLessonIncomingCallOverlay() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const overlay = useOverlaySheetStyles();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const nativeCallUi = useNativeIncomingCallUi();
  const {
    trainerIncoming,
    acceptRequest,
    declineRequest,
    minimizeTrainerIncoming,
  } = useInstantLesson();
  const [accepting, setAccepting] = useState(false);
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  const pulse = useRef(new Animated.Value(1)).current;
  const ring = useRef(new Animated.Value(0)).current;
  const reduceMotion = useReduceMotion();

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      setAppActive(next === "active");
    });
    return () => sub.remove();
  }, []);

  // Foreground uses InstantLessonTrainerModal. This overlay is the background fallback.
  const visible =
    !appActive &&
    !nativeCallUi &&
    !!trainerIncoming &&
    trainerIncoming.step === "incoming" &&
    !trainerIncoming.minimized;

  useEffect(() => {
    if (!visible) setAccepting(false);
  }, [visible]);

  useEffect(() => {
    if (!visible || reduceMotion || accepting) {
      pulse.setValue(1);
      ring.setValue(0);
      return;
    }
    const avatarLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.1, duration: 650, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 650, useNativeDriver: true }),
      ])
    );
    const ringLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(ring, { toValue: 1, duration: 1200, useNativeDriver: true }),
        Animated.timing(ring, { toValue: 0, duration: 0, useNativeDriver: true }),
      ])
    );
    avatarLoop.start();
    ringLoop.start();
    return () => {
      avatarLoop.stop();
      ringLoop.stop();
    };
  }, [visible, pulse, ring, reduceMotion, accepting]);

  if (!visible || !trainerIncoming) return null;

  const trainee = trainerIncoming.traineeInfo;
  const name = trainee?.fullname ?? t("instantLesson.traineeDefault");
  const avatarUrl = getS3ImageUrl(trainee?.profile_picture);

  const promptDecline = () => {
    if (accepting) return;
    confirmTrainerDecline(name, declineRequest);
  };

  const onConfirm = () => {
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
      presentationStyle="overFullScreen"
      onRequestClose={promptDecline}
    >
      <View
        style={[
          overlay.backdrop,
          styles.backdropCentered,
          { paddingTop: insets.top, paddingBottom: insets.bottom },
        ]}
      >
        <View style={styles.card}>
          <View style={styles.header}>
            <Icon name="flash" size={22} color={c.brandAccent} />
            <Text style={styles.headerTitle}>{t("instantLesson.incomingTitle")}</Text>
          </View>

          <View style={styles.avatarStage}>
            <Animated.View
              pointerEvents="none"
              style={[
                styles.ring,
                {
                  opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }),
                  transform: [
                    {
                      scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.55] }),
                    },
                  ],
                },
              ]}
            />
            <Animated.View style={[styles.avatarWrap, { transform: [{ scale: pulse }] }]}>
              {avatarUrl ? (
                <ImageWithSkeleton
                  uri={avatarUrl}
                  width={96}
                  height={96}
                  borderRadius={48}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.avatarFallback}>
                  <Text style={styles.avatarInitial}>{name[0]?.toUpperCase()}</Text>
                </View>
              )}
            </Animated.View>
          </View>

          <Text style={styles.name}>{name}</Text>
          <Text style={styles.sub}>{t("instantLesson.wantsLessonWithYou")}</Text>

          <InstantLessonDeadlineChip
            deadlineMs={trainerIncoming.expiresAt}
            label={t("instantLesson.respondWithin")}
            variant="urgent"
          />

          <Text style={styles.hint}>{t("instantLesson.incomingHint")}</Text>

          <View style={styles.actions}>
            <Pressable
              style={({ pressed }) => [
                styles.declineBtn,
                (pressed || accepting) && styles.pressed,
              ]}
              onPress={promptDecline}
              disabled={accepting}
              accessibilityLabel={t("instantLesson.declineA11y")}
            >
              <Icon name="close" size={36} color={c.brandTextOn} />
              <Text style={styles.actionLabel}>{t("instantLesson.decline")}</Text>
            </Pressable>
            {/* ponytail: no Animated.View scale around Confirm — Android drops Pressable hits under transform. */}
            <Pressable
              style={({ pressed }) => [
                styles.acceptBtn,
                (pressed || accepting) && styles.pressed,
              ]}
              onPress={onConfirm}
              disabled={accepting}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={t("instantLesson.confirmA11y")}
            >
              {accepting ? (
                <ActivityIndicator color={c.brandTextOn} />
              ) : (
                <Icon name="checkmark" size={40} color={c.brandTextOn} />
              )}
              <Text style={styles.actionLabel}>
                {accepting
                  ? t("instantLesson.confirming", { defaultValue: "Confirming…" })
                  : t("instantLesson.confirm")}
              </Text>
            </Pressable>
          </View>

          <Pressable
            style={({ pressed }) => [styles.notNowBtn, pressed && { opacity: 0.85 }]}
            onPress={minimizeTrainerIncoming}
            disabled={accepting}
            accessibilityLabel={t("instantLesson.notNowA11y")}
          >
            <Text style={styles.notNowText}>{t("instantLesson.notNow")}</Text>
          </Pressable>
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
        paddingHorizontal: space.lg,
      },
      card: {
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
      headerTitle: {
        ...typography.titleMd,
        fontWeight: "800",
        color: c.brandNavy,
      },
      avatarWrap: {
        marginBottom: 0,
      },
      avatarStage: {
        width: 140,
        height: 140,
        alignItems: "center",
        justifyContent: "center",
        marginBottom: space.sm,
      },
      ring: {
        position: "absolute",
        width: 96,
        height: 96,
        borderRadius: 48,
        borderWidth: 3,
        borderColor: c.brandAccent,
      },
      avatarFallback: {
        width: 96,
        height: 96,
        borderRadius: 48,
        backgroundColor: c.surfaceMuted,
        alignItems: "center",
        justifyContent: "center",
      },
      avatarInitial: {
        fontSize: 36,
        fontWeight: "700",
        color: c.brandNavy,
      },
      name: {
        ...typography.titleMd,
        fontWeight: "800",
        color: c.text,
      },
      sub: {
        ...typography.bodyMd,
        color: c.textMuted,
        marginTop: 4,
        marginBottom: space.sm,
        textAlign: "center",
      },
      hint: {
        ...typography.caption,
        color: c.textMuted,
        textAlign: "center",
        marginTop: space.sm,
        marginBottom: space.lg,
        lineHeight: 18,
      },
      actions: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: space.xl * 2,
      },
      declineBtn: {
        width: 88,
        minHeight: 88,
        borderRadius: 44,
        backgroundColor: c.danger,
        alignItems: "center",
        justifyContent: "center",
        gap: 2,
        paddingVertical: 8,
      },
      acceptBtn: {
        width: 88,
        minHeight: 88,
        borderRadius: 44,
        backgroundColor: c.success,
        alignItems: "center",
        justifyContent: "center",
        gap: 2,
        paddingVertical: 8,
      },
      actionLabel: {
        ...typography.caption,
        fontWeight: "800",
        color: c.brandTextOn,
        marginTop: 2,
      },
      notNowBtn: {
        marginTop: space.md,
        paddingVertical: space.sm,
        paddingHorizontal: space.md,
      },
      notNowText: {
        ...typography.bodySm,
        fontWeight: "700",
        color: c.brandNavy,
        textDecorationLine: "underline",
      },
      pressed: {
        opacity: 0.88,
        transform: [{ scale: 0.96 }],
      },
    })
  );
}
