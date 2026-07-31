/**
 * When the annotation pen may be armed. Mirrors the web
 * `features/meeting/lib/annotationGate.ts` so both surfaces unlock alike.
 *
 * `clipsInteractive` means "the selected clip is buffered on both sides" — the
 * right gate for scrubbing or marking up a clip, since a mark placed at 0:03 is
 * meaningless if the peer has not buffered 0:03 yet.
 *
 * Marks on the live camera stage reference no clip and no timeline, so they must
 * not wait on that handshake. Gating them behind it left the pen dead on a
 * peer's tile (including live focus / fullscreen) until the clip readiness
 * handshake happened to complete, which looks like "drawing only works once the
 * webcam is on".
 */

export type AnnotationStageInput = {
  /** A clip stage is mounted with at least one playable clip. */
  hasClipStage: boolean;
  /** A live tile pulled to fill the stage (fullscreen / focus). */
  inLiveFocus: boolean;
};

/** True when the live cameras are what the pen would draw on. */
export function isLiveAnnotationStage(input: AnnotationStageInput): boolean {
  return !input.hasClipStage || input.inLiveFocus;
}

/** Whether annotation may be armed at all right now. */
export function annotationUnlocked(
  input: AnnotationStageInput & { clipsInteractive: boolean }
): boolean {
  return isLiveAnnotationStage(input) || input.clipsInteractive;
}
