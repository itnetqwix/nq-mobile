import { AccountType, type AccountTypeValue } from "../../../constants/accountType";

/**
 * Surfaces driven from the web **left sidebar** plus locker sub-areas:
 * clips, game plans, saved lessons, invite friends, notifications, settings, transactions.
 *
 * Live meeting and messenger are **not** shell routes on mobile — they map to
 * `Meeting` stack modal and the Chats tab respectively (see `PROJECT_DOCUMENTATION.md` §4).
 */
export const UTILITY_SURFACE_IDS = [
  "clips",
  "clipSubmissions",
  "gamePlans",
  "sessionRecordings",
  "savedLessons",
  "invite",
  "notifications",
  "settings",
  "wallet",
  "transactions",
  "trainerSchedule",
  "editProfile",
  "professionalProfile",
  "reportIssue",
  "supportChat",
  "deleteAccount",
  "hibernateAccount",
  "trainerReviews",
  "trainerInsights",
  "trainerPromoCodes",
  "education",
] as const;
export type UtilitySurfaceId = (typeof UTILITY_SURFACE_IDS)[number];

export type ShellSurfaceMeta = {
  id: UtilitySurfaceId;
  title: string;
  subtitle: string;
  webContext: string;
  allowedRoles: readonly AccountTypeValue[];
  /** Screen renders its own `<Header>` — the navigator must not also show its default header. */
  hasOwnHeader?: boolean;
};

export const SHELL_SURFACES: readonly ShellSurfaceMeta[] = [
  {
    id: "clips",
    title: "Videos",
    subtitle: "Locker videos grouped by category (and trainee clips for trainers).",
    webContext: "Left sidebar → My Uploads → My clips / Enthusiasts (`FileSection`).",
    allowedRoles: [AccountType.TRAINER, AccountType.TRAINEE],
  },
  {
    id: "clipSubmissions",
    title: "Library submissions",
    subtitle:
      "Track the status of every clip you've submitted to the NetQwix master library.",
    webContext:
      "Mobile-only tracker. Backend: `GET /clips/library-submissions/mine`.",
    allowedRoles: [AccountType.TRAINER],
  },
  {
    id: "gamePlans",
    title: "Game Plans",
    subtitle: "Session reports and game plan PDFs from your locker.",
    webContext: "Locker library → Game Plans (`POST /report/get-all`).",
    allowedRoles: [AccountType.TRAINER, AccountType.TRAINEE],
  },
  {
    id: "sessionRecordings",
    title: "Session Recordings",
    subtitle: "Recorded live lessons with partner, date, and playback.",
    webContext: "Locker library → Session recordings (`POST /report/get-all`, recordings only).",
    allowedRoles: [AccountType.TRAINER, AccountType.TRAINEE],
  },
  {
    id: "savedLessons",
    title: "Saved lessons",
    subtitle: "Recordings saved to your locker.",
    webContext: "Locker library → Saved lessons (`POST /common/get-all-saved-sessions`).",
    allowedRoles: [AccountType.TRAINER, AccountType.TRAINEE],
  },
  {
    id: "invite",
    title: "Invite friends",
    subtitle: "Email invitations.",
    webContext: "Dashboard home → Invite friends (`InviteFriendsCard`).",
    allowedRoles: [AccountType.TRAINER, AccountType.TRAINEE],
  },
  {
    id: "notifications",
    title: "Notifications",
    subtitle: "Alerts for bookings, messages, and system events.",
    webContext: "Left sidebar → Notifications (`ToggleTab(\"notification\")`).",
    allowedRoles: [AccountType.TRAINER, AccountType.TRAINEE],
  },
  {
    id: "settings",
    title: "Settings",
    subtitle: "Account, preferences, and app options.",
    webContext: "Left sidebar → Settings (`ToggleTab(\"setting\")`).",
    allowedRoles: [AccountType.TRAINER, AccountType.TRAINEE],
  },
  {
    id: "wallet",
    title: "Wallet",
    subtitle: "Balance, add funds, and payment activity.",
    webContext: "Mobile wallet hub (balance, top-up, ledger).",
    allowedRoles: [AccountType.TRAINER, AccountType.TRAINEE],
  },
  {
    id: "transactions",
    title: "Transactions",
    subtitle: "Booking payment history and receipts.",
    webContext: "Left sidebar → Transactions (`ToggleTab(\"transaction\")`).",
    allowedRoles: [AccountType.TRAINER, AccountType.TRAINEE],
  },
  {
    id: "trainerSchedule",
    title: "Availability",
    subtitle: "Weekly availability",
    webContext: "Left sidebar → Schedule Inventory (`POST /trainer/update-slots`).",
    allowedRoles: [AccountType.TRAINER],
  },
  {
    id: "editProfile",
    title: "Edit profile",
    subtitle: "Update your name, mobile, and other personal details.",
    webContext: "Web profile editor (`/trainee/profile` / `/trainer/profile`).",
    allowedRoles: [AccountType.TRAINER, AccountType.TRAINEE],
  },
  {
    id: "professionalProfile",
    title: "Professional profile",
    subtitle: "Certificates, work experience, and education.",
    webContext: "Trainer credentials on profile.",
    allowedRoles: [AccountType.TRAINER],
  },
  {
    id: "reportIssue",
    title: "Report an issue",
    subtitle:
      "Pick a session and report a technical issue or request a refund",
    webContext: "Web Contact Us → Report Technical / Refund (`POST /user/raise-concern`).",
    allowedRoles: [AccountType.TRAINER, AccountType.TRAINEE],
  },
  {
    id: "supportChat",
    title: "Chat with support",
    subtitle:
      "Talk to a NetQwix team-member in a chat. Reuses the in-app chat infra so context follows you.",
    webContext: "Mobile-only live-chat shim on top of `/chat` conversations.",
    allowedRoles: [AccountType.TRAINER, AccountType.TRAINEE],
  },
  {
    id: "deleteAccount",
    title: "Delete account",
    subtitle:
      "Two-step delete with a 15-day support-restore window before everything is permanently removed.",
    webContext: "Mobile-only: backend: POST /user/me/deletion/request + confirm.",
    allowedRoles: [AccountType.TRAINER, AccountType.TRAINEE],
  },
  {
    id: "hibernateAccount",
    title: "Pause account",
    subtitle:
      "Take a break: sign out, hide from search, and come back later with a one-time wake-up code.",
    webContext: "Mobile-only: backend: POST /user/me/hibernate/request + confirm.",
    allowedRoles: [AccountType.TRAINER, AccountType.TRAINEE],
  },
  {
    id: "trainerPromoCodes",
    title: "Promo codes",
    subtitle: "Share discounts for your sessions. Discounts come from your Expert payout.",
    webContext: "Trainer-owned promos (`/trainer/promo-codes`).",
    allowedRoles: [AccountType.TRAINER],
  },
  {
    id: "trainerReviews",
    title: "Your reviews",
    subtitle: "Ratings and written feedback from trainees after sessions.",
    webContext: "Mobile-only: GET /trainer/my-stats reviews list.",
    allowedRoles: [AccountType.TRAINER],
    hasOwnHeader: true,
  },
  {
    id: "education",
    title: "Learn",
    subtitle: "Guides, PDFs and how-to videos for coaches.",
    webContext: "Coach education library: GET /education/resources (managed in nq-admin).",
    allowedRoles: [AccountType.TRAINER],
    hasOwnHeader: true,
  },
  {
    id: "trainerInsights",
    title: "Insights",
    subtitle: "Profile views, bookings, earnings and NetQwix growth tips.",
    webContext: "/dashboard/insights: GET /trainer/insights (tiers follow locker plan analyticsLevel).",
    allowedRoles: [AccountType.TRAINER],
    hasOwnHeader: true,
  },
] as const;

export function shellSurfacesForRoles(accountType: string | null): ShellSurfaceMeta[] {
  if (!accountType) return [];
  const role = accountType as AccountTypeValue;
  return SHELL_SURFACES.filter((s) => s.allowedRoles.includes(role));
}

export function shellSurfaceById(
  id: ShellSurfaceMeta["id"]
): ShellSurfaceMeta | undefined {
  return SHELL_SURFACES.find((s) => s.id === id);
}
