import { CommonActions, StackActions, createNavigationContainerRef } from "@react-navigation/native";
import { GUEST_BROWSE_ENABLED } from "../config/env";
import type { RootStackParamList, ShellSurfaceRouteId } from "./types";
import { store } from "../store/store";
import { clearSessionLocalThunk } from "../store/slices/authSlice";

/**
 * Shared navigation ref so non-screen components (toasts, banners, push handlers, etc.)
 * can drive React Navigation imperatively without violating the rules-of-hooks
 * restriction that `useNavigation` only works inside a navigator subtree.
 */
export const navigationRef = createNavigationContainerRef<RootStackParamList>();

/**
 * Shows sign-in or sign-up to a signed-out visitor.
 *
 * Without guest browsing the signed-out "Main" already is that flow, so go there. A second copy in
 * a full-screen modal froze iOS (signing in swaps "Main" and drops the modal in one update) and
 * took the sign-in web view off screen, so each attempt timed out first.
 */
export function openSignedOutAuth(screen: "Login" | "SignUp", params?: object): boolean {
  if (!navigationRef.isReady()) return false;
  const target = params ? { screen, params } : { screen };
  if (GUEST_BROWSE_ENABLED) (navigationRef as any).navigate("Auth", target);
  else navigationRef.dispatch(StackActions.popTo("Main", target));
  return true;
}

/**
 * Ends the local session and opens the Login screen.
 * Used from session-expired and other system-state flows.
 */
export async function navigateToAuthLogin(): Promise<void> {
  await store.dispatch(clearSessionLocalThunk());

  const openLogin = (): boolean => {
    if (!GUEST_BROWSE_ENABLED) return openSignedOutAuth("Login");
    if (!navigationRef.isReady()) return false;
    navigationRef.dispatch(
      CommonActions.reset({
        index: 1,
        routes: [
          { name: "Main" },
          { name: "Auth", params: { screen: "Login" } },
        ],
      })
    );
    return true;
  };

  if (openLogin()) return;

  let attempts = 0;
  await new Promise<void>((resolve) => {
    const tick = () => {
      if (openLogin() || attempts++ >= 40) {
        resolve();
        return;
      }
      setTimeout(tick, 50);
    };
    setTimeout(tick, 0);
  });
}

/** Convenience: jump to the Notifications inbox surface from anywhere in the app. */
export function navigateToNotifications(): boolean {
  if (!navigationRef.isReady()) return false;
  (navigationRef as any).navigate("Main", {
    screen: "Tabs",
    params: {
      screen: "Home",
      params: {
        screen: "ShellSurface",
        params: { surfaceId: "notifications" as ShellSurfaceRouteId },
      },
    },
  });
  return true;
}

/** Locker → Videos (clips). */
export function navigateToLockerClips(): boolean {
  if (!navigationRef.isReady()) return false;
  (navigationRef as any).navigate("Main", {
    screen: "Tabs",
    params: {
      screen: "Home",
      params: {
        screen: "ShellSurface",
        params: { surfaceId: "clips" as ShellSurfaceRouteId },
      },
    },
  });
  return true;
}

/** Locker → Game Plans (session PDFs and screenshot reports). */
export function navigateToMyLocker(): boolean {
  if (!navigationRef.isReady()) return false;
  (navigationRef as any).navigate("Main", {
    screen: "Tabs",
    params: {
      screen: "Home",
      params: {
        screen: "ShellSurface",
        params: { surfaceId: "gamePlans" as ShellSurfaceRouteId },
      },
    },
  });
  return true;
}

/** Plan screen (Auto-renew, billing, usage). Used by plan reminders and the continue sheet. */
export function navigateToStoragePlan(): boolean {
  if (!navigationRef.isReady()) return false;
  (navigationRef as any).navigate("Main", {
    screen: "Tabs",
    params: { screen: "Home", params: { screen: "StoragePlan" } },
  });
  return true;
}

/** Trainee: Book expert with a specific trainer pre-selected. */
export function navigateToBookTrainer(
  trainerId: string,
  preferred?: { startIso: string; durationMinutes?: number } | null
): boolean {
  if (!navigationRef.isReady() || !trainerId) return false;
  (navigationRef as any).navigate("Main", {
    screen: "Tabs",
    params: {
      screen: "Home",
      params: {
        screen: "DashboardFeature",
        params: {
          featureId: "book-lesson",
          bookLessonTrainerId: trainerId,
          bookLessonPreferredStart: preferred?.startIso,
          bookLessonPreferredDuration: preferred?.durationMinutes,
        },
      },
    },
  });
  return true;
}

/** Trainee: "Book" on a video → trainer listing with that video pre-selected. */
export function navigateToBookWithClips(clipIds: string[]): boolean {
  if (!navigationRef.isReady() || clipIds.length === 0) return false;
  (navigationRef as any).navigate("Main", {
    screen: "Tabs",
    params: {
      screen: "Home",
      params: {
        screen: "DashboardFeature",
        params: {
          featureId: "book-lesson",
          bookLessonClipIds: clipIds,
        },
      },
    },
  });
  return true;
}

/** Open wallet Add funds (optionally pre-filled for booking shortfall). */
export function navigateToWalletTopUp(suggestedAmount?: number): boolean {
  if (!navigationRef.isReady()) return false;
  (navigationRef as any).navigate("Main", {
    screen: "Tabs",
    params: {
      screen: "Home",
      params: {
        screen: "ShellSurface",
        params: {
          surfaceId: "wallet" as ShellSurfaceRouteId,
          walletScreen: "WalletTopUp",
          walletParams:
            suggestedAmount != null && suggestedAmount > 0
              ? { suggestedAmount }
              : undefined,
        },
      },
    },
  });
  return true;
}

/** Open wallet PIN setup / security (trainee step-up before large payments). */
export function navigateToWalletSecurity(): boolean {
  if (!navigationRef.isReady()) return false;
  (navigationRef as any).navigate("Main", {
    screen: "Tabs",
    params: {
      screen: "Home",
      params: {
        screen: "ShellSurface",
        params: {
          surfaceId: "wallet" as ShellSurfaceRouteId,
          walletScreen: "WalletSecurity",
        },
      },
    },
  });
  return true;
}
