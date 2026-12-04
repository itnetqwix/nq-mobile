/**
 * Screens where session replay is paused: private conversations and money screens.
 * Live lessons are paused separately (see setPostHogLiveLessonActive).
 *
 * ponytail: matches on route name because the screen registry has no "private" flag. A new
 * chat/wallet screen whose name lacks these words would be recorded; add it here.
 */
const SENSITIVE_SCREEN = /chat|message|wallet|payment|checkout|storageplan|billing|security/i;

export function isSensitiveScreen(name: string | null | undefined): boolean {
  return !!name && SENSITIVE_SCREEN.test(name);
}

/** Replay runs only when neither a live lesson nor a sensitive screen is up. */
export function shouldRecord(state: { lessonActive: boolean; screen: string | null }): boolean {
  return !state.lessonActive && !isSensitiveScreen(state.screen);
}
