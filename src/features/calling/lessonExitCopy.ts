/**
 * Departure / leave-lesson copy — keeps hangup, confirm, and partner modal aligned
 * with backend timer policy: a deliberate leave pauses the timer for either role, and the
 * pause holds after "Stay in lesson" until the leaver is back.
 */

import { ROLE_LABEL, yourPartnerRole } from "../../lib/intl/terminology";
import type { LessonEndBlock } from "../../lib/sessions/sessionUtils";

export type DepartureRole = "trainer" | "trainee";

export function leaveLessonHangupLabel(isTrainer: boolean): string {
  return isTrainer ? "Leave" : "Leave lesson";
}

export function leaveLessonConfirmTitle(): string {
  return "Leave lesson?";
}

/** Confirm dialog body when the local user initiates hangup. */
export function leaveLessonConfirmBody(isTrainer: boolean): string {
  if (isTrainer) {
    return `You'll leave the call. ${capitalize(yourPartnerRole(true))} can keep the booking until the scheduled end (the timer pauses while you're away) or end the lesson for both of you now.`;
  }
  return `You'll leave the call. ${capitalize(yourPartnerRole(false))} can keep the booking until the scheduled end (the timer pauses while you're away) or end the lesson for both of you now.`;
}

export function leaveLessonConfirmPrimary(): string {
  return "Leave";
}

export function leaveLessonConfirmCancel(): string {
  return "Stay";
}

function departedRolePhrase(departedRole: DepartureRole, isTrainer: boolean): string {
  if (departedRole === "trainer") return `your ${ROLE_LABEL.expert}`;
  return isTrainer ? `your ${ROLE_LABEL.enthusiast}` : "your partner";
}

/** Backend placeholders when the leaver has no profile name. */
const GENERIC_DEPARTED_NAMES = new Set(["", "partner", "coach", "trainee", "expert", "enthusiast"]);

/** Partner modal — person who did not hang up. Names who left: "Larry left the lesson". */
export function departureModalTitle(args: {
  departedDisplayName: string;
  departedRole: DepartureRole;
  isTrainer: boolean;
}): string {
  const name = args.departedDisplayName.trim();
  if (GENERIC_DEPARTED_NAMES.has(name.toLowerCase())) {
    return `${capitalize(departedRolePhrase(args.departedRole, args.isTrainer))} left the lesson`;
  }
  return `${name.split(/\s+/)[0]} left the lesson`;
}

export function departureModalBody(args: {
  departedDisplayName: string;
  departedRole: DepartureRole;
  isTrainer: boolean;
}): string {
  const rolePhrase = departedRolePhrase(args.departedRole, args.isTrainer);
  const name = args.departedDisplayName.trim();
  const who = GENERIC_DEPARTED_NAMES.has(name.toLowerCase())
    ? capitalize(rolePhrase)
    : `${name} (${rolePhrase})`;
  // Departure prompts only follow an intentional leave; network drops use the reconnect banner.
  return `${who} left the call on their side. What do you want to do?`;
}

/**
 * Why they left, from the reason they picked on the way out (backend early-end codes).
 * Codes that describe the *other* person (e.g. "coach not responsive") are not shown
 * to that person — null means no reason line.
 */
export function departureReasonLine(
  reasonCode: string | null | undefined,
  reasonText?: string | null
): string | null {
  switch (reasonCode) {
    case "technical_issue":
      return "Reason: technical issue (connection, audio or video).";
    case "scheduling_conflict":
      return "Reason: scheduling conflict.";
    case "session_completed_early":
      return "Reason: they finished the lesson early.";
    case "other": {
      const text = reasonText?.trim();
      return text ? `Reason: “${text}”` : null;
    }
    default:
      return null;
  }
}

export function departureStayHint(departedRole: DepartureRole): string {
  if (departedRole === "trainer") {
    return "Stay in lesson — the timer stays paused until they rejoin or the booked time ends. If they don't return within about 2 minutes, you can report a concern.";
  }
  return "Stay in lesson — the timer stays paused until they rejoin. The lesson still closes at the booked end time.";
}

export function departureStayLabel(): string {
  return "Stay in lesson";
}

export function departureEndLabel(): string {
  return "End lesson";
}

export function departureEndHint(): string {
  return "End lesson — finishes the booking for both of you now.";
}

export function initiatorWaitingTitle(): string {
  return "Waiting for your partner";
}

export function initiatorWaitingBody(isTrainer: boolean): string {
  if (isTrainer) {
    return `${capitalize(yourPartnerRole(true))} can stay until the scheduled end (timer is paused while you're away) or end the lesson for both of you. You'll continue to wrap-up once they choose, or when the booked window ends.`;
  }
  return `${capitalize(yourPartnerRole(false))} can stay until the scheduled end (timer is paused while you're away) or end the lesson for both of you. You'll continue once they choose, or when the booked window ends.`;
}

function notStartedReason(): string {
  return "This lesson has not started yet, so it cannot be ended.";
}

/** Leave dialog body when there is no lesson to end yet. */
export function leaveUnendedBody(block: LessonEndBlock, isTrainer: boolean): string {
  const why =
    block === "not_started"
      ? notStartedReason()
      : `${capitalize(yourPartnerRole(isTrainer))} has not joined, so there is no lesson to end.`;
  return `${why} You can leave now and rejoin from your sessions while the booked time is open.`;
}

/** Replaces the End choice when the partner left before the start time. */
export function departureNotStartedHint(): string {
  return notStartedReason();
}

export function partnerStayedTitle(): string {
  return "Partner chose to stay";
}

export function partnerStayedBody(isTrainer: boolean): string {
  // isTrainer here = local user is trainer (the one who left, seeing this banner).
  if (isTrainer) {
    return `${capitalize(yourPartnerRole(true))} kept the booking open. The timer is paused until you rejoin or the scheduled end. Leave now, or rejoin later from your schedule.`;
  }
  return `${capitalize(yourPartnerRole(false))} kept the booking open. The timer is paused until you rejoin or the scheduled end. Leave now, or rejoin later from your schedule.`;
}

export function partnerStayedLeaveLabel(): string {
  return "Leave lesson";
}

/** Shown to the side still in the lesson. `name` is the one who left. */
export function waitingAfterDeclineTitle(name: string): string {
  return `Waiting for ${name} to rejoin`;
}

/** Toast for the partner who just chose Stay (still on the call). */
export function stayedActiveToastBody(isTrainerStaying: boolean): string {
  if (isTrainerStaying) {
    return "The timer stays paused until they rejoin or the scheduled end. They can rejoin from their schedule.";
  }
  return `Timer paused until your ${ROLE_LABEL.expert} rejoins or the booked time ends.`;
}

/** Toast for the leaver when partner chose Stay. */
export function partnerChoseStayToastBody(isTrainerLeaver: boolean): string {
  return `${capitalize(yourPartnerRole(isTrainerLeaver))} chose to stay. Timer is paused until you rejoin or the booked end.`;
}

function capitalize(s: string): string {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1);
}
