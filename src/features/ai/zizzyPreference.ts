import {
  hydrateHotStorageFallback,
  mmkvHotStorage,
} from "../../lib/storage/mmkvHotStorage";

const ZIZZY_HIDDEN_KEY = "prefs:zizzy_hidden";

export function readZizzyHiddenFromStorage(): boolean {
  return mmkvHotStorage.getString(ZIZZY_HIDDEN_KEY) === "1";
}

export function writeZizzyHiddenToStorage(hidden: boolean): void {
  mmkvHotStorage.set(ZIZZY_HIDDEN_KEY, hidden ? "1" : "0");
}

export async function hydrateZizzyHidden(): Promise<boolean> {
  await hydrateHotStorageFallback();
  return readZizzyHiddenFromStorage();
}
