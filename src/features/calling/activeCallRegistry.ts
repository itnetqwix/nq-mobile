import { useEffect, useState } from "react";

/**
 * Tracks the active native lesson call so global handlers (e.g. auth revoke)
 * can end the call gracefully before signing out.
 */

type ActiveCall = {
  sessionId: string;
  onForceEnd?: () => void;
};

type Listener = () => void;

let active: ActiveCall | null = null;
const listeners = new Set<Listener>();

function notifyListeners(): void {
  listeners.forEach((listener) => listener());
}

export function registerActiveCall(call: ActiveCall): void {
  active = call;
  notifyListeners();
}

export function unregisterActiveCall(sessionId?: string): void {
  if (!sessionId || active?.sessionId === sessionId) {
    active = null;
    notifyListeners();
  }
}

export function getActiveCall(): ActiveCall | null {
  return active;
}

export function isInActiveCall(): boolean {
  return active != null;
}

export function subscribeActiveCall(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Reactive session id while the native meeting screen is mounted. */
export function useActiveCallSessionId(): string | null {
  const [sessionId, setSessionId] = useState<string | null>(
    () => active?.sessionId ?? null
  );

  useEffect(() => subscribeActiveCall(() => {
    setSessionId(active?.sessionId ?? null);
  }), []);

  return sessionId;
}
