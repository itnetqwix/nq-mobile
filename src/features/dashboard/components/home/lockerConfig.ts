import { AccountType } from "../../../../constants/accountType";
import type { LockerTileConfig } from "./types";

export const LOCKER_TILES: readonly LockerTileConfig[] = [
  {
    id: "clips",
    title: "Videos",
    subtitle: "Training videos by category",
    icon: "film-outline",
    accent: "navy",
    roles: [AccountType.TRAINER, AccountType.TRAINEE],
  },
  {
    id: "gamePlans",
    title: "Game Plans",
    subtitle: "Session reports & PDFs",
    icon: "document-text-outline",
    accent: "sky",
    roles: [AccountType.TRAINER, AccountType.TRAINEE],
  },
  {
    id: "sessionRecordings",
    title: "Session recordings",
    subtitle: "Recorded live lessons",
    icon: "videocam-outline",
    accent: "amber",
    roles: [AccountType.TRAINER, AccountType.TRAINEE],
  },
] as const;

export function lockerTilesForRole(accountType: string | null): LockerTileConfig[] {
  if (!accountType) return [];
  return LOCKER_TILES.filter((t) =>
    (t.roles as readonly string[]).includes(accountType)
  );
}
