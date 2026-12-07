/**
 * Brief centred "done" popup for decisions (accept, reject, go online).
 * Routine saves and errors stay with `notify`.
 */
import { haptics } from "../haptics";

export type ResultTone = "success" | "declined" | "offline";

export type ResultPopup = { id: number; tone: ResultTone; title: string };

type Listener = (popup: ResultPopup) => void;

const listeners = new Set<Listener>();
let nextId = 1;

export function showResult(tone: ResultTone, title: string): void {
  if (tone === "success") haptics.success();
  else haptics.tap();
  const popup = { id: nextId++, tone, title };
  listeners.forEach((l) => l(popup));
}

export function subscribeResult(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
