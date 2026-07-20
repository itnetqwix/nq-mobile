/**
 * Full-screen incoming instant lesson UI (call-style accept / decline).
 * Accept confirms the session; joining happens in-app under the join timer.
 */

import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useRef } from "react";
import {
  Animated,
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
  const pulse = useRef(new Animated.Value(1)).current;
  const ring = useRef(new Animated.Value(0)).current;
  const acceptScale = useRef(new Animated.Value(1)).current;
  const reduceMotion = useReduceMotion();

  const visible =
    !nativeCallUi &&
    !!trainerIncoming &&
    trainerIncoming.step === "incoming" &&
    !trainerIncoming.minimized;

  useEffect(() => {
    if (!visible || reduceMotion) {
      pulse.setValue(1);
      ring.setValue(0);
      acceptScale.setValue(1);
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
    const acceptLoop = Animated.loop(
      Animated.sequence([
        Animated.spring(acceptScale, { toValue: 1.08, friction: 4, tension: 120, useNativeDriver: true }),
        Animated.spring(acceptScale, { toValue: 1, friction: 5, tension: 140, useNativeDriver: true }),
        Animated.delay(400),
      ])
    );
    avatarLoop.start();
    ringLoop.start();
    acceptLoop.start();
    return () => {
      avatarLoop.stop();
      ringLoop.stop();
      acceptLoop.stop();
    };
  }, [visible, pulse, ring, acceptScale, reduceMotion]);

  if (!visible || !trainerIncoming) return null;

  const trainee = trainerIncoming.traineeInfo;
  const name = trainee?.fullname ?? t("instantLesson.traineeDefault");
  const avatarUrl = getS3ImageUrl(trainee?.profile_picture);

  const promptDecline = () => {
    confirmTrainerDecline(name, declineRequest);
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
            <Ionicons name="flash" size={22} color={c.brandAccent} />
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
              style={({ pressed }) => [styles.declineBtn, pressed && styles.pressed]}
              onPress={promptDecline}
              accessibilityLabel={t("instantLesson.declineA11y")}
            >
              <Ionicons name="close" size={36} color={c.brandTextOn} />
              <Text style={styles.actionLabel}>{t("instantLesson.decline")}</Text>
            </Pressable>
            <Animated.View style={{ transform: [{ scale: acceptScale }] }}>
              <Pressable
                style={({ pressed }) => [styles.acceptBtn, pressed && styles.pressed]}
                onPress={acceptRequest}
                accessibilityLabel={t("instantLesson.confirmA11y")}
              >
                <Ionicons name="checkmark" size={40} color={c.brandTextOn} />
                <Text style={styles.actionLabel}>{t("instantLesson.confirm")}</Text>
              </Pressable>
            </Animated.View>
          </View>

          <Pressable
            style={({ pressed }) => [styles.notNowBtn, pressed && { opacity: 0.85 }]}
            onPress={minimizeTrainerIncoming}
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
