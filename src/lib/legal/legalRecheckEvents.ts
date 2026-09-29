/** Backend `reason_code` when booking/confirm is blocked until updated policies are accepted. */
export const LEGAL_RECONSENT_REQUIRED = "LEGAL_RECONSENT_REQUIRED";

type LegalRecheckListener = (pendingSlugs: string[]) => void;

const listeners = new Set<LegalRecheckListener>();

export function onLegalRecheck(listener: LegalRecheckListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitLegalRecheck(pendingSlugs: string[] = []) {
  for (const l of listeners) {
    try {
      l(pendingSlugs);
    } catch {
      /* ignore */
    }
  }
}
