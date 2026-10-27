import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { LayoutChangeEvent } from "react-native";
import type { MenuStackParamList } from "../../../../navigation/types";

export type SettingsNavigation = NativeStackNavigationProp<MenuStackParamList>;

/** Props every settings section shares: scroll-to tracking and staggered entry. */
export type SettingsSectionBase = {
  onLayout?: (e: LayoutChangeEvent) => void;
  enterIndex?: number;
};
