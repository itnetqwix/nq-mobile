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
        ? `${plan.label} teaching locker — ${storageLabel}.`
        : `${plan.label} locker & recording — ${storageLabel}.`,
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

export function currentPlanRecordingCopy(opts: {
  recordingEnabled?: boolean;
  recordingQualityLabel?: string | null;
  isTrainer?: boolean;
}): string {
  const quality = opts.recordingQualityLabel;
  if (opts.recordingEnabled) {
    const tier = quality ? ` up to ${quality}` : "";
    return opts.isTrainer
      ? `Live recording${tier} into your teaching locker when you choose Record in a lesson.`
      : `Live recording included${quality ? ` (${quality})` : ""} — Record during a lesson; saved only to your locker.`;
  }
  return opts.isTrainer
    ? "Upgrade to Plus for a larger teaching locker and live lesson recording."
    : "Upgrade to Plus to record live lessons into your locker.";
}
