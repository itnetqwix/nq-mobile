import { useCallback, useEffect, useState } from "react";

export function formatLockWait(seconds: number): string {
  const sec = Math.max(0, Math.ceil(seconds));
  if (sec < 60) return `${sec} second${sec === 1 ? "" : "s"}`;
  const mins = Math.ceil(sec / 60);
  return `${mins} minute${mins === 1 ? "" : "s"}`;
}

type LockoutError = {
  retryAfterSeconds?: number;
  attemptsLeft?: number;
};

export function useLoginLockout() {
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  const [attemptsLeft, setAttemptsLeft] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const remaining = lockedUntil
    ? Math.max(0, Math.ceil((lockedUntil - now) / 1000))
    : 0;
  const locked = remaining > 0;

  useEffect(() => {
    if (!lockedUntil) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [lockedUntil]);

  useEffect(() => {
    if (lockedUntil && remaining === 0) {
      setLockedUntil(null);
    }
  }, [lockedUntil, remaining]);

  const handleError = useCallback((err: unknown): boolean => {
    const e = err as LockoutError;
    if (typeof e.attemptsLeft === "number") {
      setAttemptsLeft(e.attemptsLeft);
    }
    if (typeof e.retryAfterSeconds === "number" && e.retryAfterSeconds > 0) {
      setLockedUntil(Date.now() + e.retryAfterSeconds * 1000);
      setAttemptsLeft(0);
      return true;
    }
    return false;
  }, []);

  return { locked, remaining, attemptsLeft, handleError };
}
