/**
 * Tiny one-shot signal: "the navigation shell has mounted its first screen".
 *
 * The splash stays on top of the mounting app and only dissolves once this fires, so the user sees the
 * splash cross-fade into a fully laid-out Locker (or intro / sign-in) instead of fading to blank and
 * hard-cutting into a half-built screen. Module-level on purpose: the signal comes from inside the
 * navigation tree, the listener lives in the bootstrap gate that wraps it.
 */

let ready = false;
const listeners = new Set<() => void>();

/** Called once the NavigationContainer reports ready (first screen mounted). Idempotent. */
export function signalAppShellReady(): void {
  if (ready) return;
  ready = true;
  listeners.forEach((fn) => fn());
  listeners.clear();
}

export function isAppShellReady(): boolean {
  return ready;
}

/** Runs `fn` once the shell is ready (immediately if it already is). Returns an unsubscribe. */
export function onAppShellReady(fn: () => void): () => void {
  if (ready) {
    fn();
    return () => {};
  }
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Test-only reset. */
export function __resetAppShellReadyForTests(): void {
  ready = false;
  listeners.clear();
}

/**
 * Calls `onIdle` once the JS thread has produced `stableFrames` consecutive frames under `frameMs` (i.e. the
 * heavy first mount of the app has finished and frames are smooth again), or after `maxMs`, whichever is first.
 * Returns a cancel function.
 */
export function waitForJsIdle(
  onIdle: () => void,
  { stableFrames, frameMs, maxMs }: { stableFrames: number; frameMs: number; maxMs: number }
): () => void {
  let cancelled = false;
  let raf: number | undefined;
  let stable = 0;
  let last = Date.now();

  const finish = () => {
    if (cancelled) return;
    cancelled = true;
    if (raf !== undefined) cancelAnimationFrame(raf);
    clearTimeout(cap);
    onIdle();
  };

  const cap = setTimeout(finish, maxMs);

  const tick = () => {
    if (cancelled) return;
    const now = Date.now();
    stable = now - last <= frameMs ? stable + 1 : 0;
    last = now;
    if (stable >= stableFrames) {
      finish();
      return;
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  return () => {
    cancelled = true;
    if (raf !== undefined) cancelAnimationFrame(raf);
    clearTimeout(cap);
  };
}

let splashCalm = false;
const calmListeners = new Set<() => void>();

/** Called by the bootstrap gate when the splash goes still, right before the app mounts underneath. Idempotent. */
export function signalSplashCalm(): void {
  if (splashCalm) return;
  splashCalm = true;
  calmListeners.forEach((fn) => fn());
  calmListeners.clear();
}

/**
 * Runs non-critical start-up work (analytics SDK init, etc.) once the launch animation is over — while the
 * splash is still, just before the app mounts — so it can't steal frames from the animation. Runs
 * immediately if that moment has already passed. Returns an unsubscribe.
 */
export function whenSplashCalm(fn: () => void): () => void {
  if (splashCalm) {
    fn();
    return () => {};
  }
  calmListeners.add(fn);
  return () => {
    calmListeners.delete(fn);
  };
}

/** Test-only reset. */
export function __resetSplashCalmForTests(): void {
  splashCalm = false;
  calmListeners.clear();
}
