import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { radii, useThemeColors } from "../../theme";
import { Icon, type IconName } from "./Icon";
import { settingsToneColors, type SettingsTone } from "./settingsTone";

/** Standard tile sizes. Icon size is derived so every tile has the same icon-to-tile ratio. */
export const ICON_TILE_SIZES = {
  sm: { box: 30, icon: 16, radius: radii.sm },
  /** Settings / dense list rows: roomier than sm, still smaller than md. */
  row: { box: 36, icon: 20, radius: radii.md },
  md: { box: 40, icon: 20, radius: radii.md },
  lg: { box: 52, icon: 24, radius: radii.lg },
  xl: { box: 56, icon: 28, radius: radii.lg },
} as const;

export type IconTileSize = keyof typeof ICON_TILE_SIZES;

export type IconTileProps = {
  name: IconName;
  size?: IconTileSize;
  /** Colour family; ignored when `fg`/`bg` are given. */
  tone?: SettingsTone;
  fg?: string;
  bg?: string;
  /** Solid fill with a white icon (e.g. primary actions). */
  solid?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * The one way to show an icon inside a rounded tile. Use it instead of ad-hoc
 * sized Views so tiles line up in lists, headers and cards.
 */
export function IconTile({ name, size = "md", tone = "blue", fg, bg, solid, style }: IconTileProps) {
  const c = useThemeColors();
  const dims = ICON_TILE_SIZES[size];
  const palette = settingsToneColors(tone, c);
  const iconColor = solid ? c.brandTextOn : (fg ?? palette.fg);
  const background = solid ? (fg ?? palette.fg) : (bg ?? palette.bg);

  return (
    <View
      style={[
        styles.tile,
        { width: dims.box, height: dims.box, borderRadius: dims.radius, backgroundColor: background },
        style,
      ]}
    >
      <Icon name={name} size={dims.icon} color={iconColor} />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { alignItems: "center", justifyContent: "center", flexShrink: 0 },
});
