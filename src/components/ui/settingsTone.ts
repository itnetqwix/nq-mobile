import { createContext, useContext } from "react";
import type { AppColors } from "../../theme";

/** Colour family for a settings section; its rows tint their icon tiles with it. */
export type SettingsTone = "blue" | "purple" | "orange" | "green" | "red" | "neutral";

export type SettingsToneColors = { fg: string; bg: string };

export function settingsToneColors(tone: SettingsTone, c: AppColors): SettingsToneColors {
  switch (tone) {
    case "purple":
      return { fg: c.accentPurple, bg: c.accentPurpleSubtle };
    case "orange":
      return { fg: c.warning, bg: c.warningSubtle };
    case "green":
      return { fg: c.success, bg: c.successSubtle };
    case "red":
      return { fg: c.danger, bg: c.dangerSubtle };
    case "neutral":
      return { fg: c.textSecondary, bg: c.surfaceMuted };
    case "blue":
    default:
      return { fg: c.brandAccent, bg: c.brandAccentSubtle };
  }
}

/** Provided by `SettingsAccordion`; read by `ListRow` to colour its icon tile. */
export const SettingsToneContext = createContext<SettingsToneColors | null>(null);

export function useSettingsTone(): SettingsToneColors | null {
  return useContext(SettingsToneContext);
}
