/**
 * Geometry of `netqwix_logo-fulll.png` (1530x525) split into layers in `assets/logo/`.
 * Every piece keeps its original position, so stacking them at rest reproduces the logo exactly.
 * Values are in source-image pixels; `AnimatedLogo` scales them to the rendered width.
 */
export const LOGO_SOURCE = { w: 1530, h: 525 } as const;

export const LOGO_PIECES = {
  red: { x: 99, y: 12, w: 144, h: 149 },
  blue: { x: 56, y: 124, w: 111, h: 114 },
  green: { x: 175, y: 133, w: 99, h: 101 },
  hand: { x: 4, y: 227, w: 242, h: 298 },
  wordmark: { x: 256, y: 230, w: 1274, h: 269 },
} as const;

export type LogoPieceName = keyof typeof LOGO_PIECES;

/** Where the snapping fingertips sit in the source image: the stars burst out from here. */
export const LOGO_FINGERTIP = { x: 150, y: 262 } as const;

/** Centre of a piece in source pixels. */
export function pieceCenter(name: LogoPieceName): { x: number; y: number } {
  const p = LOGO_PIECES[name];
  return { x: p.x + p.w / 2, y: p.y + p.h / 2 };
}
