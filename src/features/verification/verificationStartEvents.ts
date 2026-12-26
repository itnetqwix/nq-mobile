/** "Start verification" is tapped deep inside Home; the root navigator owns the wizard. */
const listeners = new Set<() => void>();

export function onVerificationStartRequested(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function requestVerificationStart() {
  for (const l of listeners) l();
}
