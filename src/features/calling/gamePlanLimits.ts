/**
 * Game Plan text limits. The PDF cover/frame layout is sized for short headings, so
 * every entry path (typing, restored drafts, server hydrate, save/PDF) clamps to these.
 */
export const GAME_PLAN_TITLE_MAX = 20;
export const GAME_PLAN_FRAME_TITLE_MAX = 35;
export const GAME_PLAN_NOTES_MAX = 100;

/** Strip control characters (incl. newlines) from single-line fields only when asked. */
export function clampGamePlanField(
  value: string | null | undefined,
  max: number,
  opts?: { singleLine?: boolean }
): string {
  let s = String(value ?? "");
  s = s.replace(opts?.singleLine ? /[\u0000-\u001F\u007F]+/g : /[\u0000-\u0009\u000B-\u001F\u007F]+/g, " ");
  return s.length > max ? s.slice(0, max) : s;
}

type TitledItem = { title?: string; description?: string };

/** Clamp each screenshot's title / notes, leaving every other field untouched. */
export function clampGamePlanItem<T extends TitledItem>(item: T): T {
  const title = clampGamePlanField(item.title, GAME_PLAN_FRAME_TITLE_MAX, { singleLine: true });
  const description = clampGamePlanField(item.description, GAME_PLAN_NOTES_MAX);
  if (title === (item.title ?? "") && description === (item.description ?? "")) return item;
  return { ...item, title, description };
}

export function clampGamePlanItems<T extends TitledItem>(items: T[]): T[] {
  return items.map(clampGamePlanItem);
}
