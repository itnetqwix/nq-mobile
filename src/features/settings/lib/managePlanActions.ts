import { canHandOffPlanToWeb } from "../../../config/storePolicy";
import type { StoragePlanInfo } from "../../home/api/homeApi";
import { waitCopyKeys, type WaitPromptId } from "../../plans/handoffFlow";
import type { PlanHandoffTarget } from "../../plans/planHandoff";

/**
 * What the Settings plan card says and offers.
 * - `managePlanInfo`: the facts, same on every platform.
 * - `managePlanControls`: stopping a charge or undoing a change. Not purchases, so they work in
 *   the app on every platform.
 * - `managePlanActions`: anything that leads to a payment. Opens the website, Android only; empty
 *   on iOS (Apple 3.1.1: no button, link or price to buy).
 */

export type ManagePlanStatus = "active" | "notRenewing" | "paymentFailed" | "renewalFailed" | "ended";

export type ManagePlanInfo = {
  planLabel: string;
  quotaBytes: number;
  /** `null`: nothing is billed (Free, admin grant). */
  interval: "monthly" | "yearly" | "one_time" | null;
  status: ManagePlanStatus;
  date: { kind: "renewsOn" | "endsOn" | "accessUntil" | "endedOn"; iso: string } | null;
  /** Only set when the server has a charge scheduled (not after a failed one): never a price to buy. */
  nextCharge: { amountCents: number; currency: string } | null;
  paidWith: "card" | "wallet" | null;
  /** `null`: auto-renew does not apply. */
  autoRenew: boolean | null;
};

const isFreePlan = (info: StoragePlanInfo) => (info.planId || "free") === "free";
const isPastDue = (info: StoragePlanInfo) => info.billingStatus === "past_due" || info.state === "past_due";
const isAutoRenewOn = (info: StoragePlanInfo) => info.autopay?.enabled ?? !!info.renews;
const canResumePlan = (info: StoragePlanInfo) => info.actions?.canResume ?? !!info.cancelAtPeriodEnd;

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
  if (!info.autopay?.enabled || !info.autopay.nextChargeAt) return null;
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
    nextCharge: free || status === "renewalFailed" || status === "paymentFailed" ? null : nextChargeOf(info),
    paidWith: !free && (paidBy === "card" || paidBy === "wallet") ? paidBy : null,
    autoRenew: free || (!info.periodEnd && !isAutoRenewOn(info)) ? null : isAutoRenewOn(info),
  };
}

export type ManagePlanControl = "keepCurrentPlan" | "resumePlan" | "turnOffAutoRenew" | "cancelPlan";

export const CONTROL_LABEL: Record<ManagePlanControl, string> = {
  keepCurrentPlan: "plans.manage.keepCurrent",
  resumePlan: "plans.renew.resume",
  turnOffAutoRenew: "plans.manage.turnOffAutoRenew",
  cancelPlan: "plans.manage.cancelPlan",
};

export function managePlanControls(info: StoragePlanInfo): ManagePlanControl[] {
  const out: ManagePlanControl[] = [];
  if (info.scheduledChange) out.push("keepCurrentPlan");
  if (canResumePlan(info)) out.push("resumePlan");
  if (info.autopay?.canToggle) {
    if (info.autopay.enabled) out.push("turnOffAutoRenew");
  } else if (info.actions?.canCancel) out.push("cancelPlan");
  return out;
}

export type ManagePlanAction = {
  id: "updatePayment" | "renew" | "turnOnAutoRenew" | "billing" | "changePlan" | "choosePlan";
  target: PlanHandoffTarget;
  labelKey: string;
};

const ACTION: Record<ManagePlanAction["id"], ManagePlanAction> = {
  updatePayment: { id: "updatePayment", target: "billing", labelKey: "plans.continue.updatePayment" },
  renew: { id: "renew", target: "renew", labelKey: "plans.continue.renew" },
  turnOnAutoRenew: { id: "turnOnAutoRenew", target: "autopay", labelKey: "plans.manage.turnOnAutoRenew" },
  billing: { id: "billing", target: "billing", labelKey: "plans.manage.billingInvoices" },
  changePlan: { id: "changePlan", target: "plans", labelKey: "plans.manage.changePlan" },
  choosePlan: { id: "choosePlan", target: "plans", labelKey: "plans.continue.choosePlan" },
};

/** Buttons in display order, most important first. Always empty where the web handoff is not allowed. */
export function managePlanActions(info: StoragePlanInfo, platformOs: string | null | undefined): ManagePlanAction[] {
  if (!canHandOffPlanToWeb(platformOs)) return [];

  const status = statusOf(info);
  if (isFreePlan(info)) {
    // Same page as the "your plan ended" sheet for someone who just lapsed.
    return [status === "ended" ? { ...ACTION.choosePlan, target: "renew" } : ACTION.choosePlan];
  }

  if (status === "paymentFailed") return [ACTION.updatePayment];

  const out: ManagePlanAction[] = [];
  const on = isAutoRenewOn(info);
  // A cancelled plan is resumed in the app (`managePlanControls`); there is nothing to buy.
  if (!canResumePlan(info)) {
    if (status === "renewalFailed" || (!on && info.periodEnd)) out.push(ACTION.renew);
    if (!on && info.autopay?.canToggle) out.push(ACTION.turnOnAutoRenew);
  }
  if (info.actions?.canManageBilling) out.push(ACTION.billing);
  out.push(ACTION.changePlan);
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
      canResumePlan(info),
      isAutoRenewOn(info),
      info.scheduledChange?.plan,
    ].join("|"),
    autopay: isAutoRenewOn(info),
  };
}

const isPaying = (target: PlanHandoffTarget, info: StoragePlanInfo) =>
  target === "renew" || (target === "billing" && isPastDue(info));

/** Browsing plans or invoices changes nothing by itself: on return, go straight back to the buttons. */
export function settingsExpectsChange(target: PlanHandoffTarget, info: StoragePlanInfo): boolean {
  return target === "autopay" || isPaying(target, info);
}

/** Payment wording only when the page opened to take a payment. */
export function settingsWaitCopyKeys(phase: "waiting" | "slow", target: PlanHandoffTarget, info: StoragePlanInfo) {
  return waitCopyKeys(phase, isPaying(target, info) ? target : "autopay");
}
