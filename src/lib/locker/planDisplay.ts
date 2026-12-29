import { formatStorageGb } from "../storageLimits";

export type PlanDisplayRow = {
  id: string;
  label: string;
  quotaBytes: number;
  monthlyPrice: number;
  yearlyPrice: number;
  recordingEnabled?: boolean;
  recordingQualityLabel?: string | null;
  marketingFeatures?: string[];
};

export type PlanDisplayRole = "trainer" | "trainee" | "other";

export function formatPlanSubtitle(plan: PlanDisplayRow): string {
  const storage = formatStorageGb(plan.quotaBytes);
  if (plan.recordingEnabled && plan.recordingQualityLabel) {
    return `${storage} · Up to ${plan.recordingQualityLabel}`;
  }
  if (plan.recordingEnabled) {
    return `${storage} · Live recording`;
  }
  return storage;
}

export function planBullets(
  plan: PlanDisplayRow,
  role: PlanDisplayRole
): { description: string; features: string[] } {
  const storageLabel = formatStorageGb(plan.quotaBytes);
  const isTrainer = role === "trainer";

  if (Array.isArray(plan.marketingFeatures) && plan.marketingFeatures.length) {
    return {
      description: isTrainer
        ? `${plan.label} teaching locker: ${storageLabel}.`
        : `${plan.label} locker & recording: ${storageLabel}.`,
      features: [...plan.marketingFeatures],
    };
  }

  const features: string[] = [`${storageLabel} locker storage`];
  if (plan.recordingEnabled) {
    features.push(
      plan.recordingQualityLabel
        ? `Live session recording up to ${plan.recordingQualityLabel}`
        : "Live session recording into your private locker"
    );
  } else {
    features.push("No live session recording on this plan");
  }

  return {
    description: isTrainer
      ? `${plan.label} teaching locker.`
      : `${plan.label} locker & recording plan.`,
    features,
  };
}

type Translate = (key: string, vars?: Record<string, unknown>) => string;

/** `canMentionUpgrade`: `canMentionPlanUpgrade(Platform.OS)`. Without it the text only states the fact. */
export function currentPlanRecordingCopy(
  opts: {
    recordingEnabled?: boolean;
    recordingQualityLabel?: string | null;
    isTrainer?: boolean;
  },
  canMentionUpgrade: boolean,
  t: Translate
): string {
  const quality = opts.recordingQualityLabel;
  if (opts.recordingEnabled) {
    if (opts.isTrainer) {
      return quality ? t("storage.recording.trainerQuality", { quality }) : t("storage.recording.trainer");
    }
    return quality ? t("storage.recording.traineeQuality", { quality }) : t("storage.recording.trainee");
  }
  if (!canMentionUpgrade) return t("storage.recording.notIncluded");
  return t(opts.isTrainer ? "storage.recording.upgradeTrainer" : "storage.recording.upgradeTrainee");
}

export const RECOMMENDED_STORAGE_PLAN_ID = "pro_10gb";

/**
 * Text under the usage bar. The server's own message suggests upgrading, so it is only used where
 * that is allowed.
 */
export function storageUsageWarning(
  pct: number,
  serverMessage: string | null | undefined,
  canMentionUpgrade: boolean,
  t: Translate
): string | null {
  if (canMentionUpgrade) {
    if (serverMessage) return serverMessage;
    if (pct >= 95) return t("storage.warning.almostFullUpgrade");
    return pct >= 80 ? t("storage.warning.gettingFullUpgrade") : null;
  }
  if (pct >= 100) return t("plans.summary.fullInfo");
  if (pct >= 95) return t("storage.warning.almostFull");
  return pct >= 80 ? t("storage.warning.gettingFull") : null;
}

const PLAN_RANK: Record<string, number> = {
  free: 0,
  plus_5gb: 1,
  pro_10gb: 2,
  max_25gb: 3,
};

export function planChangeCta(
  currentPlanId: string | null | undefined,
  targetPlanId: string
): string {
  const cur = PLAN_RANK[String(currentPlanId || "free")] ?? 0;
  const next = PLAN_RANK[String(targetPlanId || "free")] ?? 0;
  if (next > cur) return "Upgrade";
  if (next < cur) return "Switch to this plan";
  return "Current plan";
}
