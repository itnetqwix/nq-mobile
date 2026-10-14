/**
 * Only one voice note plays at a time. A player claims the "active" slot when it starts;
 * claiming pauses whichever player held it before.
 */
type Active = { id: string; pause: () => void };

let active: Active | null = null;

export function claimVoicePlayback(id: string, pause: () => void): void {
  if (active && active.id !== id) {
    try {
      active.pause();
    } catch {
      /* previous player already released */
    }
  }
  active = { id, pause };
}

export function releaseVoicePlayback(id: string): void {
  if (active?.id === id) active = null;
}
