/** Client defaults matching nq-backend-main/src/config/sessionExtension.ts */
export const EXTEND_PROMPT_SECONDS = 600;
/** Warm options/quotes this many seconds before the real extend window opens. */
export const EXTEND_PREFETCH_LEAD_SECONDS = 60;
export const PAYMENT_WINDOW_SECONDS = 60;
export const TRAINER_RESPOND_SECONDS = 45;

/** Warm when inside the real window, or within the lead seconds before it. */
export function shouldWarmExtensionPicker(
  remainingSeconds: number | null,
  promptSeconds = EXTEND_PROMPT_SECONDS,
  leadSeconds = EXTEND_PREFETCH_LEAD_SECONDS
): boolean {
  if (remainingSeconds == null) return true;
  return remainingSeconds <= promptSeconds + leadSeconds;
}

export function secondsUntil(iso: string | null | undefined, now = Date.now()): number {
  if (!iso) return 0;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return 0;
  return Math.max(0, Math.ceil((t - now) / 1000));
}
