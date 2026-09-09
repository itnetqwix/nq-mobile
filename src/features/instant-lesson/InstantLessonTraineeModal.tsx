import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../../lib/queryKeys";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MorphRefreshHeader } from "../../components/ui";
import { useMorphRefreshBundle } from "../../lib/refresh/useMorphRefreshBundle";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useOverlaySheetStyles } from "../../lib/ui/useOverlaySheetStyles";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";
import type { RootStackParamList } from "../../navigation/types";
import { useInstantLesson } from "./InstantLessonContext";
import {
  addTraineeClipsToBookedSession,
  fetchMyClipsGrouped,
  flattenGroupedClips,
} from "./instantLessonClipsApi";
import { LockerClipTile } from "./components/LockerClipTile";
import { InstantLessonDeadlineChip } from "./components/InstantLessonDeadlineChip";
import { Icon } from "@/components/ui";
import {
  INSTANT_ACCEPT_WINDOW_MS,
  INSTANT_JOIN_AFTER_ACCEPT_MS,
} from "../../lib/sessions/instantLessonConstants";

const MAX_CLIPS = 2;

export function InstantLessonTraineeModal() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const overlay = useOverlaySheetStyles();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const queryClient = useQueryClient();
  const {
    traineeBooking,
    cancelBooking,
    clearTraineeBooking,
    minimizeBooking,
    joinAcceptedLesson,
  } = useInstantLesson();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const visible = !!traineeBooking && !traineeBooking.minimized;
  const lessonId = traineeBooking?.lessonId ?? "";

  const openUploadsShell = () => {
    navigation.navigate(
      "Main",
      {
        screen: "Tabs",
        params: {
          screen: "Home",
          params: {
            screen: "ShellSurface",
            params: { surfaceId: "clips" },
          },
        },
      } as never
    );
  };

  const {
    data: clipGroups = [],
    isLoading: clipsLoading,
    isRefetching: clipsRefetching,
    refetch: refetchClips,
  } = useQuery({
    queryKey: queryKeys.instant.lessonClips(lessonId),
    queryFn: fetchMyClipsGrouped,
    enabled: visible && !!lessonId,
    staleTime: 30_000,
  });

  const flatClips = useMemo(() => flattenGroupedClips(clipGroups), [clipGroups]);
  const morphClips = useMorphRefreshBundle(() => void refetchClips(), clipsRefetching);

  React.useEffect(() => {
    if (!visible) setSelectedIds([]);
  }, [visible, lessonId]);

  const toggleClip = useCallback((id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_CLIPS) {
        Alert.alert(
          t("instantLesson.limitReachedTitle"),
          t("instantLesson.limitReachedBody", { count: MAX_CLIPS })
        );
        return prev;
      }
      return [...prev, id];
    });
  }, [t]);

  const attachMutation = useMutation({
    mutationFn: async () => {
      if (!lessonId || selectedIds.length === 0) return;
      await addTraineeClipsToBookedSession(lessonId, selectedIds);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.sessions.all });
      // Silent attach — no "videos linked" confirmation (web-only friction).
    },
    onError: (err: any) => {
      Alert.alert(
        t("instantLesson.attachClipsFailedTitle"),
        err?.response?.data?.message ?? err?.message ?? t("instantLesson.tryAgain")
      );
    },
  });

  const handleCancel = () => {
    Alert.alert(
      t("instantLesson.cancelRequestTitle"),
      t("instantLesson.cancelRequestBody"),
      [
        { text: t("instantLesson.keepWaiting"), style: "cancel" },
        {
          text: t("instantLesson.cancelLesson"),
          style: "destructive",
          onPress: () => cancelBooking(),
        },
      ]
    );
  };

  if (!traineeBooking || !visible) return null;

  const { step, trainerName } = traineeBooking;

  const clipPicker =
    step === "waiting" && (
      <View style={styles.clipSection}>
        <Text style={styles.clipSectionTitle}>{t("instantLesson.videosOptional")}</Text>
        <Text style={styles.clipHint}>
          {t("instantLesson.clipsHint", { count: MAX_CLIPS })}
        </Text>
        <Pressable style={styles.uploadLink} onPress={openUploadsShell}>
          <Icon name="cloud-upload-outline" size={18} color={c.sidebarActive} />
          <Text style={styles.uploadLinkText}>{t("instantLesson.uploadManageVideos")}</Text>
        </Pressable>

        {clipsLoading ? (
          <ActivityIndicator color={c.brandNavy} style={{ marginVertical: space.md }} />
        ) : flatClips.length === 0 ? (
          <Text style={styles.emptyClips}>{t("instantLesson.noClipsYet")}</Text>
        ) : (
          <>
            <MorphRefreshHeader {...morphClips.headerProps} />
            <ScrollView
              style={styles.clipList}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              onScroll={morphClips.onMorphScroll}
              scrollEventThrottle={morphClips.scrollEventThrottle}
              refreshControl={
                <RefreshControl
                  refreshing={morphClips.refreshing}
                  onRefresh={morphClips.onRefreshControl}
                  tintColor={c.brandNavy}
                />
              }
            >
              <View style={styles.clipGrid}>
                {flatClips.map((clip, index) => {
                  const id = String(clip._id);
                  const selected = selectedIds.includes(id);
                  const atMax = selectedIds.length >= MAX_CLIPS && !selected;
                  return (
                    <LockerClipTile
                      key={`il-clip-${id}-${index}`}
                      clip={clip}
                      selected={selected}
                      disabled={atMax}
                      onToggle={toggleClip}
                    />
                  );
                })}
              </View>
            </ScrollView>
          </>
        )}

        <Text style={styles.selectedCount}>
          {t("instantLesson.selectedCount", {
            current: selectedIds.length,
            max: MAX_CLIPS,
          })}
        </Text>

        <Pressable
          style={({ pressed }) => [
            styles.attachBtn,
            (selectedIds.length === 0 || attachMutation.isPending) && styles.attachBtnDisabled,
            pressed && selectedIds.length > 0 && { opacity: 0.9 },
          ]}
          disabled={selectedIds.length === 0 || attachMutation.isPending}
          onPress={() => attachMutation.mutate()}
        >
          {attachMutation.isPending ? (
            <ActivityIndicator color={c.brandTextOn} />
          ) : (
            <Text style={styles.attachBtnText}>{t("instantLesson.attachClipsCta")}</Text>
          )}
        </Pressable>
      </View>
    );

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
              <ActivityIndicator size="large" color={c.brandNavy} />
              <Text style={styles.title}>{t("instantLesson.title")}</Text>
              <Text style={styles.sub}>
                {t("instantLesson.waitingForAccept", { name: trainerName })}
              </Text>
              <InstantLessonDeadlineChip
                deadlineMs={
                  traineeBooking.acceptDeadlineAt ??
                  Date.now() + INSTANT_ACCEPT_WINDOW_MS
                }
                label={t("instantLesson.coachHas")}
              />
              <Pressable
                style={[styles.joinNowBtn, styles.joinNowBtnDisabled]}
                disabled
                accessibilityRole="button"
                accessibilityState={{ disabled: true }}
                accessibilityLabel={t("instantLesson.joinNowA11y")}
              >
                <Icon name="videocam" size={18} color={c.brandTextOn} />
                <Text style={styles.joinNowBtnText}>{t("instantLesson.joinNow")}</Text>
              </Pressable>
              <Text style={styles.hint}>{t("instantLesson.minimizeHint")}</Text>
              {clipPicker}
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
              <Text style={styles.sub}>
                {t("instantLesson.trainerReady", { name: trainerName })}
              </Text>
              <View style={styles.sessionInfoCard}>
                <Text style={styles.sessionInfoTitle}>{t("instantLesson.sessionWindow")}</Text>
                <InstantLessonDeadlineChip
                  deadlineMs={
                    traineeBooking.joinDeadlineAt ??
                    Date.now() + INSTANT_JOIN_AFTER_ACCEPT_MS
                  }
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
      },
      title: { ...typography.titleMd, color: c.text, textAlign: "center" },
      sub: { ...typography.bodyMd, color: c.textMuted, textAlign: "center" },
      hint: { ...typography.caption, color: c.textMuted, textAlign: "center" },
      clipSection: {
        marginTop: space.sm,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: c.border,
        paddingTop: space.md,
        gap: space.sm,
      },
      clipSectionTitle: { ...typography.subtitle, color: c.brandNavy },
      clipHint: { ...typography.caption, color: c.textMuted },
      uploadLink: {
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        alignSelf: "flex-start",
        paddingVertical: 6,
      },
      uploadLinkText: { ...typography.bodyMd, fontWeight: "600", color: c.sidebarActive },
      clipList: { maxHeight: 280 },
      clipGrid: {
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: "space-between",
        gap: space.sm,
        paddingBottom: space.xs,
      },
      emptyClips: { ...typography.bodySm, color: c.textMuted, fontStyle: "italic" },
      selectedCount: { ...typography.caption, color: c.textMuted },
      attachBtn: {
        backgroundColor: c.brandNavy,
        borderRadius: radii.md,
        paddingVertical: 12,
        alignItems: "center",
      },
      attachBtnDisabled: { backgroundColor: c.borderStrong },
      attachBtnText: { ...typography.button, color: c.brandTextOn },
      secondaryBtn: {
        marginTop: space.xs,
        backgroundColor: c.surfaceMuted,
        borderRadius: radii.md,
        paddingVertical: 12,
        alignItems: "center",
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
      waitingActions: { gap: space.xs },
      successBadge: {
        alignSelf: "center",
        paddingVertical: space.xs,
      },
      joinNowBtn: {
        marginTop: space.sm,
        backgroundColor: c.success,
        borderRadius: radii.md,
        paddingVertical: 14,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
      },
      joinNowBtnDisabled: { opacity: 0.45 },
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
