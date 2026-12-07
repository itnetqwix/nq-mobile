/**
 * Role-aware guided tour: pure step definitions + selection logic.
 *
 *  - Trainee: no admin approval, so the tour runs on first sign-in.
 *  - Trainer: two parts. `trainer_intro` while the profile is under admin review,
 *    `trainer_approved` once the trainer is confirmed.
 *
 * A step with a `route` opens that page before explaining it. Copy lives in the
 * locale files under `onboarding.tour.steps.<copy>`.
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

export type TourRoute =
  | "home"
  | "book"
  | "sessions"
  | "availability"
  | "wallet"
  | "community"
  | "chats"
  | "account";

export type TourStep = {
  id: string;
  /** Page to open for this step; omitted → centred card over Home. */
  route?: TourRoute;
  /** Registered `<TourTarget id>` to spotlight on that page. */
  targetId: string | null;
  icon: IconName;
  titleKey: string;
  bodyKey: string;
  /** "What you can do here" lines. */
  bulletKeys: string[];
};

const step = (
  id: string,
  icon: IconName,
  opts: { route?: TourRoute; target?: string; bullets?: number } = {}
): TourStep => ({
  id,
  route: opts.route,
  targetId: opts.target ?? null,
  icon,
  titleKey: `onboarding.tour.steps.${id}.title`,
  bodyKey: `onboarding.tour.steps.${id}.body`,
  bulletKeys: Array.from({ length: opts.bullets ?? 0 }, (_, i) => `onboarding.tour.steps.${id}.b${i + 1}`),
});

const UPLOAD = step("upload", "cloud-upload-outline", { route: "home", target: "locker.upload", bullets: 2 });
const GAME_PLANS = step("gamePlans", "document-text-outline", { route: "home", target: "locker.gamePlans", bullets: 2 });
const COMMUNITY = step("community", "people-outline", { route: "community", target: "community.search", bullets: 2 });
const ACCOUNT = step("account", "person-outline", { route: "account", target: "account.profile", bullets: 2 });
const AVAILABILITY = step("availability", "calendar-outline", { route: "availability", target: "availability.editor", bullets: 2 });
const DONE = step("done", "checkmark-circle-outline");

export const TOUR_STEPS: Record<TourId, TourStep[]> = {
  trainee: [
    step("welcome", "hand-right-outline"),
    UPLOAD,
    GAME_PLANS,
    step("book", "search-outline", { route: "book", bullets: 2 }),
    step("sessions", "calendar-outline", { route: "sessions", target: "sessions.header", bullets: 2 }),
    step("wallet", "wallet-outline", { route: "wallet", target: "wallet.balance", bullets: 2 }),
    COMMUNITY,
    step("chats", "chatbubbles-outline", { route: "chats", target: "chats.search", bullets: 2 }),
    ACCOUNT,
    DONE,
  ],
  trainer_approved: [
    step("approved", "checkmark-circle-outline"),
    step("requests", "home-outline", { route: "home", bullets: 2 }),
    AVAILABILITY,
    step("expertSessions", "videocam-outline", { route: "sessions", target: "sessions.header", bullets: 2 }),
    step("earnings", "wallet-outline", { route: "wallet", target: "wallet.balance", bullets: 2 }),
    UPLOAD,
    GAME_PLANS,
    COMMUNITY,
    step("chats", "chatbubbles-outline", { route: "chats", target: "chats.search", bullets: 2 }),
    ACCOUNT,
    DONE,
  ],
  // Sessions, Chats and Wallet are locked while a profile is under review.
  trainer_intro: [
    step("review", "shield-checkmark-outline"),
    UPLOAD,
    GAME_PLANS,
    AVAILABILITY,
    ACCOUNT,
    step("reviewDone", "time-outline"),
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

/** The welcome screen is only for people who have never finished or skipped any tour. */
export function selectWelcome(input: SelectTourInput): TourId | null {
  if (Object.values(input.progress ?? {}).some((entry) => (entry?.version ?? 0) > 0)) return null;
  return selectTour(input);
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
