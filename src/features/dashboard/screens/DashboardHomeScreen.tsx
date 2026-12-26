import { LockerTourTrigger } from "../../onboarding/tour";
import { showResult } from "../../../lib/ui/resultPopup";
import { confirmReject } from "../../../lib/ui/confirmReject";
import { notify } from "../../../lib/ui/notify";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState, useRef } from "react";
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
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
  MorphRefreshHeader,
  TrainerHomeSkeleton,
} from "../../../components/ui";
import { useCombinedScroll } from "../../../lib/refresh/useCombinedScroll";
import { useMorphRefreshBundle } from "../../../lib/refresh/useMorphRefreshBundle";
import { radii, space, typography, useThemeColors } from "../../../theme";
import { queryKeys } from "../../../lib/queryKeys";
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
  HomeSection,
  LockerHub,
  SessionListSection,
  TraineeDiscoverDashboard,
} from "../components/home";
import { FriendRequestRow } from "../components/home/FriendRequestRow";
import { LockerLiveLessonBanner } from "../components/home/LockerLiveLessonBanner";
import { TrainerDashboardHub } from "../components/trainer/TrainerDashboardHub";
import { useTrainerSoftGate } from "../../verification/softGate/TrainerSoftGateContext";
import { GracePeriodBanner } from "../../verification/components/GracePeriodBanner";
import { PendingDeletionNotice } from "../../account-lifecycle/components/PendingDeletionNotice";
import { useSessionBooking } from "../../sessions/SessionBookingContext";
import {
  getOtherParty,
  isSessionInProgress,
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
import { Icon } from "@/components/ui";
import { KeyboardLiftView } from "../../../components/ui/KeyboardLiftView";

type DashboardHomeProps = CompositeScreenProps<
  NativeStackScreenProps<HomeStackParamList, "DashboardHome">,
  BottomTabScreenProps<MainTabParamList>
>;

export function DashboardHomeScreen(_props: NativeStackScreenProps<HomeStackParamList, "DashboardHome">) {
  const navigation = useNavigation<DashboardHomeProps["navigation"]>();
  const { t } = useAppTranslation();
  const themeColors = useThemeColors();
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
          ? { requireAvailability: false }
          : {
              walletPinSet: walletBalance.pinSet === true,
              requireAvailability: false,
            }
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
    // The trainer page has no sticky promo bar; just clear the Zizzy button.
    stickyPromo: isTrainee,
    extra: isTrainee ? 0 : space.xxl,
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
        return false;
      }
      if (next) {
        const ready = getTrainerBookability(
          user as Record<string, unknown> | null,
          walletBalance == null
            ? { requireAvailability: false }
            : {
                walletPinSet: walletBalance.pinSet === true,
                requireAvailability: false,
              }
        );
        if (!ready.ok || walletBalance?.pinSet !== true) {
          Alert.alert(
            "Finish setup to go online",
            formatTrainerGoOnlineMessage(ready) ||
              (walletBalance?.pinSet !== true
                ? "Set your wallet PIN in Wallet → Security before going online."
                : "Add your About, hourly rate, and wallet PIN first.")
          );
          return false;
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
          queryClient.refetchQueries({ queryKey: queryKeys.trainer.directoryAll }),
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
    // Settings live in the Account tab now.
    if (id === "settings") {
      navigation.getParent()?.navigate("Account" as never);
      return;
    }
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

  const respondingRef = useRef(new Set<string>());
  const respondToFriend = useCallback(
    async (requestId: string, accept: boolean) => {
      if (respondingRef.current.has(requestId)) return;
      respondingRef.current.add(requestId);
      try {
        await (accept ? postAcceptFriendRequest : postRejectFriendRequest)(requestId);
        showResult(
          accept ? "success" : "declined",
          t(accept ? "decisions.friendAccepted" : "decisions.friendRejected")
        );
      } catch (e) {
        notify.error(getApiErrorMessage(e, t("common.error")));
      } finally {
        respondingRef.current.delete(requestId);
        void queryClient.invalidateQueries({ queryKey: queryKeys.friends.requests });
        void queryClient.invalidateQueries({ queryKey: queryKeys.friends.list });
      }
    },
    [queryClient, t]
  );
  const handleAccept = useCallback(
    (requestId: string) => void respondToFriend(requestId, true),
    [respondToFriend]
  );
  const handleReject = useCallback(
    (requestId: string) =>
      confirmReject({
        title: t("decisions.rejectFriendTitle"),
        body: t("decisions.rejectFriendBody"),
        confirmLabel: t("dashboardHome.reject"),
        cancelLabel: t("common.cancel"),
        onConfirm: () => void respondToFriend(requestId, false),
      }),
    [respondToFriend, t]
  );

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
      <LockerTourTrigger />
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
          onPressProfilePhoto={() => {
            try {
              navigation.getParent()?.navigate("Account" as never);
            } catch {
              void pickAndUploadProfilePhoto();
            }
          }}
          onViewTrainer={setProfileTrainer}
          onInstantBook={setWizardTrainer}
          onScheduleBook={setScheduleTrainer}
          onOpenWallet={() => openShell("wallet")}
          onOpenPoints={() => openShell("wallet", { walletScreen: "PointsActivity" })}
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
            <>
              <PendingDeletionNotice />
              <LockerHub accountType={accountType} onOpenFeature={openFeature} onOpenSurface={openShell} />
            </>
          }
          contentContainerStyle={edgePad}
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

              {/* The pending-requests banner already sits at the top of the trainee home; the list below is the detail. */}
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
                  onSessionCancel={(session) => openSession(session, { intent: "cancel" })}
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
        <KeyboardLiftView style={{ flex: 1 }}>
          <ScrollView
            automaticallyAdjustKeyboardInsets
            style={{ flex: 1, backgroundColor: themeColors.background }}
            contentContainerStyle={{ paddingBottom: marketplaceScrollBottom }}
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
              <PendingDeletionNotice />
              <GracePeriodBanner />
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
        </KeyboardLiftView>
      </TabScreenShell>
    )}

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
