import React, { useMemo, useState } from "react";
import { ErrorState } from "@/components/ui/ErrorState";
import { FlashList } from "@shopify/flash-list";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { queryKeys } from "../../../lib/queryKeys";
import { flatListKeyExtractor } from "../../../lib/lists/trainerListUtils";
import { useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  EmptyState,
  MorphRefreshScrollSurface,
  SessionRowSkeleton,
  SkeletonGroup,
} from "../../../components/ui";
import { ProfileAvatar } from "../../../components/ui/ProfileAvatar";
import {
  FLASHLIST_PERF_DEFAULTS,
} from "../../../lib/lists/flatListPerf";
import { FadeInView } from "../../../lib/motion/FadeInView";
import { layout, radii, space, typography, useTheme, useThemeColors, useThemedStyles, themedShadow } from "../../../theme";
import { useHorizontalGutter } from "../../../lib/layout/useHorizontalGutter";
import { fetchRecentTrainees } from "../../home/api/homeApi";
import { useOnlinePresence } from "../../socket/useOnlinePresence";
import { useAuth } from "../../auth/context/AuthContext";
import { AccountType } from "../../../constants/accountType";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { StudentNoteSheet } from "../components/StudentNoteSheet";
import { TraineeProfileModal } from "../components/TraineeProfileModal";
import { useTraineeActions } from "../hooks/useTraineeActions";
import { Icon } from "@/components/ui";
import { useBlockedIdSet } from "../../safety/blockContact";

type Student = Record<string, unknown>;

function studentName(student: Student, fallback: string): string {
  return String(student.fullname ?? student.fullName ?? fallback);
}

function StudentCard({
  student,
  online,
  onPressProfile,
  onMessage,
  onNudge,
  onNote,
  messageBusy,
  nudgeBusy,
}: {
  student: Student;
  online: boolean;
  onPressProfile: () => void;
  onMessage: () => void;
  onNudge: () => void;
  onNote: () => void;
  messageBusy: boolean;
  nudgeBusy: boolean;
}) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const { scheme } = useTheme();
  const styles = useStudentsScreenStyles();
  const name = studentName(student, t("trainees.studentDefault"));
  const email = String(student.email ?? "");
  const joined = student.createdAt
    ? new Date(String(student.createdAt)).toLocaleDateString()
    : "";

  return (
    <Pressable
      onPress={onPressProfile}
      style={({ pressed }) => [
        styles.card,
        themedShadow("sm", scheme === "dark"),
        pressed && styles.cardPressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={t("trainees.viewProfileA11y", {
        name,
        defaultValue: "View {{name}} profile",
      })}
    >
      <View style={styles.cardTop}>
        <ProfileAvatar
          user={student}
          name={name}
          size={56}
          onlineStatus={online ? "online" : undefined}
        />
        <View style={styles.cardInfo}>
          <Text style={styles.studentName} numberOfLines={1}>
            {name}
          </Text>
          {online ? (
            <View style={styles.onlineRow}>
              <View style={styles.onlineDot} />
              <Text style={styles.onlineText}>
                {t("trainees.onlineNow", { defaultValue: "Online now" })}
              </Text>
            </View>
          ) : !!email ? (
            <Text style={styles.studentEmail} numberOfLines={1}>
              {email}
            </Text>
          ) : null}
          {!!joined && (
            <View style={styles.metaRow}>
              <Icon name="calendar-outline" size={12} color={c.textMuted} />
              <Text style={styles.metaText}>{t("trainees.joined", { date: joined })}</Text>
            </View>
          )}
        </View>
        <Icon name="chevron-forward" size={18} color={c.textMuted} />
      </View>

      <View style={styles.actions}>
        <Pressable
          style={({ pressed }) => [styles.actionBtn, pressed && styles.actionPressed]}
          onPress={onMessage}
          disabled={messageBusy}
          accessibilityRole="button"
          accessibilityLabel={t("trainees.messageA11y", { name, defaultValue: "Message {{name}}" })}
        >
          {messageBusy ? (
            <ActivityIndicator size="small" color={c.brandNavy} />
          ) : (
            <>
              <Icon name="chatbubble-outline" size={15} color={c.brandNavy} />
              <Text style={styles.actionText}>{t("trainees.message", { defaultValue: "Message" })}</Text>
            </>
          )}
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.actionBtn, styles.actionBtnPrimary, pressed && styles.actionPressed]}
          onPress={onNudge}
          disabled={nudgeBusy}
          accessibilityRole="button"
          accessibilityLabel={t("trainees.nudgeA11y", { name, defaultValue: "Nudge {{name}} to book" })}
        >
          {nudgeBusy ? (
            <ActivityIndicator size="small" color={c.brandTextOn} />
          ) : (
            <>
              <Icon name="paper-plane-outline" size={15} color={c.brandTextOn} />
              <Text style={[styles.actionText, styles.actionTextPrimary]}>
                {t("trainees.nudgeBook", { defaultValue: "Nudge" })}
              </Text>
            </>
          )}
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.actionBtnIcon, pressed && styles.actionPressed]}
          onPress={onNote}
          accessibilityRole="button"
          accessibilityLabel={t("trainees.noteA11y", { name, defaultValue: "Private note for {{name}}" })}
        >
          <Icon name="bookmark-outline" size={17} color={c.brandNavy} />
        </Pressable>
      </View>
    </Pressable>
  );
}

export function StudentsScreen() {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const gutter = useHorizontalGutter("md");
  const styles = useStudentsScreenStyles();
  const { accountType } = useAuth();
  const { isOnline } = useOnlinePresence();
  const isTrainer = accountType === AccountType.TRAINER;
  const { handleMessage, handleNudge, messageBusyId, nudgeBusyId } = useTraineeActions();
  const [noteTarget, setNoteTarget] = useState<{ id: string; name: string } | null>(null);
  const [profileTarget, setProfileTarget] = useState<Student | null>(null);
  const [query, setQuery] = useState("");

  const listPad = useMemo(
    () => ({
      ...gutter,
      paddingTop: space.md,
      paddingBottom: space.xl + insets.bottom,
    }),
    [gutter, insets.bottom]
  );

  const { data: students = [], isLoading, isError, isRefetching, refetch } = useQuery({
    queryKey: queryKeys.presence.recentTrainees,
    queryFn: fetchRecentTrainees,
    enabled: isTrainer,
    staleTime: 120_000,
  });

  const blockedIds = useBlockedIdSet();
  const visibleStudents = useMemo(() => {
    const q = query.trim().toLowerCase();
    const fallback = t("trainees.studentDefault");
    return (students as Student[])
      .filter((s) => {
        if (blockedIds.has(String(s._id ?? ""))) return false;
        if (!q) return true;
        return (
          studentName(s, fallback).toLowerCase().includes(q) ||
          String(s.email ?? "").toLowerCase().includes(q)
        );
      })
      .map((s) => ({ student: s, online: isOnline(String(s._id ?? "")) || !!s.is_online }))
      .sort(
        (a, b) =>
          Number(b.online) - Number(a.online) ||
          studentName(a.student, fallback).localeCompare(studentName(b.student, fallback))
      );
  }, [students, query, isOnline, t, blockedIds]);

  const onlineCount = visibleStudents.filter((row) => row.online).length;

  if (!isTrainer) {
    return (
      <View style={listPad}>
        <EmptyState
          icon="lock-closed-outline"
          title={t("trainees.notAvailableTitle")}
          description={t("trainees.notAvailableDescription")}
        />
      </View>
    );
  }

  if (isError && students.length === 0) {
    return <ErrorState onRetry={() => void refetch()} />;
  }

  if (isLoading) {
    return (
      <View style={listPad}>
        <SkeletonGroup count={4} renderRow={() => <SessionRowSkeleton />} />
      </View>
    );
  }

  const listHeader =
    students.length > 0 ? (
      <View style={styles.header}>
        <View style={styles.searchBox}>
          <Icon name="search-outline" size={18} color={c.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t("trainees.searchPlaceholder", { defaultValue: "Search enthusiasts" })}
            placeholderTextColor={c.textMuted}
            style={styles.searchInput}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            accessibilityLabel={t("trainees.searchPlaceholder", { defaultValue: "Search enthusiasts" })}
          />
          {query ? (
            <Pressable
              onPress={() => setQuery("")}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={t("common.clear", { defaultValue: "Clear" })}
            >
              <Icon name="close-circle" size={18} color={c.textMuted} />
            </Pressable>
          ) : null}
        </View>
        <View style={styles.summaryRow}>
          <Text style={styles.summaryText}>
            {t("trainees.count", {
              count: visibleStudents.length,
              defaultValue: "{{count}} enthusiasts",
            })}
          </Text>
          {onlineCount > 0 ? (
            <View style={styles.onlinePill}>
              <View style={styles.onlineDot} />
              <Text style={styles.onlineText}>
                {t("trainees.onlineCount", { count: onlineCount, defaultValue: "{{count}} online" })}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    ) : null;

  return (
    <>
      <MorphRefreshScrollSurface onRefresh={refetch} externalRefreshing={isRefetching} tintColor={c.brandNavy}>
        {({ refreshControl, onScroll, scrollEventThrottle }) => (
      <FlashList
        data={visibleStudents}
        keyExtractor={(row, index) => flatListKeyExtractor(row.student, index)}
        ListHeaderComponent={listHeader}
        ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
        renderItem={({ item, index }) => {
          const { student, online } = item;
          const id = String(student._id ?? "");
          const name = studentName(student, t("trainees.studentDefault"));
          return (
            <FadeInView index={index} direction="scale">
              <StudentCard
                student={student}
                online={online}
                onPressProfile={() => setProfileTarget(student)}
                onMessage={() => void handleMessage(student)}
                onNudge={() => void handleNudge(student)}
                onNote={() => setNoteTarget({ id, name })}
                messageBusy={messageBusyId === id}
                nudgeBusy={nudgeBusyId === id}
              />
            </FadeInView>
          );
        }}
        contentContainerStyle={listPad}
        refreshControl={refreshControl}
        onScroll={onScroll}
        scrollEventThrottle={scrollEventThrottle}
        keyboardShouldPersistTaps="handled"
        {...FLASHLIST_PERF_DEFAULTS}
        ListEmptyComponent={
          students.length > 0 ? (
            <EmptyState
              icon="search-outline"
              title={t("trainees.noMatchesTitle", { defaultValue: "No matches" })}
              description={t("trainees.noMatchesBody", {
                defaultValue: "Try a different name or email.",
              })}
              actionLabel={t("common.clear", { defaultValue: "Clear" })}
              onAction={() => setQuery("")}
            />
          ) : (
            <EmptyState
              icon="people-outline"
              title={t("trainees.emptyTitle")}
              description={t("trainees.emptyDescription")}
            />
          )
        }
      />
        )}
      </MorphRefreshScrollSurface>
      {noteTarget ? (
        <StudentNoteSheet
          visible
          traineeId={noteTarget.id}
          traineeName={noteTarget.name}
          onClose={() => setNoteTarget(null)}
        />
      ) : null}
      {profileTarget ? (
        <TraineeProfileModal
          visible
          trainee={profileTarget}
          onDismiss={() => setProfileTarget(null)}
          onMessage={() => {
            void handleMessage(profileTarget);
          }}
          onNudge={() => {
            void handleNudge(profileTarget);
          }}
          messageBusy={messageBusyId === String(profileTarget._id ?? "")}
          nudgeBusy={nudgeBusyId === String(profileTarget._id ?? "")}
        />
      ) : null}
    </>
  );
}

function useStudentsScreenStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      header: { marginBottom: space.md, gap: space.sm },
      searchBox: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.xs,
        minHeight: layout.minTapTarget,
        paddingHorizontal: space.md,
        borderRadius: radii.pill,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.surfaceElevated,
      },
      searchInput: {
        flex: 1,
        ...typography.bodyMd,
        color: palette.text,
        paddingVertical: space.xs,
      },
      summaryRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
      },
      summaryText: { ...typography.labelStrong, color: palette.textSecondary },
      onlinePill: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: space.sm,
        paddingVertical: 4,
        borderRadius: radii.pill,
        backgroundColor: palette.surfaceMuted,
      },
      card: {
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.lg,
        padding: space.md,
        borderWidth: 1,
        borderColor: palette.border,
      },
      cardPressed: { opacity: 0.92 },
      cardTop: { flexDirection: "row", alignItems: "center", gap: space.md },
      cardInfo: { flex: 1, minWidth: 0 },
      studentName: { ...typography.subtitle, color: palette.text },
      studentEmail: { ...typography.bodySm, color: palette.textMuted, marginTop: 2 },
      onlineRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
      onlineDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: palette.success },
      onlineText: { ...typography.captionStrong, color: palette.success },
      metaRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
      metaText: { ...typography.caption, color: palette.textMuted },
      actions: {
        flexDirection: "row",
        gap: space.sm,
        marginTop: space.md,
        paddingTop: space.sm,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: palette.border,
      },
      actionBtn: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        minHeight: layout.minTapTarget,
        borderRadius: radii.md,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.surface,
      },
      actionBtnPrimary: {
        backgroundColor: palette.brandNavy,
        borderColor: palette.brandNavy,
      },
      actionBtnIcon: {
        width: layout.minTapTarget,
        minHeight: layout.minTapTarget,
        borderRadius: radii.md,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.surface,
        justifyContent: "center",
        alignItems: "center",
      },
      actionPressed: { opacity: 0.85 },
      actionText: { ...typography.labelStrong, color: palette.brandNavy },
      actionTextPrimary: { color: palette.brandTextOn },
    })
  );
}
