import { GUEST_BROWSE_ENABLED } from "../config/env";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BrandBootScreen } from "../components/splash";
import { AppUnlockGate } from "../features/auth/components/AppUnlockGate";
import { useAuth } from "../features/auth/context/AuthContext";
import { OnboardingNavigator } from "./OnboardingNavigator";
import { TrainerProfileSetupNavigator } from "./TrainerProfileSetupNavigator";
import { needsTrainerProfileSetup } from "../features/trainer-profile/lib/trainerProfileSetup";
import { AccountType } from "../constants/accountType";
import { useTrainerVerificationGate } from "../features/verification/hooks/useTrainerVerificationGate";
import { AccountRejectedScreen } from "../features/verification/screens/AccountRejectedScreen";
import { PendingReviewScreen } from "../features/verification/screens/PendingReviewScreen";
import { useTrainerSoftGate } from "../features/verification/softGate/TrainerSoftGateContext";
import { GracePeriodBanner } from "../features/verification/components/GracePeriodBanner";
import { InstantLessonStatusBanner } from "../features/instant-lesson/InstantLessonStatusBanner";
import { InstantLessonTraineeModal } from "../features/instant-lesson/InstantLessonTraineeModal";
import { InstantLessonTrainerModal } from "../features/instant-lesson/InstantLessonTrainerModal";
import { MeetingRouter } from "../features/calling/screens/MeetingRouter";
import { NotificationToast } from "../features/notifications/NotificationToast";
import { FeedbackToastHost } from "../components/ui/FeedbackToastHost";
import { ResultPopupHost } from "../components/ui/ResultPopupHost";
import { SpotlightTourOverlay } from "../features/onboarding/tour";
import { WelcomeScreen } from "../features/onboarding/welcome";
import {
  IntroOnboardingScreen,
  getIntroOnboardingCompleteSync,
  isIntroOnboardingComplete,
  setIntroOnboardingComplete,
} from "../features/intro-onboarding";
import { AuthNavigator } from "./AuthNavigator";
import { navigationRef } from "./navigationRef";
import { DashboardDrawerShell } from "./DashboardDrawerShell";
import { SystemStateScreen } from "../features/system-states/screens/SystemStateScreen";
import { AIAssistantRouteScreen } from "../features/ai/AIAssistantRouteScreen";
import type { RootStackParamList } from "./types";
import {
  rootFadeModalScreenOptions,
  rootModalScreenOptions,
  rootPushScreenOptions,
} from "./stackTransitions";

const Stack = createNativeStackNavigator<RootStackParamList>();

function MainWithAppUnlock() {
  return (
    <AppUnlockGate>
      <DashboardDrawerShell />
    </AppUnlockGate>
  );
}

/** Splash → intro (first launch) → login/sign-up, or guest Home when GUEST_BROWSE_ENABLED. */
function UnsignedEntryFlow() {
  // Prefer the cache warmed during bootstrap so we usually resolve synchronously.
  const [introDone, setIntroDone] = useState<boolean | null>(() =>
    getIntroOnboardingCompleteSync()
  );

  useEffect(() => {
    if (introDone !== null) return;
    void isIntroOnboardingComplete().then(setIntroDone);
  }, [introDone]);

  if (introDone === null) {
    // Cache miss (rare) — keep the branded splash rather than a separate spinner.
    return <BrandBootScreen animateIn={false} />;
  }

  if (!introDone) {
    return (
      <IntroOnboardingScreen
        onGetStarted={async () => {
          await setIntroOnboardingComplete();
          setIntroDone(true);
        }}
      />
    );
  }

  // Browse-first builds show the guest Home; sign-in is requested at booking time (useRequireAuth).
  if (GUEST_BROWSE_ENABLED) return <MainWithAppUnlock />;

  return <AuthNavigator />;
}

export function RootNavigator() {
  const { status, refreshUser, user, accountType } = useAuth();
  const { refetchVerificationGate, ...verificationGate } = useTrainerVerificationGate();
  const { softGate } = useTrainerSoftGate();
  const [startVerificationEarly, setStartVerificationEarly] = useState(false);

  useEffect(() => {
    if (status !== "signedIn") setStartVerificationEarly(false);
  }, [status]);

  const signedIn = status === "signedIn";

  /**
   * React Navigation keeps the root navigator's state in the container, so the
   * remount triggered by the `key` below restores the *previous* user's nested
   * route (e.g. Tabs → Account) for whoever signs in next. Start every fresh
   * sign-in from the initial route instead.
   */
  const prevStatus = useRef(status);
  useLayoutEffect(() => {
    const was = prevStatus.current;
    prevStatus.current = status;
    if (status === "signedIn" && was === "signedOut" && navigationRef.isReady()) {
      navigationRef.resetRoot({ index: 0, routes: [{ name: "Main" }] });
    }
  }, [status]);

  // Soft gate: rejected trainers enter main app (Locker hub + Settings), not a hard wall.
  const isAccountRejected =
    signedIn &&
    String(user?.status ?? "").toLowerCase() === "rejected" &&
    accountType !== AccountType.TRAINER;

  const isTraineePendingReview =
    signedIn &&
    accountType === AccountType.TRAINEE &&
    String(user?.status ?? "").toLowerCase() === "pending";

  const showTrainerProfileSetup =
    signedIn &&
    !isAccountRejected &&
    !isTraineePendingReview &&
    !softGate &&
    accountType === AccountType.TRAINER &&
    needsTrainerProfileSetup(accountType, user);

  const showVerificationWizard =
    signedIn &&
    !isAccountRejected &&
    !isTraineePendingReview &&
    !softGate &&
    !showTrainerProfileSetup &&
    (verificationGate.required || startVerificationEarly);

  if (isAccountRejected) {
    return (
      <AccountRejectedScreen
        onReapplied={() => {
          void refreshUser();
          refetchVerificationGate();
        }}
      />
    );
  }

  if (isTraineePendingReview) {
    return (
      <PendingReviewScreen
        onApproved={() => {
          void refreshUser();
          refetchVerificationGate();
        }}
      />
    );
  }

  if (showTrainerProfileSetup) {
    return (
      <TrainerProfileSetupNavigator
        onComplete={() => {
          void refreshUser();
        }}
      />
    );
  }

  if (showVerificationWizard) {
    return (
      <OnboardingNavigator
        onComplete={() => {
          setStartVerificationEarly(false);
          void refreshUser();
          refetchVerificationGate();
        }}
      />
    );
  }

  return (
    <>
      <Stack.Navigator
        key={signedIn ? "signedIn" : "unsigned"}
        screenOptions={rootPushScreenOptions()}
      >
        {signedIn ? (
          <>
            <Stack.Screen
              name="Main"
              component={MainWithAppUnlock}
              options={{ headerShown: false, title: "" }}
            />
            <Stack.Screen
              name="Meeting"
              component={MeetingRouter}
              options={rootModalScreenOptions({ gestureEnabled: false })}
            />
            <Stack.Screen
              name="AIAssistant"
              component={AIAssistantRouteScreen}
              options={{
                ...rootPushScreenOptions(),
                headerShown: false,
                title: "",
              }}
            />
            <Stack.Screen
              name="Auth"
              component={AuthNavigator}
              options={rootModalScreenOptions()}
            />
            <Stack.Screen
              name="SystemState"
              component={SystemStateScreen}
              options={rootFadeModalScreenOptions()}
            />
          </>
        ) : (
          <>
            <Stack.Screen
              name="Main"
              component={UnsignedEntryFlow}
              options={{ headerShown: false, title: "" }}
            />
            <Stack.Screen
              name="Auth"
              component={AuthNavigator}
              options={rootModalScreenOptions()}
            />
            <Stack.Screen
              name="SystemState"
              component={SystemStateScreen}
              options={rootFadeModalScreenOptions()}
            />
          </>
        )}
      </Stack.Navigator>

      {signedIn && (
        <>
          {verificationGate.inGracePeriod && verificationGate.graceDaysRemaining > 0 ? (
            <GracePeriodBanner
              daysRemaining={verificationGate.graceDaysRemaining}
              onCompleteVerification={() => setStartVerificationEarly(true)}
            />
          ) : null}
          <InstantLessonTrainerModal />
          <InstantLessonTraineeModal />
          <InstantLessonStatusBanner />
          <NotificationToast />
          <WelcomeScreen />
          <SpotlightTourOverlay />
        </>
      )}
      <FeedbackToastHost />
      <ResultPopupHost />
    </>
  );
}
