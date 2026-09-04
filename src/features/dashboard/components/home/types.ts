import type { AccountTypeValue } from "../../../../constants/accountType";
import { type IconName } from "@/components/ui";

export type LockerTileId = "clips" | "gamePlans" | "sessionRecordings" | "savedLessons" | "invite";

export type LockerTileConfig = {
  id: LockerTileId;
  title: string;
  subtitle: string;
  icon: IconName;
  /** Accent palette for icon badge */
  accent: "navy" | "sky" | "amber" | "violet";
  roles: readonly AccountTypeValue[];
};

export type SessionPreviewProps = {
  session: Record<string, unknown>;
  accountType: string | null;
  onPress?: () => void;
};
