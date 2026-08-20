/** Client defaults matching nq-backend-main/src/config/sessionExtension.ts */
export const EXTEND_PROMPT_SECONDS = 600;
export const PAYMENT_WINDOW_SECONDS = 30;
export const TRAINER_RESPOND_SECONDS = 45;

export function secondsUntil(iso: string | null | undefined, now = Date.now()): number {
  if (!iso) return 0;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return 0;
  return Math.max(0, Math.ceil((t - now) / 1000));
}
