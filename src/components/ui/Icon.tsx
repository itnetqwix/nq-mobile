/**
 * Icon — the single icon primitive for the app, backed by Hugeicons.
 *
 * Drop-in-shaped replacement for the old `<Icon name=... size=... color=... />`
 * call sites: same `name` / `size` / `color` / `style` props, so the app-wide
 * sweep from Ionicons was mostly a tag + import rename (see iconMap.ts for the
 * full name → glyph table).
 */
import React from "react";
import { HugeiconsIcon } from "@hugeicons/react-native";
import { View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { FALLBACK_ICON, ICON_MAP, type IconName } from "./iconMap";

export type { IconName };
export { ICON_MAP };

export type IconProps = {
  name: IconName | string;
  size?: number;
  color?: string;
  strokeWidth?: number;
  style?: StyleProp<ViewStyle | TextStyle>;
};

export function Icon({ name, size = 20, color = "#000000", strokeWidth = 1.8, style }: IconProps) {
  const glyph = ICON_MAP[name as IconName];
  if (!glyph) {
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.warn(`[Icon] no Hugeicons mapping for "${name}", using fallback glyph.`);
    }
  }
  const icon = (
    <HugeiconsIcon
      icon={glyph ?? FALLBACK_ICON}
      size={size}
      color={color}
      strokeWidth={strokeWidth}
    />
  );
  // HugeiconsIcon drops `style`, so margins, flips and overlays go on a wrapper.
  return style ? <View style={style}>{icon}</View> : icon;
}
