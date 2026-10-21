import { mmkvHotStorage } from "../../../../lib/storage/mmkvHotStorage";

export type LastUploadCategory = { categoryId: string; subcategoryId: string };

const keyFor = (userId: string | null | undefined) => `prefs:last_upload_category:${userId ?? "anon"}`;

/** Sport/subcategory the user picked on their previous locker upload (per account). */
export function readLastUploadCategory(userId: string | null | undefined): LastUploadCategory | null {
  try {
    const raw = mmkvHotStorage.getString(keyFor(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastUploadCategory>;
    if (!parsed?.categoryId) return null;
    return { categoryId: String(parsed.categoryId), subcategoryId: String(parsed.subcategoryId ?? "") };
  } catch {
    return null;
  }
}

export function writeLastUploadCategory(
  userId: string | null | undefined,
  value: LastUploadCategory
): void {
  if (!value.categoryId) return;
  try {
    mmkvHotStorage.set(keyFor(userId), JSON.stringify(value));
  } catch {
    /* best-effort convenience only */
  }
}
