import type { SwitchProps } from "react-native";
import type { AppColors } from "../../../theme";

/**
 * One look for every settings toggle: solid brand track when on, clear grey track when off,
 * white thumb in both states. (The old pale-blue "on" track barely differed from "off".)
 */
export function settingsSwitchColors(
  c: AppColors
): Pick<SwitchProps, "trackColor" | "thumbColor" | "ios_backgroundColor"> {
  return {
    trackColor: { false: c.neutral300, true: c.brandAccent },
    thumbColor: c.brandTextOn,
    ios_backgroundColor: c.neutral300,
  };
}
