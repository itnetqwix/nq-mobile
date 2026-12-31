import type { TFunction } from "i18next";
import type { ShellSurfaceMeta } from "../features/dashboard/config/shellSurfaces";
import { withAppMediaTerms } from "./useAppTranslation";

const SHELL_KEYS: Record<string, string> = {
  clips: "shell.clips",
  gamePlans: "shell.gamePlans",
  sessionRecordings: "shell.sessionRecordings",
  savedLessons: "shell.savedLessons",
  invite: "shell.invite",
  notifications: "shell.notifications",
  settings: "shell.settings",
  wallet: "shell.wallet",
  transactions: "shell.transactions",
  trainerSchedule: "shell.trainerSchedule",
  editProfile: "shell.editProfile",
  reportIssue: "shell.reportIssue",
  supportChat: "shell.supportChat",
  education: "shell.education",
};

export function localizedShellTitle(t: TFunction, meta: Pick<ShellSurfaceMeta, "id" | "title">): string {
  const tt = withAppMediaTerms(t);
  const key = SHELL_KEYS[meta.id];
  return key ? tt(key, { defaultValue: meta.title }) : tt(meta.title);
}
