import {
  createPersistedQueryClient,
  migrateQueryPersistFromAsyncStorage,
  persister,
  PERSIST_MAX_AGE_MS,
  PersistQueryClientProvider,
} from "../lib/queryPersist";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet } from "react-native";
import { useFonts } from "expo-font";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "../features/auth/context/AuthContext";
import { TrainerSoftGateProvider } from "../features/verification/softGate/TrainerSoftGateContext";
import { hydrateLastAuthMethod } from "../features/auth/lib/lastAuthMethod";
import { hydratePendingAuthIntent } from "../features/auth/lib/pendingAuthIntent";
import { hydrateCompareTrainersStore } from "../features/bookexpert/lib/compareTrainersStore";
import { bootstrapCallRejoinStore } from "../features/calling/callRejoinStore";
import { installLiveLessonCrashReporter } from "../features/calling/reportLiveLessonIncident";
import {
  SystemGateProvider,
  SystemStateProvider,
} from "../features/system-states";
import { useSessionExpiredNavigation } from "../features/system-states/hooks/useSessionExpiredNavigation";
import { useUpdateRequiredGate } from "../features/system-states/hooks/useUpdateRequiredGate";
import { AuthSessionSocketBridge } from "../features/auth/AuthSessionSocketBridge";
import { SocketProvider } from "../features/socket/SocketContext";
import { SocketQueryInvalidationBridge } from "../features/socket/SocketQueryInvalidationBridge";
import { InstantLessonProvider } from "../features/instant-lesson/InstantLessonContext";
import { NotificationProvider } from "../features/notifications/NotificationContext";
import { SessionBookingProvider } from "../features/sessions/SessionBookingContext";
import { navigationRef } from "../navigation/navigationRef";
import { LoaderProvider } from "../components/brand/LoaderProvider";
import { NetworkStatusBanner } from "../components/system/NetworkStatusBanner";
import {
  hydrateOfflineChatQueue,
  useOfflineChatQueueFlusher,
} from "../features/chats/lib/offlineChatQueue";
import { useOfflineActionQueueFlusher } from "../lib/offline/offlineActionQueue";
import "../features/sessions/offlineBookingActionQueue";
import "../features/capture/captureUploadQueue";
import { useOfflineChatMutationsFlusher } from "../features/chats/lib/offlineChatMutations";
import { useGamePlanDraftSync } from "../features/calling/gamePlanDraftStore";
import { useAuth } from "../features/auth/context/AuthContext";
import { AccountType } from "../constants/accountType";
import { ThemeProvider } from "../theme/ThemeContext";
import { CoachMarkProvider } from "../features/onboarding";
import { TourProvider } from "../features/onboarding/tour";
import i18n from "../i18n";
import { normalizeAppLocale } from "../i18n/languages";
import { loadPersistedAppLocale } from "../i18n/localeStorage";
import { initMobileLogRocket, setLogRocketLiveLessonActive } from "../lib/logrocket";
import { initMobilePostHog, setPostHogLiveLessonActive } from "../lib/posthog";
import {
  setLiveLessonActiveListener,
  setLiveLessonMemoryReader,
} from "../features/calling/liveLessonCrashContext";
import { readNativeMemoryStats } from "netqwix-meeting-native";
import { initMobileSentry } from "../lib/sentry";
import { queryKeys } from "../lib/queryKeys";
import { StoreProvider } from "../store/StoreProvider";
import { AppErrorBoundary } from "../components/system/AppErrorBoundary";
import { AppBootstrapGate } from "../components/splash";
import { whenSplashCalm } from "../components/splash/splashHandoff";
import { LazyStripeProvider } from "./LazyStripeProvider";
import { PlanSheetProvider } from "../features/plans/PlanSheetContext";
import { PlanContinueSheet } from "../features/plans/components/PlanContinueSheet";
import { AiConsentProvider } from "../features/ai/AiConsentProvider";
import { DeferredNavigation } from "./DeferredNavigation";
import { LogRocketAuthBridge } from "./LogRocketAuthBridge";
import { PostBootBridges } from "./PostBootBridges";
import { ChatNotificationBridge } from "../features/notifications/ChatNotificationBridge";
import { ChatBadgeBridge } from "../features/notifications/ChatBadgeBridge";
import { LegalReconsentGate } from "../features/content/LegalReconsentGate";
import { isIntroOnboardingComplete } from "../features/intro-onboarding";
import { hydrateHotStorageFallback } from "../lib/storage/mmkvHotStorage";
import { applyHapticsPreference } from "../lib/haptics";
import { hydrateHapticsPreference } from "../lib/hapticsPreference";
import { setGlobalQueryClient } from "../store/queryClientRef";
import { poppinsFontMap } from "../theme/fonts";
import { IosWebViewFetchHost } from "../api/iosWebViewFetch";

initMobileSentry();

function SystemStateHooks() {
  useSessionExpiredNavigation();
  useUpdateRequiredGate(true);
  useOfflineChatQueueFlusher();
  useOfflineChatMutationsFlusher();
  useOfflineActionQueueFlusher();
  const { status, accountType, user } = useAuth();
  const u = user as { _id?: string; id?: string } | null;
  useGamePlanDraftSync(
    status === "signedIn" && accountType === AccountType.TRAINER
      ? String(u?._id ?? u?.id ?? "") || null
      : null
  );
  return null;
}

export function AppRoot() {
  const [localeReady, setLocaleReady] = useState(false);
  const [fontsLoaded, fontError] = useFonts(poppinsFontMap);
  const fontsReady = fontsLoaded || !!fontError;
  const queryClient = useMemo(() => createPersistedQueryClient(), []);

  // Session-replay SDKs are heavy native inits; run them once the launch animation is over (splash still,
  // app about to mount) so they can't steal frames from it. Sentry, which catches crashes, still starts at once.
  useEffect(() => {
    return whenSplashCalm(() => {
      initMobileLogRocket();
      void initMobilePostHog();
    });
  }, []);

  // Screen capture (LogRocket, PostHog replay) stays paused while a lesson is live.
  useEffect(() => {
    setLiveLessonMemoryReader(readNativeMemoryStats);
    setLiveLessonActiveListener((active) => {
      setLogRocketLiveLessonActive(active);
      setPostHogLiveLessonActive(active);
    });
    return () => {
      setLiveLessonActiveListener(null);
      setLiveLessonMemoryReader(null);
    };
  }, []);

  useEffect(() => {
    setGlobalQueryClient(queryClient);
  }, [queryClient]);

  useEffect(() => {
    void (async () => {
      await hydrateHotStorageFallback();
      await migrateQueryPersistFromAsyncStorage();
      await hydrateHapticsPreference(applyHapticsPreference);
    })();
    void hydratePendingAuthIntent();
    void hydrateLastAuthMethod();
    installLiveLessonCrashReporter();
    void bootstrapCallRejoinStore();
    void hydrateOfflineChatQueue();
    void hydrateCompareTrainersStore();
    // Warm the intro-onboarding flag so RootNavigator decides synchronously.
    void isIntroOnboardingComplete();
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const stored = await loadPersistedAppLocale();
        if (stored) await i18n.changeLanguage(normalizeAppLocale(stored));
      } finally {
        setLocaleReady(true);
      }
    })();
  }, []);

  const navigateToMeeting = useCallback((lessonId: string, options?: { skipLobby?: boolean }) => {
    const go = () => {
      if (!navigationRef.isReady()) return false;
      navigationRef.navigate("Meeting", {
        lessonId,
        skipLobby: options?.skipLobby,
      });
      return true;
    };
    if (go()) return;
    /** First accept can arrive before the container finishes mounting — mirror web “both join” reliability. */
    setTimeout(() => {
      go();
    }, 400);
  }, []);

  return (
    <GestureHandlerRootView style={styles.flex}>
      <StoreProvider>
      <SafeAreaProvider>
      <AppBootstrapGate appInitReady={localeReady && fontsReady}>
        <AppErrorBoundary>
        <LazyStripeProvider>
          <ThemeProvider>
            <LoaderProvider>
            <PersistQueryClientProvider
              client={queryClient}
              persistOptions={{
                persister,
                maxAge: PERSIST_MAX_AGE_MS,
                dehydrateOptions: {
                  shouldDehydrateQuery: (query) => {
                    if (!Array.isArray(query.queryKey)) return false;
                    if (query.queryKey[0] !== queryKeys.sessions.all[0]) return false;
                    // Persist session *lists* only — never money-adjacent detail/join (NET-36).
                    const second = query.queryKey[1];
                    if (
                      second === "detail" ||
                      second === "join-readiness" ||
                      second === "handoff"
                    ) {
                      return false;
                    }
                    return true;
                  },
                },
              }}
            >
              <AuthProvider>
                <TrainerSoftGateProvider>
                <SystemStateProvider>
                  <SystemGateProvider>
                    <SystemStateHooks />
                    <SocketProvider>
                      <SocketQueryInvalidationBridge />
                      <AuthSessionSocketBridge />
                      <NotificationProvider>
                        <ChatNotificationBridge />
                        <ChatBadgeBridge />
                        <SessionBookingProvider>
                          <InstantLessonProvider onNavigateToMeeting={navigateToMeeting}>
                            <AiConsentProvider>
                            <PlanSheetProvider>
                            <CoachMarkProvider>
                            <TourProvider>
                              <NetworkStatusBanner />
                              <LegalReconsentGate />
                              <IosWebViewFetchHost />
                              <DeferredNavigation />
                              <PostBootBridges />
                              <LogRocketAuthBridge />
                              <PlanContinueSheet />
                            </TourProvider>
                            </CoachMarkProvider>
                            </PlanSheetProvider>
                            </AiConsentProvider>
                          </InstantLessonProvider>
                        </SessionBookingProvider>
                      </NotificationProvider>
                    </SocketProvider>
                  </SystemGateProvider>
                </SystemStateProvider>
                </TrainerSoftGateProvider>
              </AuthProvider>
            </PersistQueryClientProvider>
            </LoaderProvider>
          </ThemeProvider>
        </LazyStripeProvider>
        </AppErrorBoundary>
      </AppBootstrapGate>
      </SafeAreaProvider>
      </StoreProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});