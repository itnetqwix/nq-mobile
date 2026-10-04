import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState, useRef } from "react";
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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Notifications from "expo-notifications";
import { PendingAuthResumeBridge } from "../../auth/components/PendingAuthResumeBridge";
import { useAuth } from "../../auth/context/AuthContext";
import { AccountType } from "../../../constants/accountType";
import {
  FriendRequestTilesSkeleton,
  ImageWithSkeleton,
  MorphRefreshHeader,
  Skeleton,
  TrainerHomeSkeleton,
} from "../../../components/ui";
import { useCombinedScroll } from "../../../lib/refresh/useCombinedScroll";
import { useMorphRefreshBundle } from "../../../lib/refresh/useMorphRefreshBundle";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { queryKeys } from "../../../lib/queryKeys";
import { getS3ImageUrl } from "../../../lib/imageUtils";
import { resolveShowAsOnline } from "../../../lib/user/resolveShowAsOnline";
import {
  formatTrainerGoOnlineMessage,
  getTrainerBookability,
  trainerGoOnlineChecklist,
} from "../../../lib/trainer/bookability";
import { useWalletBalance } from "../../wallet/hooks/useWalletBalance";
import { useProfilePictureUpload } from "../hooks/useProfilePictureUpload";
import { TabScreenShell } from "../../../lib/layout";
import { useFloatingTabBarBottomInset } from "../../../navigation/useFloatingTabBarBottomInset";
import { useCmsHome } from "../../content/hooks/useCmsHome";
import {
  fetchScheduledMeetings,
  fetchFriendRequests,
  fetchRecentTrainees,
  postAcceptFriendRequest,
  postRejectFriendRequest,
  setOnlineAvailability,
} from "../../home/api/homeApi";
import { useNotifications } from "../../notifications/NotificationContext";
import { NotificationBellButton } from "../../notifications/components/NotificationBellButton";
import { requestPushPermissionForReason } from "../../notifications/pushTokens";
import { useNavigation, type CompositeScreenProps } from "@react-navigation/native";
import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type {
  HomeStackParamList,
  MainTabParamList,
  ShellSurfaceRouteId,
} from "../../../navigation/types";
import type { DashboardRouteId } from "../config/dashboardRoutes";
import {
  DashboardEmptyWelcome,
  HomeSection,
  LockerHub,
  SessionListSection,
  TraineeDiscoverDashboard,
} from "../components/home";
import { TraineePendingRequestsBanner } from "../components/trainee/TraineePendingRequestsBanner";
import { TrainerDashboardHub } from "../components/trainer/TrainerDashboardHub";
import { useTrainerSoftGate } from "../../verification/softGate/TrainerSoftGateContext";
import AIFloatingButton from "../../ai/AIFloatingButton";
import AIAssistantScreen from "../../ai/AIAssistantScreen";
import { useSessionBooking } from "../../sessions/SessionBookingContext";
import {
  getOtherParty,
  isSessionInProgress,
  isWithinBookedLessonWindow,
  shouldShowInDashboardPending,
  shouldShowInDashboardUpcoming,
} from "../../../lib/sessions/sessionUtils";
import { ProfilePhotoRequiredBanner } from "../components/shared/ProfilePhotoRequiredBanner";
import { ReferFriendsBanner } from "../components/shared/ReferFriendsBanner";
import { LiveLessonDashboardBanners } from "../../calling/components/LiveLessonDashboardBanners";
import { TrainerProfileModal } from "../../bookexpert/components/TrainerProfileModal";
import { TraineeProfileModal } from "../../students/components/TraineeProfileModal";
import { useTraineeActions } from "../../students/hooks/useTraineeActions";
import { InstantLessonBookingWizardModal } from "../../instant-lesson/booking-wizard";
import { ScheduledBookingWizardModal } from "../../scheduled-booking/ScheduledBookingWizardModal";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { HomeHeroCarousel } from "../../home/components/HomeHeroCarousel";
import {
  useMarketplaceContentWidth,
  useMarketplaceScrollPadding,
} from "../../home/layout/marketplaceLayout";
import { useHorizontalGutter } from "../../../lib/layout";
import { HomeOffersCarousel } from "../../home/components/HomeOffersCarousel";
import { StickyBottomPromoBar } from "../../home/components/StickyBottomPromoBar";
import { DiscoverHomeChrome } from "../../home/layout/DiscoverHomeChrome";
import { useHomeScrollHandler } from "../../home/hooks/useHomeScrollHandler";
import { Icon, type IconName } from "@/components/ui";

function useDashboardHomeStyles() {
  return useThemedStyles((palette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.surface },
  content: {},

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: space.lg,
    paddingBottom: space.md,
    backgroundColor: palette.surfaceElevated,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.border,
  },
  greeting: { ...typography.titleMd, color: palette.text },
  roleTag: { ...typography.bodySm, color: palette.textMuted, marginTop: 2 },
  avatarOnlineDot: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: palette.success,
    borderWidth: 2,
    borderColor: palette.surfaceElevated,
  },
  avatarOfflineDot: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: palette.danger,
    borderWidth: 2,
    borderColor: palette.surfaceElevated,
  },

  quickRow: {
    flexDirection: "row",
    paddingVertical: space.md,
    gap: space.sm,
    backgroundColor: palette.surfaceElevated,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.border,
    flexWrap: "wrap",
  },
  quickBtn: {
    flex: 1,
    minWidth: 72,
    alignItems: "center",
    paddingVertical: space.md,
    backgroundColor: palette.brandSubtle,
    borderRadius: radii.md,
    gap: space.xs,
  },
  quickBtnPressed: { opacity: 0.8 },
  quickBtnText: { ...typography.label, color: palette.text, textAlign: "center", fontSize: 11 },

  section: { marginTop: space.md, backgroundColor: palette.surfaceElevated, paddingVertical: space.md },
  sectionHeader: {
    ...typography.titleSm,
    color: palette.brandNavy,
    paddingHorizontal: space.md,
    marginBottom: space.sm,
  },
  loadingRow: { alignItems: "center", paddingVertical: space.lg },

  coachName: {
    ...typography.label,
    color: palette.text,
    marginTop: space.xs,
    textAlign: "center",
  },
  coachCat: { ...typography.caption, color: palette.textMuted, textAlign: "center", marginTop: 2 },
  bookBtn: {
    marginTop: space.sm,
    backgroundColor: palette.brandNavy,
    borderRadius: radii.sm,
    paddingHorizontal: space.sm,
    paddingVertical: 5,
  },
  bookBtnPressed: { opacity: 0.75 },
  bookBtnText: { fontSize: 12, color: palette.brandTextOn, fontWeight: "600" },

  recentChip: { alignItems: "center", width: 68 },
  recentName: {
    fontSize: 11,
    color: palette.text,
    marginTop: 4,
    textAlign: "center",
    fontWeight: "500",
  },

  friendName: { ...typography.label, color: palette.text, fontSize: 14 },
  friendActions: { flexDirection: "row", gap: space.sm, marginTop: 6 },
  friendBtn: { borderRadius: radii.sm, paddingHorizontal: space.md, paddingVertical: 5 },
  friendBtnText: { fontSize: 12, color: palette.brandTextOn, fontWeight: "600" },

  avatarFallback: {
    backgroundColor: palette.brandNavy,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitial: { color: palette.brandTextOn, fontWeight: "700" },

}));
}

function Avatar({
  uri,
  name,
  size = 56,
  onlineStatus,
}: {
  uri?: string;
  name?: string;
  size?: number;
  onlineStatus?: "online" | "offline";
}) {
  const { t } = useAppTranslation();
  const styles = useDashboardHomeStyles();
  const [failed, setFailed] = React.useState(false);
  const url = getS3ImageUrl(uri);

  React.useEffect(() => {
    setFailed(false);
  }, [uri]);

  const inner =
    !url || failed ? (
      <View style={[styles.avatarFallback, { width: size, height: size, borderRadius: size / 2 }]}>
        <Text style={[styles.avatarInitial, { fontSize: size * 0.38 }]}>
          {(name ?? "?")[0]?.toUpperCase()}
        </Text>
      </View>
    ) : (
      <ImageWithSkeleton
        uri={url}
        width={size}
        height={size}
        borderRadius={size / 2}
        resizeMode="cover"
        onLoadError={() => setFailed(true)}
        accessibilityLabel={
          name ? t("dashboardHome.photoOf", { name }) : t("dashboardHome.profilePhoto")
        }
      />
    );

  if (!onlineStatus) return inner;

  return (
    <View style={{ width: size, height: size }}>
      {inner}
      <View
        style={
          onlineStatus === "online" ? styles.avatarOnlineDot : styles.avatarOfflineDot
        }
      />
    </View>
  );
}

function SectionHeader({ title }: { title: string }) {
  const styles = useDashboardHomeStyles();
  return <Text style={styles.sectionHeader}>{title}</Text>;
}

/** Native compact friend-request row (replaces the old web-ported tile layout) */
function FriendRequestRow({
  request,
  onAccept,
  onReject,
  isLast,
}: {
  request: any;
  onAccept: (id: string) => void;
  onReject: (id: string) => void;
  isLast?: boolean;
}) {
  const { t } = useAppTranslation();
  const themeColors = useThemeColors();
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      row: {
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        gap: space.sm,
        borderBottomWidth: isLast ? 0 : StyleSheet.hairlineWidth,
        borderBottomColor: palette.border,
      },
      nameWrap: { flex: 1, minWidth: 0 },
      name: { ...typography.label, color: palette.text, fontSize: 14 },
      sport: { ...typography.caption, color: palette.textMuted, marginTop: 1 },
      actions: { flexDirection: "row", gap: space.xs },
      btn: {
        borderRadius: radii.sm,
        paddingHorizontal: space.sm,
        paddingVertical: 5,
        minWidth: 56,
        alignItems: "center",
      },
      btnText: { fontSize: 12, color: palette.brandTextOn, fontWeight: "600" },
    })
  );
  const sender = request?.senderId;
  const name = sender?.fullname || sender?.fullName || t("dashboardHome.userDefault");
  const sport = sender?.sport || sender?.sports?.[0];
  return (
    <View style={styles.row}>
      <Avatar uri={sender?.profile_picture} name={name} size={44} />
      <View style={styles.nameWrap}>
        <Text style={styles.name} numberOfLines={1}>{name}</Text>
        {!!sport && <Text style={styles.sport} numberOfLines={1}>{sport}</Text>}
      </View>
      <View style={styles.actions}>
        <Pressable
          style={[styles.btn, { backgroundColor: themeColors.success }]}
          onPress={() => onAccept(request._id)}
          accessibilityRole="button"
          accessibilityLabel={t("dashboardHome.acceptRequestA11y", { name })}
        >
          <Text style={styles.btnText}>{t("dashboardHome.accept")}</Text>
        </Pressable>
        <Pressable
          style={[styles.btn, { backgroundColor: themeColors.danger }]}
          onPress={() => onReject(request._id)}
          accessibilityRole="button"
          accessibilityLabel={t("dashboardHome.rejectRequestA11y", { name })}
        >
          <Text style={styles.btnText}>{t("dashboardHome.reject")}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function QuickActionButton({
  icon,
  label,
  onPress,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
}) {
  const styles = useDashboardHomeStyles();
  const themeColors = useThemeColors();
  return (
    <Pressable
      style={({ pressed }) => [styles.quickBtn, pressed && styles.quickBtnPressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Icon name={icon} size={26} color={themeColors.brandNavy} />
      <Text style={styles.quickBtnText}>{label}</Text>
    </Pressable>
  );
}

type DashboardHomeProps = CompositeScreenProps<
  NativeStackScreenProps<HomeStackParamList, "DashboardHome">,
  BottomTabScreenProps<MainTabParamList>
>;

export function DashboardHomeScreen(_props: DashboardHomeProps) {
  const navigation = useNavigation<DashboardHomeProps["navigation"]>();
  const { t } = useAppTranslation();
  const themeColors = useThemeColors();
  const styles = useDashboardHomeStyles();
  const [aiOpen, setAiOpen] = useState(false);
  const [profileTrainer, setProfileTrainer] = useState<Record<string, unknown> | null>(null);
  const [profileTrainee, setProfileTrainee] = useState<Record<string, unknown> | null>(null);
  const traineeActions = useTraineeActions();
  const [wizardTrainer, setWizardTrainer] = useState<Record<string, unknown> | null>(null);
  const [scheduleTrainer, setScheduleTrainer] = useState<Record<string, unknown> | null>(null);
  const { user, accountType, patchUser } = useAuth();
  const { pickAndUpload: pickAndUploadProfilePhoto } = useProfilePictureUpload();
  const { unreadCount } = useNotifications();
  const { openSession } = useSessionBooking();
  const queryClient = useQueryClient();
  const isTrainer = accountType === AccountType.TRAINER;
  const showAsOnline = resolveShowAsOnline(user);
  const { data: walletBalance } = useWalletBalance(isTrainer);
  const goOnlineReady = useMemo(
    () =>
      getTrainerBookability(
        user as Record<string, unknown> | null,
        walletBalance == null
          ? undefined
          : { walletPinSet: walletBalance.pinSet === true }
      ),
    [user, walletBalance]
  );
  const goOnlineItems = trainerGoOnlineChecklist(goOnlineReady);
  const canGoOnline =
    goOnlineReady.ok && walletBalance != null && walletBalance.pinSet === true;
  const insets = useSafeAreaInsets();
  // Light side gutter (sm + safe area) — near full-bleed without hugging the edge.
  const edgePad = useHorizontalGutter("sm");
  const marketplaceContentWidth = useMarketplaceContentWidth("sm");
  const isTrainee = accountType === AccountType.TRAINEE;
  const marketplaceScrollBottom = useMarketplaceScrollPadding({
    extra: isTrainee ? 0 : 112,
  });
  const homeScroll = useHomeScrollHandler();
  const { softGate: trainerSoftGate } = useTrainerSoftGate();
  const hasProfilePhoto = !!((user as any)?.profile_picture);
  const openEditProfile = () =>
    navigation.navigate("ShellSurface", { surfaceId: "editProfile" } as any);

  const { data: cmsHome, isLoading: cmsHomeLoading } = useCmsHome(false, {
    enabled: isTrainer,
  });
  const showTrainerHomeSkeleton = isTrainer && cmsHomeLoading && !cmsHome;

  const name =
    (user?.fullname as string) ||
    (user?.fullName as string) ||
    (user?.name as string) ||
    t("dashboardHome.userDefault");

  const handleAvailabilityToggle = useCallback(
    async (next: boolean) => {
      if (next && trainerSoftGate) {
        Alert.alert(
          "Profile under review",
          "You can go online after NetQwix confirms your profile."
        );
        return;
      }
      if (next) {
        const ready = getTrainerBookability(
          user as Record<string, unknown> | null,
          walletBalance == null
            ? undefined
            : { walletPinSet: walletBalance.pinSet === true }
        );
        if (!ready.ok || walletBalance?.pinSet !== true) {
          Alert.alert(
            "Finish setup to go online",
            formatTrainerGoOnlineMessage(ready) ||
              (walletBalance?.pinSet !== true
                ? "Set your wallet PIN in Wallet → Security before going online."
                : "Add your About, hourly rate, and weekly availability first.")
          );
          return;
        }
      }
      const previous = resolveShowAsOnline(user);
      patchUser({ showAsOnline: next });
      if (next && isTrainer) {
        void requestPushPermissionForReason("instant_lesson");
      }
      try {
        const confirmed = await setOnlineAvailability(next);
        patchUser({ showAsOnline: confirmed });
        void queryClient.invalidateQueries({ queryKey: queryKeys.presence.onlineUsers });
        void queryClient.invalidateQueries({ queryKey: queryKeys.chats.conversations });
      } catch (e) {
        patchUser({ showAsOnline: previous });
        throw e;
      }
    },
    [patchUser, queryClient, user, isTrainer, trainerSoftGate, walletBalance]
  );

  const { data: sessions = [], isLoading: loadingSessions } = useQuery({
    queryKey: queryKeys.sessions.upcoming,
    queryFn: () => fetchScheduledMeetings("upcoming"),
    staleTime: 60_000,
  });

  const [sessionListTick, setSessionListTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setSessionListTick((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  const { data: completedSessions = [] } = useQuery({
    queryKey: queryKeys.sessions.completed,
    queryFn: () => fetchScheduledMeetings("completed"),
    staleTime: 120_000,
  });

  const { data: friendRequests = [], isLoading: loadingFriends } = useQuery({
    queryKey: queryKeys.friends.requests,
    queryFn: fetchFriendRequests,
    staleTime: 120_000,
  });

  const { data: recentTrainees = [] } = useQuery({
    queryKey: queryKeys.presence.recentTrainees,
    queryFn: fetchRecentTrainees,
    enabled: isTrainer,
    staleTime: 120_000,
  });

  /** Only true during an explicit pull-to-refresh — not background refetches
   *  (binding to isFetching breaks iOS scrolling / UIRefreshControl). */
  const [pullRefreshing, setPullRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    setPullRefreshing(true);
    try {
      const tasks = [
        queryClient.refetchQueries({ queryKey: queryKeys.sessions.upcoming }),
        queryClient.refetchQueries({ queryKey: queryKeys.friends.requests }),
        queryClient.refetchQueries({ queryKey: queryKeys.locker.myClips }),
        queryClient.refetchQueries({ queryKey: queryKeys.presence.recentTrainees }),
        isTrainee
          ? queryClient.refetchQueries({ queryKey: queryKeys.presence.recentTrainers })
          : Promise.resolve(),
      ];
      if (isTrainee) {
        tasks.push(
          queryClient.refetchQueries({ queryKey: queryKeys.presence.onlineUsers }),
          queryClient.refetchQueries({ queryKey: queryKeys.presence.bookExpertOnline }),
          queryClient.refetchQueries({ queryKey: queryKeys.presence.topRatedExperts }),
          queryClient.refetchQueries({ queryKey: ["trainersDirectory"] }),
          queryClient.refetchQueries({ queryKey: queryKeys.trainee.favorites }),
          queryClient.refetchQueries({ queryKey: queryKeys.content.home(false) }),
        );
      } else {
        tasks.push(
          queryClient.refetchQueries({ queryKey: queryKeys.content.home(false) }),
        );
      }
      if (!isTrainee) {
        tasks.push(
          queryClient.refetchQueries({ queryKey: queryKeys.presence.onlineUsers }),
          queryClient.refetchQueries({ queryKey: queryKeys.wallet.earnings }),
          queryClient.refetchQueries({ queryKey: queryKeys.trainer.slots }),
          queryClient.refetchQueries({ queryKey: queryKeys.trainer.myStats }),
          queryClient.refetchQueries({
            queryKey: queryKeys.ai.reviewAnalysis(String(user?._id ?? "")),
          }),
          queryClient.refetchQueries({ queryKey: queryKeys.trainerRole.recentTraineeClips })
        );
      }
      await Promise.all(tasks);
    } finally {
      setPullRefreshing(false);
    }
  }, [queryClient, isTrainee, user?._id]);

  const morphHome = useMorphRefreshBundle(onRefresh, pullRefreshing);
  const onHomeScroll = useCombinedScroll(morphHome.onMorphScroll, homeScroll.onScroll);

  const openFeature = (id: DashboardRouteId, extra?: Partial<{ bookLessonTrainerId: string }>) => {
    // Some dashboard “features” map directly to bottom tabs for correct tab highlighting.
    if (id === "schedule") {
      try {
        navigation.getParent()?.navigate("Schedule" as never);
        return;
      } catch {
        /* fall through */
      }
    }
    if (id === "upcoming-sessions") {
      try {
        navigation.getParent()?.navigate("Schedule" as never);
        return;
      } catch {
        /* fall through */
      }
    }
    if (id === "chats") {
      try {
        navigation.getParent()?.navigate("Chats" as never);
        return;
      } catch {
        /* fall through */
      }
    }
    if (id === ("capture" as any)) {
      try {
        navigation.getParent()?.navigate("Capture" as never);
        return;
      } catch {
        /* fall through */
      }
    }
    navigation.navigate("DashboardFeature", {
      featureId: id,
      ...extra,
    });
  };

  const openShell = (id: ShellSurfaceRouteId, extra?: any) => {
    navigation.navigate("ShellSurface", { surfaceId: id, ...extra });
  };

  useLayoutEffect(() => {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.wallet.balance,
      queryFn: async () => {
        const { fetchWalletBalance } = await import("../../wallet/walletApi");
        return fetchWalletBalance();
      },
    });
  }, [queryClient]);

  useLayoutEffect(() => {
    if (typeof navigation?.setOptions !== "function") return;
    navigation.setOptions({
      headerRight: () => (
        <View style={{ flexDirection: "row", alignItems: "center", marginRight: 6 }}>
          <Pressable
            onPress={() => openShell("wallet")}
            hitSlop={12}
            style={{ padding: 4 }}
            accessibilityLabel={t("dashboardHome.walletA11y")}
            accessibilityRole="button"
          >
            <Icon name="wallet-outline" size={24} color={themeColors.brandNavy} />
          </Pressable>
          <NotificationBellButton
            onPress={() => openShell("notifications")}
            color={themeColors.brandNavy}
            unreadCount={unreadCount}
            accessibilityLabel={t("dashboardHome.notificationsA11y")}
          />
        </View>
      ),
    });
  }, [navigation, t, themeColors.brandNavy, unreadCount]);

  const handleAccept = useCallback(async (requestId: string) => {
    await postAcceptFriendRequest(requestId);
    queryClient.invalidateQueries({ queryKey: queryKeys.friends.requests });
  }, [queryClient]);

  const handleReject = useCallback(async (requestId: string) => {
    await postRejectFriendRequest(requestId);
    queryClient.invalidateQueries({ queryKey: queryKeys.friends.requests });
  }, [queryClient]);

  const nowSessions = useMemo(
    () => sessions.filter((s: any) => isSessionInProgress(s)),
    // Re-evaluate when the clock crosses start/end (same tick as pending/upcoming).
    [sessions, sessionListTick]
  );
  const pendingSessions = useMemo(
    () => sessions.filter((s: any) => shouldShowInDashboardPending(s)),
    [sessions, sessionListTick]
  );
  const upcomingConfirmed = useMemo(
    () => sessions.filter((s: any) => shouldShowInDashboardUpcoming(s)),
    [sessions, sessionListTick]
  );

  const scheduledNotifsRef = useRef<Set<string>>(new Set());
  const upcomingConfirmedKey = useMemo(() => {
    return upcomingConfirmed.map((s: any) => `${s._id ?? s.id}-${s.booked_date}`).join(",");
  }, [upcomingConfirmed]);

  useEffect(() => {
    upcomingConfirmed.forEach((s: any) => {
      const sid = String(s._id ?? s.id);
      if (scheduledNotifsRef.current.has(sid)) return;

      const bookedTime = new Date(s.booked_date).getTime();
      const diffMs = bookedTime - Date.now();
      const tenMins = 10 * 60 * 1000;

      if (diffMs > 60_000 && diffMs <= 15 * 60 * 1000) {
        scheduledNotifsRef.current.add(sid);
        const partner = getOtherParty(s, isTrainer);
        const partnerName = partner?.fullname || partner?.fullName || t("dashboardHome.coachDefault");
        const notifyLeadTimeMs = Math.max(1000, diffMs - tenMins);

        void Notifications.scheduleNotificationAsync({
          content: {
            title: t("dashboardHome.incomingLessonNotificationTitle", {
              defaultValue: "Upcoming Lesson",
            }),
            body: t("dashboardHome.incomingLessonNotificationBody", { name: partnerName }),
            data: { kind: "meeting", lessonId: sid },
          },
          trigger: { seconds: Math.floor(notifyLeadTimeMs / 1000) } as any,
        });
      }
    });
  }, [upcomingConfirmedKey, isTrainer]);

  const showEmptyDashboard =
    !loadingSessions &&
    nowSessions.length === 0 &&
    pendingSessions.length === 0 &&
    upcomingConfirmed.length === 0;

  const resumeBook = useCallback(
    (trainer: Record<string, unknown>, mode: "instant" | "schedule") => {
      if (mode === "schedule") {
        setScheduleTrainer(trainer);
      } else {
        setWizardTrainer(trainer);
      }
    },
    []
  );

  return (
    <>
      <PendingAuthResumeBridge onResumeBook={isTrainee ? resumeBook : undefined} />
      <InstantLessonBookingWizardModal
        visible={!!wizardTrainer}
        trainer={wizardTrainer}
        onDismiss={() => setWizardTrainer(null)}
      />
      <ScheduledBookingWizardModal
        visible={!!scheduleTrainer}
        trainer={scheduleTrainer}
        onDismiss={() => setScheduleTrainer(null)}
        onBooked={() => openFeature("upcoming-sessions")}
      />
      <TrainerProfileModal
        visible={!!profileTrainer}
        trainer={profileTrainer}
        onDismiss={() => setProfileTrainer(null)}
        onInstant={(t) => setWizardTrainer(t)}
        onSchedule={(t) => setScheduleTrainer(t)}
      />
    {isTrainee ? (
      <TabScreenShell clearFloatingTabBar={false} background={themeColors.surface}>
        <MorphRefreshHeader {...morphHome.headerProps} />
        <TraineeDiscoverDashboard
          name={name}
          accountType={accountType ?? AccountType.TRAINEE}
          profilePicture={(user as any)?.profile_picture}
          user={user as Record<string, unknown> | undefined}
          onSettings={() => openShell("settings")}
          onPressProfilePhoto={() => void pickAndUploadProfilePhoto()}
          onViewTrainer={setProfileTrainer}
          onInstantBook={setWizardTrainer}
          onScheduleBook={setScheduleTrainer}
          onOpenWallet={() => openShell("wallet")}
          onOpenSession={openSession}
          onOpenPendingRequests={() => openFeature("upcoming-sessions")}
          onOpenFriends={() => openFeature("friends")}
          onOpenClips={() => openShell("clips")}
          onQuickBook={() => {
            const tabNav = navigation.getParent();
            if (tabNav) {
              tabNav.navigate("BookNow" as never);
            }
          }}
          leadingContent={
            <LockerHub accountType={accountType} onOpenFeature={openFeature} onOpenSurface={openShell} />
          }
          contentContainerStyle={[edgePad, styles.content]}
          onScroll={onHomeScroll}
          scrollEventThrottle={morphHome.scrollEventThrottle}
          refreshControl={
            <RefreshControl
              refreshing={morphHome.refreshing}
              onRefresh={morphHome.onRefreshControl}
              tintColor={themeColors.brandNavy}
            />
          }
          footer={
            <>
              <LiveLessonDashboardBanners
                activeSessions={nowSessions}
                completedSessions={completedSessions}
                accountType={accountType}
                isTrainer={isTrainer}
              />

              {!hasProfilePhoto && (
                <ProfilePhotoRequiredBanner onAddPhoto={openEditProfile} />
              )}

              {(loadingFriends || friendRequests.length > 0) ? (
                <HomeSection
                  title={t("dashboardHome.recentFriendRequests")}
                  testID="home-friend-requests"
                >
                  {loadingFriends ? (
                    <View style={{ padding: space.md }}>
                      <FriendRequestTilesSkeleton count={2} />
                    </View>
                  ) : (
                    friendRequests.map((req: any, idx: number) => (
                      <FriendRequestRow
                        key={req._id}
                        request={req}
                        onAccept={handleAccept}
                        onReject={handleReject}
                        isLast={idx === friendRequests.length - 1}
                      />
                    ))
                  )}
                </HomeSection>
              ) : null}

              {!isTrainer && pendingSessions.length > 0 ? (
                <TraineePendingRequestsBanner
                  count={pendingSessions.length}
                  onPress={() => openFeature("upcoming-sessions")}
                />
              ) : null}

              {!isTrainer && (loadingSessions || pendingSessions.length > 0) ? (
                <SessionListSection
                  title={t("dashboardHome.pendingSessionRequests")}
                  subtitle={t("dashboardHome.pendingSessionRequestsSub")}
                  sessions={pendingSessions}
                  accountType={accountType}
                  loading={loadingSessions}
                  maxPreview={3}
                  count={pendingSessions.length}
                  seeAllLabel={t("dashboardHome.reviewPendingRequests", { count: pendingSessions.length })}
                  onSeeAll={() => openFeature("upcoming-sessions")}
                  onSessionPress={openSession}
                  testID="home-pending-session-requests"
                />
              ) : null}

              {(loadingSessions || nowSessions.length > 0) && (
                <SessionListSection
                  title={t("dashboardHome.activeSessions")}
                  subtitle={t("dashboardHome.activeSessionsSub")}
                  sessions={nowSessions}
                  accountType={accountType}
                  loading={loadingSessions}
                  maxPreview={5}
                  onSessionPress={openSession}
                  testID="home-active-sessions"
                />
              )}

              <ReferFriendsBanner
                onPressInvite={() =>
                  navigation.navigate("DashboardFeature", {
                    featureId: "friends",
                    friendsTab: "invite",
                  } as any)
                }
              />

              {showEmptyDashboard ? (
                <HomeSection testID="home-empty-sessions-hint" title={t("dashboardHome.upcomingSessions")}>
                  <DashboardEmptyWelcome
                    onBookLesson={() =>
                      (navigation as { navigate: (name: string) => void }).navigate("Schedule")
                    }
                    onOpenClips={() => openShell("clips")}
                  />
                </HomeSection>
              ) : null}

              {isTrainer && upcomingConfirmed.length > 0 && nowSessions.length === 0 && (
                <SessionListSection
                  title={t("dashboardHome.upcomingSessions")}
                  subtitle={t("dashboardHome.upcomingSessionsSub")}
                  sessions={upcomingConfirmed}
                  accountType={accountType}
                  maxPreview={3}
                  seeAllLabel={t("dashboardHome.seeAllSessions", { count: upcomingConfirmed.length })}
                  onSeeAll={() => openFeature("upcoming-sessions")}
                  onSessionPress={openSession}
                  testID="home-upcoming-sessions"
                />
              )}
            </>
          }
        />
      </TabScreenShell>
    ) : (
      <TabScreenShell clearFloatingTabBar={false} background={themeColors.surface}>
        <MorphRefreshHeader {...morphHome.headerProps} />
        <ScrollView
          style={{ flex: 1, backgroundColor: themeColors.background }}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: marketplaceScrollBottom },
          ]}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
          onScroll={onHomeScroll}
          scrollEventThrottle={morphHome.scrollEventThrottle}
          refreshControl={
            <RefreshControl
              refreshing={morphHome.refreshing}
              onRefresh={morphHome.onRefreshControl}
              tintColor={themeColors.brandNavy}
            />
          }
        >
          <DiscoverHomeChrome
            compactTop
            role={AccountType.TRAINER}
            profilePicture={(user as any)?.profile_picture}
            profileName={name}
            user={user as Record<string, unknown> | undefined}
            onPressProfile={() => void pickAndUploadProfilePhoto()}
            onPressReviews={() => openShell("trainerReviews")}
            showSearch={false}
            showAsOnline={showAsOnline}
            onAvailabilityToggle={
              trainerSoftGate ? undefined : handleAvailabilityToggle
            }
            availabilityToggleDisabled={!canGoOnline}
            onPressHourlyRate={() => openShell("editProfile", { focusField: "hourly_rate" })}
          />
          {!trainerSoftGate && !showAsOnline && (!goOnlineReady.ok || walletBalance?.pinSet === false) ? (
            <View
              style={[
                edgePad,
                {
                  marginTop: space.sm,
                  marginBottom: space.sm,
                  borderRadius: radii.md,
                  borderWidth: 1,
                  borderColor: themeColors.warning + "55",
                  backgroundColor: themeColors.warningSubtle,
                  padding: space.sm,
                  gap: 4,
                },
              ]}
            >
              <Text style={[typography.caption, { color: themeColors.text, fontWeight: "700" }]}>
                Finish setup to go online
              </Text>
              <Text
                style={[
                  typography.caption,
                  { color: themeColors.textSecondary, lineHeight: 18 },
                ]}
              >
                Complete these so enthusiasts can find you for instant lessons:
              </Text>
              {goOnlineItems.map((item) => (
                <Text
                  key={item.reason}
                  style={[
                    typography.caption,
                    { color: themeColors.textSecondary, lineHeight: 18 },
                  ]}
                >
                  • {item.label}
                </Text>
              ))}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 6 }}>
                {goOnlineReady.reasons.includes("missing_availability") ? (
                  <Pressable
                    onPress={() => openShell("trainerSchedule")}
                    accessibilityRole="button"
                  >
                    <Text
                      style={[
                        typography.caption,
                        { color: themeColors.primary, fontWeight: "700" },
                      ]}
                    >
                      Open Schedule
                    </Text>
                  </Pressable>
                ) : null}
                {goOnlineReady.reasons.some(
                  (r) => r === "missing_about" || r === "missing_hourly_rate"
                ) ? (
                  <Pressable
                    onPress={() => openShell("editProfile")}
                    accessibilityRole="button"
                  >
                    <Text
                      style={[
                        typography.caption,
                        { color: themeColors.primary, fontWeight: "700" },
                      ]}
                    >
                      Open Settings
                    </Text>
                  </Pressable>
                ) : null}
                {goOnlineReady.reasons.includes("missing_wallet_pin") ? (
                  <Pressable
                    onPress={() =>
                      openShell("wallet", { walletScreen: "WalletSecurity" })
                    }
                    accessibilityRole="button"
                  >
                    <Text
                      style={[
                        typography.caption,
                        { color: themeColors.primary, fontWeight: "700" },
                      ]}
                    >
                      Set wallet PIN
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null}
          <View style={edgePad}>
            {showTrainerHomeSkeleton ? (
              <TrainerHomeSkeleton contentWidth={marketplaceContentWidth} />
            ) : trainerSoftGate ? null : (
              <>
                <HomeHeroCarousel contentWidth={marketplaceContentWidth} />
                <HomeOffersCarousel />
              </>
            )}
            {!hasProfilePhoto && (
              <ProfilePhotoRequiredBanner onAddPhoto={openEditProfile} />
            )}
            {trainerSoftGate ? null : (
              <LiveLessonDashboardBanners
                activeSessions={nowSessions}
                completedSessions={completedSessions}
                accountType={accountType}
                isTrainer={isTrainer}
              />
            )}
            <TrainerDashboardHub
              marketplaceHeader
              name={name}
              accountType={accountType ?? AccountType.TRAINER}
              profilePicture={(user as any)?.profile_picture}
              showAsOnline={showAsOnline}
              user={user as Record<string, unknown> | undefined}
              recentTrainees={recentTrainees}
              friendRequests={friendRequests}
              loadingFriendRequests={loadingFriends}
              onOpenFeature={openFeature}
              onAcceptFriend={handleAccept}
              onRejectFriend={handleReject}
              onSettings={() => openShell("settings")}
              onAvailabilityToggle={handleAvailabilityToggle}
              onOpenSchedule={() => openShell("trainerSchedule")}
              onOpenSessions={() => openFeature("upcoming-sessions")}
              onOpenClips={() => openShell("clips")}
              onOpenStudents={() => openFeature("students")}
              onSelectRecentTrainee={setProfileTrainee}
              onOpenSurface={openShell}
              onOpenReviews={() => openShell("trainerReviews")}
              onSessionPress={openSession}
              onPressInvite={() =>
                navigation.navigate("DashboardFeature", {
                  featureId: "friends",
                  friendsTab: "invite",
                } as any)
              }
            />
          </View>
        </ScrollView>
      </TabScreenShell>
    )}

      {trainerSoftGate ? null : (
        <AIFloatingButton onPress={() => setAiOpen(true)} />
      )}

      <Modal visible={aiOpen} animationType="slide" onRequestClose={() => setAiOpen(false)}>
        <AIAssistantScreen onClose={() => setAiOpen(false)} />
      </Modal>
      {profileTrainee ? (
        <TraineeProfileModal
          visible
          trainee={profileTrainee}
          onDismiss={() => setProfileTrainee(null)}
          onMessage={() => void traineeActions.handleMessage(profileTrainee)}
          onNudge={() => void traineeActions.handleNudge(profileTrainee)}
          messageBusy={traineeActions.messageBusyId === String(profileTrainee._id ?? "")}
          nudgeBusy={traineeActions.nudgeBusyId === String(profileTrainee._id ?? "")}
        />
      ) : null}
      {trainerSoftGate ? null : (
        <LockerLiveLessonBanner
          nowSessions={nowSessions}
          upcomingConfirmed={upcomingConfirmed}
          onOpenSession={openSession}
          isTrainer={isTrainer}
        />
      )}
    </>
  );
}

function LockerLiveLessonBanner({
  nowSessions,
  upcomingConfirmed,
  onOpenSession,
  isTrainer,
}: {
  nowSessions: any[];
  upcomingConfirmed: any[];
  onOpenSession: (session: any) => void;
  isTrainer: boolean;
}) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      banner: {
        position: "absolute",
        bottom: 0,
        left: space.md,
        right: space.md,
        backgroundColor: palette.surfaceElevated,
        borderWidth: 1,
        borderColor: palette.border,
        borderRadius: radii.lg,
        paddingHorizontal: space.md,
        paddingVertical: 12,
        flexDirection: "row",
        alignItems: "center",
        zIndex: 1000,
      },
      iconWrap: {
        width: 38,
        height: 38,
        borderRadius: 19,
        alignItems: "center",
        justifyContent: "center",
        marginRight: 10,
      },
      iconWrapActive: { backgroundColor: palette.successSubtle },
      iconWrapUpcoming: { backgroundColor: palette.warningSubtle },
      meta: { flex: 1 },
      partnerName: { ...typography.label, color: palette.text, fontWeight: "700" },
      status: { ...typography.caption, color: palette.textMuted, marginTop: 2 },
      cta: {
        borderRadius: radii.pill,
        paddingHorizontal: 12,
        paddingVertical: 6,
        alignItems: "center",
        justifyContent: "center",
      },
      ctaActive: { backgroundColor: palette.success },
      ctaUpcoming: { backgroundColor: palette.warning },
      ctaText: { ...typography.caption, color: palette.brandTextOn, fontWeight: "800", fontSize: 11 },
    })
  );
  const bottomPad = useFloatingTabBarBottomInset(space.md);

  // Tick so the banner drops as soon as booked end passes (not after a stale list filter).
  const [clockTick, setClockTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setClockTick((n) => n + 1), 15_000);
    return () => clearInterval(id);
  }, []);

  const activeSession = useMemo(() => {
    void clockTick;
    return nowSessions.find((s) => isWithinBookedLessonWindow(s)) ?? null;
  }, [nowSessions, clockTick]);

  const upcomingSession = useMemo(() => {
    void clockTick;
    return upcomingConfirmed.find((s: any) => {
      const startMs = new Date(s.booked_date).getTime();
      const diff = startMs - Date.now();
      return Number.isFinite(startMs) && diff > 0 && diff <= 15 * 60 * 1000;
    });
  }, [upcomingConfirmed, clockTick]);

  const session = activeSession || upcomingSession;
  if (!session) return null;

  const partner = getOtherParty(session, isTrainer);
  const partnerName = partner?.fullname || partner?.fullName || t("dashboardHome.coachDefault");
  const isActive = !!activeSession;

  let timeStr = "";
  if (!isActive && upcomingSession) {
    const diffMs = new Date(upcomingSession.booked_date).getTime() - Date.now();
    const diffMins = Math.max(1, Math.round(diffMs / 60000));
    timeStr = t("dashboardHome.startsInMins", { count: diffMins });
  } else {
    timeStr = t("dashboardHome.lessonActiveNow");
  }

  return (
    <Pressable
      onPress={() => onOpenSession(session)}
      style={({ pressed }) => [
        styles.banner,
        { bottom: bottomPad + 12 },
        pressed && { opacity: 0.95, transform: [{ scale: 0.98 }] },
      ]}
    >
      <View
        style={[
          styles.iconWrap,
          isActive ? styles.iconWrapActive : styles.iconWrapUpcoming,
        ]}
      >
        <Icon
          name={isActive ? "radio-button-on" : "calendar-outline"}
          size={20}
          color={isActive ? c.success : c.warning}
        />
      </View>
      <View style={styles.meta}>
        <Text style={styles.partnerName} numberOfLines={1}>
          {partnerName}
        </Text>
        <Text style={styles.status}>
          {isActive ? t("dashboardHome.lessonInProgress") : t("dashboardHome.scheduledSession")}
        </Text>
      </View>

      <View style={[styles.cta, isActive ? styles.ctaActive : styles.ctaUpcoming]}>
        <Text style={styles.ctaText}>
          {isActive ? t("dashboardHome.joinNow") : timeStr.toUpperCase()}
        </Text>
      </View>
    </Pressable>
  );
}

