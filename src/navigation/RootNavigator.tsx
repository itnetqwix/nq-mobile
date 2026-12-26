import { GUEST_BROWSE_ENABLED } from "../config/env";
import { useRoute } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import React, { useEffect, useState } from "react";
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
import { onVerificationStartRequested } from "../features/verification/verificationStartEvents";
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
import { resolveTrainerGate } from "../features/verification/softGate/resolveTrainerGate";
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
  // A partner link asks for sign-up directly, so it is not held behind the first-launch intro.
  const askedForSignUp =
    (useRoute().params as { screen?: string } | undefined)?.screen === "SignUp";

  useEffect(() => {
    if (introDone !== null) return;
    void isIntroOnboardingComplete().then(setIntroDone);
  }, [introDone]);

  if (introDone === null && !askedForSignUp) {
    // Cache miss (rare) — keep the branded splash rather than a separate spinner.
    return <BrandBootScreen animateIn={false} />;
  }

  if (!introDone && !askedForSignUp) {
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
  const { softGate, loading: softGateLoading, refetch: refetchSoftGate } = useTrainerSoftGate();
  const [startVerificationEarly, setStartVerificationEarly] = useState(false);

  useEffect(() => {
    if (status !== "signedIn") setStartVerificationEarly(false);
  }, [status]);

  useEffect(() => onVerificationStartRequested(() => setStartVerificationEarly(true)), []);

  const signedIn = status === "signedIn";

  /**
   * The navigator's state lives in the container, so both roots must not share route keys:
   * the signed-out "Main" would inherit the drawer state of the signed-in one, which crashes
   * on sign-out, and the next account would land on the previous user's screen.
   */
  const rootKey = signedIn ? "signedIn" : "unsigned";

  // Soft gate: rejected trainers enter main app (Locker hub + Settings), not a hard wall.
  const isAccountRejected =
    signedIn &&
    String(user?.status ?? "").toLowerCase() === "rejected" &&
    accountType !== AccountType.TRAINER;

  const isTraineePendingReview =
    signedIn &&
    accountType === AccountType.TRAINEE &&
    String(user?.status ?? "").toLowerCase() === "pending";

  const trainerGate = resolveTrainerGate({
    softGateLoading,
    softGate,
    needsProfileSetup:
      signedIn &&
      !isAccountRejected &&
      !isTraineePendingReview &&
      accountType === AccountType.TRAINER &&
      needsTrainerProfileSetup(accountType, user),
    verificationRequired:
      signedIn &&
      !isAccountRejected &&
      !isTraineePendingReview &&
      verificationGate.required,
    startRequested:
      signedIn && !isAccountRejected && !isTraineePendingReview && startVerificationEarly,
  });
  const showTrainerProfileSetup = trainerGate === "profileSetup";
  const showVerificationWizard = trainerGate === "wizard";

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

  if (trainerGate === "wait") {
    return <BrandBootScreen animateIn={false} />;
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
    const leaveWizard = () => {
      setStartVerificationEarly(false);
      void refreshUser();
      refetchVerificationGate();
      refetchSoftGate();
    };
    return (
      <OnboardingNavigator
        onComplete={leaveWizard}
        onSubmitted={startVerificationEarly ? leaveWizard : undefined}
      />
    );
  }

  return (
    <>
      <Stack.Navigator screenOptions={rootPushScreenOptions()}>
        {signedIn ? (
          <>
            <Stack.Screen
              navigationKey={rootKey}
              name="Main"
              component={MainWithAppUnlock}
              options={{ headerShown: false, title: "" }}
            />
            <Stack.Screen
              navigationKey={rootKey}
              name="Meeting"
              component={MeetingRouter}
              options={rootModalScreenOptions({ gestureEnabled: false })}
            />
            <Stack.Screen
              navigationKey={rootKey}
              name="AIAssistant"
              component={AIAssistantRouteScreen}
              options={{
                ...rootPushScreenOptions(),
                headerShown: false,
                title: "",
              }}
            />
            <Stack.Screen
              navigationKey={rootKey}
              name="Auth"
              component={AuthNavigator}
              options={rootModalScreenOptions()}
            />
            <Stack.Screen
              navigationKey={rootKey}
              name="SystemState"
              component={SystemStateScreen}
              options={rootFadeModalScreenOptions()}
            />
          </>
        ) : (
          <>
            <Stack.Screen
              navigationKey={rootKey}
              name="Main"
              component={UnsignedEntryFlow}
              options={{ headerShown: false, title: "" }}
            />
            <Stack.Screen
              navigationKey={rootKey}
              name="Auth"
              component={AuthNavigator}
              options={rootModalScreenOptions()}
            />
            <Stack.Screen
              navigationKey={rootKey}
              name="SystemState"
              component={SystemStateScreen}
              options={rootFadeModalScreenOptions()}
            />
          </>
        )}
      </Stack.Navigator>

      {signedIn && (
        <>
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
