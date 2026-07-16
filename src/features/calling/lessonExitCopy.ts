/**
 * Departure / leave-lesson copy — keeps hangup, confirm, and partner modal aligned
 * with backend timer policy (trainer leave pauses; trainee leave does not).
 */

import { ROLE_LABEL, yourPartnerRole } from "../../lib/intl/terminology";

export type DepartureRole = "trainer" | "trainee";

export function leaveLessonHangupLabel(_isTrainer: boolean): string {
  // Both roles initiate the same asymmetric departure — Leave, not End-for-all.
  return "Leave lesson";
}

export function leaveLessonConfirmTitle(): string {
  return "Leave lesson?";
}

/** Confirm dialog body when the local user initiates hangup. */
export function leaveLessonConfirmBody(isTrainer: boolean): string {
  if (isTrainer) {
    return `You'll leave the call. ${capitalize(yourPartnerRole(true))} can keep the booking until the scheduled end (the timer pauses while you're away) or end the lesson for both of you now.`;
  }
  return `You'll leave the call. ${capitalize(yourPartnerRole(false))} can keep the booking until the scheduled end (booked time keeps counting) or end the lesson for both of you now.`;
}

export function leaveLessonConfirmPrimary(): string {
  return "Leave";
}

export function leaveLessonConfirmCancel(): string {
  return "Stay";
}

/** Partner modal — person who did not hang up. */
export function departureModalTitle(): string {
  return "Partner left the call";
}

export function departureModalBody(args: {
  departedDisplayName: string;
  departedRole: DepartureRole;
  isTrainer: boolean;
}): string {
  // Prefer the person's name; role noun only clarifies when needed.
  const rolePhrase =
    args.departedRole === "trainer"
      ? `your ${ROLE_LABEL.expert}`
      : args.isTrainer
        ? `your ${ROLE_LABEL.enthusiast}`
        : "your partner";
  return `${args.departedDisplayName} (${rolePhrase}) left the call. What do you want to do?`;
}

export function departureStayHint(departedRole: DepartureRole): string {
  if (departedRole === "trainer") {
    return "Stay in lesson — the timer stays paused until they rejoin or the booked time ends. If they don't return within about 2 minutes, you can report a concern.";
  }
  return "Stay in lesson — booked time keeps counting until the scheduled end. They can rejoin until the rejoin window closes.";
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
  return `${capitalize(yourPartnerRole(false))} can stay until the scheduled end (booked time keeps counting) or end the lesson for both of you. You'll continue once they choose, or when the booked window ends.`;
}

export function partnerStayedTitle(): string {
  return "Partner chose to stay";
}

export function partnerStayedBody(isTrainer: boolean): string {
  // isTrainer here = local user is trainer (the one who left, seeing this banner).
  if (isTrainer) {
    return `${capitalize(yourPartnerRole(true))} kept the booking open. The timer is paused until you rejoin or the scheduled end. Leave now, or rejoin later from your schedule.`;
  }
  return `${capitalize(yourPartnerRole(false))} kept the booking open. Booked time keeps counting until the scheduled end. Leave now, or rejoin later from your schedule.`;
}

export function partnerStayedLeaveLabel(): string {
  return "Leave lesson";
}

export function waitingAfterDeclineTitle(isTrainer: boolean): string {
  return isTrainer
    ? `${capitalize(ROLE_LABEL.enthusiast)} chose to stay`
    : `Waiting for ${ROLE_LABEL.expert.toLowerCase()} to rejoin`;
}

/** Toast for the partner who just chose Stay (still on the call). */
export function stayedActiveToastBody(isTrainerStaying: boolean): string {
  if (isTrainerStaying) {
    return "Booked time keeps counting until the scheduled end. They can rejoin from their schedule.";
  }
  return `Timer paused until your ${ROLE_LABEL.expert} rejoins or the booked time ends.`;
}

/** Toast for the leaver when partner chose Stay. */
export function partnerChoseStayToastBody(isTrainerLeaver: boolean): string {
  if (isTrainerLeaver) {
    return `${capitalize(yourPartnerRole(true))} chose to stay. Timer is paused until you rejoin or the booked end.`;
  }
  return `${capitalize(yourPartnerRole(false))} chose to stay. Booked time keeps counting until the scheduled end.`;
}

function capitalize(s: string): string {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1);
}
