/**
 * Role-aware guided Locker tour — pure step definitions + selection logic.
 *
 *  - Trainee: no admin approval, so the tour runs on the first Locker visit.
 *  - Trainer: two parts. `trainer_intro` while the profile is under admin review,
 *    `trainer_approved` once the trainer is confirmed.
 *
 * Bump a tour's version in {@link TOUR_VERSIONS} to show it again to everyone.
 */

import type { IconName } from "@/components/ui";

export type TourId = "trainee" | "trainer_intro" | "trainer_approved";

export const TOUR_VERSIONS: Record<TourId, number> = {
  trainee: 1,
  trainer_intro: 1,
  trainer_approved: 1,
};

export type TourStep = {
  id: string;
  /** Registered `<TourTarget id>` or `tab.<RouteName>`; `null` → centred card. */
  targetId: string | null;
  icon: IconName;
  titleKey: string;
  titleDefault: string;
  bodyKey: string;
  bodyDefault: string;
};

const step = (
  tour: TourId,
  id: string,
  targetId: string | null,
  icon: IconName,
  titleDefault: string,
  bodyDefault: string
): TourStep => ({
  id,
  targetId,
  icon,
  titleKey: `onboarding.tour.${tour}.${id}.title`,
  titleDefault,
  bodyKey: `onboarding.tour.${tour}.${id}.body`,
  bodyDefault,
});

export const TOUR_STEPS: Record<TourId, TourStep[]> = {
  trainee: [
    step("trainee", "welcome", null, "hand-right-outline", "Welcome to NetQwix", "Take a quick tour of your Locker and the app. It takes less than a minute."),
    step("trainee", "upload", "locker.upload", "cloud-upload-outline", "Upload your videos", "Add clips of your swing or game here so a coach can review them."),
    step("trainee", "gamePlans", "locker.gamePlans", "document-text-outline", "Game Plans", "Coaches share written game plans with you. Find them here."),
    step("trainee", "schedule", "tab.Schedule", "calendar-outline", "Your sessions", "See upcoming and past lessons, and join when it is time."),
    step("trainee", "chats", "tab.Chats", "chatbubbles-outline", "Chat with coaches", "Message your coach before and after a lesson."),
    step("trainee", "account", "tab.Account", "person-outline", "Your account", "Edit your profile, wallet and settings. You can replay this tour from Settings."),
  ],
  trainer_intro: [
    step("trainer_intro", "welcome", null, "shield-checkmark-outline", "Your profile is under review", "Our team is reviewing your profile. Until you are approved you can set up your Locker and profile. Schedule and Chats unlock after approval."),
    step("trainer_intro", "upload", "locker.upload", "cloud-upload-outline", "Your Locker", "Upload clips and material you want to use with trainees."),
    step("trainer_intro", "gamePlans", "locker.gamePlans", "document-text-outline", "Game Plans", "Build game plans to share with trainees once you are live."),
    step("trainer_intro", "account", "tab.Account", "person-outline", "Finish your profile", "Complete your profile and payout setup here so you are ready the moment you are approved. We will notify you."),
  ],
  trainer_approved: [
    step("trainer_approved", "welcome", null, "checkmark-circle-outline", "You are approved!", "Your profile is live. Here is how to start getting booked."),
    step("trainer_approved", "schedule", "tab.Schedule", "calendar-outline", "Set your availability", "Open your schedule and add the times you are free so trainees can book you."),
    step("trainer_approved", "chats", "tab.Chats", "chatbubbles-outline", "Chats", "Answer trainee questions and confirm lesson details."),
    step("trainer_approved", "home", "tab.Home", "home-outline", "Requests and earnings", "Your Home tab shows session requests and your upcoming lessons."),
    step("trainer_approved", "account", "tab.Account", "wallet-outline", "Payouts", "Check your payout setup and wallet in your account."),
  ],
};

export type TourProgress = Partial<
  Record<TourId, { version?: number; completed_at?: string; skipped?: boolean } | null>
>;

export type SelectTourInput = {
  /** Server flag: account was created after the tour launched (existing users never get it). */
  eligible: boolean;
  accountType: string | null | undefined;
  /** Trainer review status from the soft-gate context (`null` while unknown). */
  reviewStatus: "under_review" | "feedback" | "confirmed" | "rejected" | null;
  progress: TourProgress | null | undefined;
};

export function isTourDone(progress: TourProgress | null | undefined, tourId: TourId): boolean {
  const entry = progress?.[tourId];
  return (entry?.version ?? 0) >= TOUR_VERSIONS[tourId];
}

/** Which tour (if any) this user should be shown automatically right now. */
export function selectTour({ eligible, accountType, reviewStatus, progress }: SelectTourInput): TourId | null {
  if (!eligible) return null;
  if (accountType === "Trainee") return isTourDone(progress, "trainee") ? null : "trainee";
  if (accountType === "Trainer") {
    if (reviewStatus === "confirmed") return isTourDone(progress, "trainer_approved") ? null : "trainer_approved";
    if (reviewStatus === "under_review" || reviewStatus === "feedback") {
      return isTourDone(progress, "trainer_intro") ? null : "trainer_intro";
    }
  }
  return null;
}

/** Tour used by "Replay tour" in Settings (ignores completion state). */
export function replayTourFor(
  accountType: string | null | undefined,
  reviewStatus: SelectTourInput["reviewStatus"]
): TourId | null {
  if (accountType === "Trainee") return "trainee";
  if (accountType === "Trainer") return reviewStatus === "confirmed" ? "trainer_approved" : "trainer_intro";
  return null;
}

/** Bottom tabs left→right as rendered (BookNow / Capture are hidden). */
export const VISIBLE_TABS = ["Home", "Schedule", "Chats", "Account"] as const;
