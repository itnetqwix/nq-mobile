import { canHandOffPlanToWeb } from "../../../config/storePolicy";
import type { StoragePlanInfo } from "../../home/api/homeApi";
import { waitCopyKeys, type WaitPromptId } from "../../plans/handoffFlow";
import type { PlanHandoffTarget } from "../../plans/planHandoff";

/**
 * What the Settings plan card says and offers. `managePlanInfo` never looks at the platform, so
 * iOS and Android show the same facts; only `managePlanActions` does, and it is empty on iOS
 * (Apple 3.1.1: no button, link or price to buy).
 */

export type ManagePlanStatus = "active" | "notRenewing" | "paymentFailed" | "renewalFailed" | "ended";

export type ManagePlanInfo = {
  planLabel: string;
  quotaBytes: number;
  /** `null`: nothing is billed (Free, admin grant). */
  interval: "monthly" | "yearly" | "one_time" | null;
  status: ManagePlanStatus;
  date: { kind: "renewsOn" | "endsOn" | "accessUntil" | "endedOn"; iso: string } | null;
  /** Only set when a charge will really happen: never a price to buy. */
  nextCharge: { amountCents: number; currency: string } | null;
  paidWith: "card" | "wallet" | null;
  /** `null`: auto-renew does not apply. */
  autoRenew: boolean | null;
};

const isFreePlan = (info: StoragePlanInfo) => (info.planId || "free") === "free";
const isPastDue = (info: StoragePlanInfo) => info.billingStatus === "past_due" || info.state === "past_due";
const isAutoRenewOn = (info: StoragePlanInfo) => info.autopay?.enabled ?? !!info.renews;
const canKeepPlan = (info: StoragePlanInfo) => info.actions?.canResume ?? !!info.cancelAtPeriodEnd;

function statusOf(info: StoragePlanInfo): ManagePlanStatus {
  if (isFreePlan(info)) return info.continuePrompt?.kind === "ended" ? "ended" : "active";
  if (isPastDue(info)) return "paymentFailed";
  if (info.continuePrompt?.kind === "autopay_failed") return "renewalFailed";
  return !isAutoRenewOn(info) && info.periodEnd ? "notRenewing" : "active";
}

function dateOf(info: StoragePlanInfo, status: ManagePlanStatus): ManagePlanInfo["date"] {
  const row = (kind: NonNullable<ManagePlanInfo["date"]>["kind"], iso: string | null | undefined) =>
    iso ? { kind, iso } : null;
  if (status === "ended") return row("endedOn", info.lapsedAt);
  if (isFreePlan(info)) return null;
  if (status === "paymentFailed") return row("accessUntil", info.graceEndsAt);
  if (status === "active" && isAutoRenewOn(info)) return row("renewsOn", info.autopay?.nextChargeAt ?? info.periodEnd);
  return row("endsOn", info.periodEnd);
}

function nextChargeOf(info: StoragePlanInfo): ManagePlanInfo["nextCharge"] {
  if (!info.autopay?.enabled) return null;
  let amountCents = info.autopay.amountCents;
  // The server quotes the current plan; a scheduled change is billed at the new plan's price.
  const change = info.scheduledChange;
  if (change) {
    const next = info.plans.find((p) => p.id === change.plan);
    const price = (change.interval ?? info.billingInterval) === "yearly" ? next?.yearlyPrice : next?.monthlyPrice;
    amountCents = price == null ? null : Math.round(price * 100);
  }
  return amountCents ? { amountCents, currency: info.currency || "USD" } : null;
}

export function managePlanInfo(info: StoragePlanInfo): ManagePlanInfo {
  const free = isFreePlan(info);
  const status = statusOf(info);
  const billed = !free && info.lastPaymentMethod !== "admin";
  const method = info.autopay?.method;
  const paidBy = method === "card" || method === "wallet" ? method : info.lastPaymentMethod;
  const interval = info.billingInterval;
  return {
    planLabel: info.planLabel || "Free",
    quotaBytes: info.quotaBytes,
    interval: billed && (interval === "monthly" || interval === "yearly" || interval === "one_time") ? interval : null,
    status,
    date: dateOf(info, status),
    nextCharge: free ? null : nextChargeOf(info),
    paidWith: !free && (paidBy === "card" || paidBy === "wallet") ? paidBy : null,
    autoRenew: free || (!info.periodEnd && !isAutoRenewOn(info)) ? null : isAutoRenewOn(info),
  };
}

export type ManagePlanActionId =
  | "updatePayment"
  | "keepPlan"
  | "renew"
  | "turnOnAutoRenew"
  | "manageAutoRenew"
  | "billing"
  | "changePlan"
  | "choosePlan";

export type ManagePlanAction = { id: ManagePlanActionId; target: PlanHandoffTarget };

const ACTION: Record<ManagePlanActionId, ManagePlanAction> = {
  updatePayment: { id: "updatePayment", target: "billing" },
  // On the web a cancelled plan is kept by switching auto-renew back on; `renew` has nothing to sell it.
  keepPlan: { id: "keepPlan", target: "autopay" },
  renew: { id: "renew", target: "renew" },
  turnOnAutoRenew: { id: "turnOnAutoRenew", target: "autopay" },
  manageAutoRenew: { id: "manageAutoRenew", target: "autopay" },
  billing: { id: "billing", target: "billing" },
  changePlan: { id: "changePlan", target: "plans" },
  choosePlan: { id: "choosePlan", target: "plans" },
};

/** Buttons in display order, most important first. Always empty where the web handoff is not allowed. */
export function managePlanActions(info: StoragePlanInfo, platformOs: string | null | undefined): ManagePlanAction[] {
  if (!canHandOffPlanToWeb(platformOs)) return [];

  const status = statusOf(info);
  if (isFreePlan(info)) {
    // Same page as the "your plan ended" sheet for someone who just lapsed.
    return [status === "ended" ? { ...ACTION.choosePlan, target: "renew" } : ACTION.choosePlan];
  }

  const out: ManagePlanAction[] = [];
  const failed = status === "paymentFailed";
  const on = isAutoRenewOn(info);
  const canToggle = !!info.autopay?.canToggle;

  if (failed) out.push(ACTION.updatePayment);
  if (canKeepPlan(info)) out.push(ACTION.keepPlan);
  else {
    if (!failed && (status === "renewalFailed" || (!on && info.periodEnd))) out.push(ACTION.renew);
    if (canToggle) out.push(on ? ACTION.manageAutoRenew : ACTION.turnOnAutoRenew);
  }
  if (!failed) {
    if (info.actions?.canManageBilling) out.push(ACTION.billing);
    out.push(ACTION.changePlan);
  }
  return out;
}

/**
 * Identity of the plan as billed, for `waitReducer`: after a trip to the website, the same id
 * means nothing has changed yet. Usage is left out because it moves on its own.
 */
export function planWaitId(info: StoragePlanInfo): WaitPromptId {
  return {
    kind: info.continuePrompt?.kind ?? "renews_soon",
    periodKey: [
      info.planId,
      info.billingInterval,
      info.periodEnd,
      info.billingStatus,
      canKeepPlan(info),
      isAutoRenewOn(info),
      info.scheduledChange?.plan,
    ].join("|"),
    autopay: isAutoRenewOn(info),
  };
}

/** Payment wording only when the page opened to take a payment; looking at invoices is not one. */
export function settingsWaitCopyKeys(phase: "waiting" | "slow", target: PlanHandoffTarget, info: StoragePlanInfo) {
  const paying =
    target === "renew" || (target === "billing" && isPastDue(info)) || (target === "plans" && isFreePlan(info));
  return waitCopyKeys(phase, paying ? target : "autopay");
}
