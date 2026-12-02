import AsyncStorage from "@react-native-async-storage/async-storage";
import { apiClient } from "../../api/client";
import { API_ROUTES } from "../../config/apiRoutes";
import { track } from "../../lib/analytics";
import { mergeNudgeState, type NudgeState, type UpgradeDecision } from "./upgradeNudge";

const keyFor = (userId: string) => `@netqwix:upgradeNudge.v1:${userId}`;

type Local = NudgeState & { firstSeenAt: number | null };
const EMPTY: Local = { lastShownAt: null, dismissedAt: {}, firstSeenAt: null };

export async function loadLocal(userId: string): Promise<Local> {
  try {
    const raw = await AsyncStorage.getItem(keyFor(userId));
    return raw ? { ...EMPTY, ...JSON.parse(raw) } : { ...EMPTY };
  } catch {
    return { ...EMPTY };
  }
}

async function save(userId: string, s: Local): Promise<void> {
  try {
    await AsyncStorage.setItem(keyFor(userId), JSON.stringify(s));
  } catch {
    /* noop */
  }
}

async function fetchServer(): Promise<NudgeState | null> {
  try {
    const res = await apiClient.get(API_ROUTES.analytics.planNudgeState);
    const d = res?.data?.data;
    if (!d || typeof d !== "object") return null;
    return {
      lastShownAt: typeof d.lastShownAt === "number" ? d.lastShownAt : null,
      dismissedAt: d.dismissedAt && typeof d.dismissedAt === "object" ? d.dismissedAt : {},
    };
  } catch {
    return null;
  }
}

/** Local + server memory merged (stricter wins) and the first time we saw this install. */
export async function loadNudgeState(
  userId: string,
  now: number = Date.now()
): Promise<{ state: NudgeState; firstSeenAt: number }> {
  const local = await loadLocal(userId);
  let firstSeenAt = local.firstSeenAt;
  if (!firstSeenAt) {
    firstSeenAt = now;
    await save(userId, { ...local, firstSeenAt });
  }
  const merged = mergeNudgeState(
    { lastShownAt: local.lastShownAt, dismissedAt: local.dismissedAt },
    await fetchServer()
  );
  return { state: merged, firstSeenAt };
}

type Meta = { surface: string; planId?: string | null };

export async function recordShown(userId: string, d: UpgradeDecision, meta: Meta, now: number = Date.now()) {
  if (!d.urgent) {
    const local = await loadLocal(userId);
    await save(userId, { ...local, lastShownAt: now });
  }
  track("plan_nudge_shown", {
    props: { trigger: d.trigger, urgent: d.urgent, suggestedPlanId: d.suggestedPlanId, ...meta },
  });
}

export async function recordDismissed(userId: string, d: UpgradeDecision, meta: Meta, now: number = Date.now()) {
  const local = await loadLocal(userId);
  await save(userId, { ...local, dismissedAt: { ...local.dismissedAt, [d.trigger]: now } });
  track("plan_nudge_dismissed", { props: { trigger: d.trigger, ...meta } });
}

export function recordClicked(d: UpgradeDecision, meta: Meta) {
  track("plan_nudge_clicked", {
    props: { trigger: d.trigger, urgent: d.urgent, suggestedPlanId: d.suggestedPlanId, ...meta },
  });
}
