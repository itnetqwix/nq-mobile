import { haptics } from "../haptics";

export type FeedbackTone = "success" | "error" | "info";

export type FeedbackToast = {
  id: number;
  tone: FeedbackTone;
  message: string;
  action?: { label: string; onPress: () => void };
  durationMs: number;
};

type Listener = (toast: FeedbackToast | null) => void;

let current: FeedbackToast | null = null;
let nextId = 1;
const listeners = new Set<Listener>();

function emit(toast: FeedbackToast | null) {
  current = toast;
  listeners.forEach((l) => l(toast));
}

function show(
  tone: FeedbackTone,
  message: string,
  opts?: { action?: FeedbackToast["action"]; durationMs?: number }
) {
  if (tone === "success") haptics.success();
  else if (tone === "error") haptics.error();
  else haptics.tap();
  emit({
    id: nextId++,
    tone,
    message,
    action: opts?.action,
    durationMs: opts?.durationMs ?? (opts?.action ? 5000 : 2800),
  });
}

/**
 * Non-blocking feedback for routine results (saved, sent, failed to load).
 * Keep `Alert.alert` for decisions; use `ConfirmSheet` for destructive ones.
 * Newest toast replaces the previous one.
 */
export const notify = {
  success: (message: string, opts?: Parameters<typeof show>[2]) => show("success", message, opts),
  error: (message: string, opts?: Parameters<typeof show>[2]) => show("error", message, opts),
  info: (message: string, opts?: Parameters<typeof show>[2]) => show("info", message, opts),
  dismiss: () => emit(null),
};

export function subscribeFeedback(listener: Listener): () => void {
  listeners.add(listener);
  listener(current);
  return () => {
    listeners.delete(listener);
  };
}
