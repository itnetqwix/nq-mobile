import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { radii, space, typography, useThemeColors } from "../../theme";
import { Icon } from "./Icon";

export type DeltaChipProps = {
  /** Relative change (0.12 = +12%). `null` = nothing to compare against. */
  value: number | null | undefined;
  /** Draw on a solid brand surface (white text) instead of a tinted chip. */
  onBrand?: boolean;
  /** When a decrease is good (e.g. cancellations). */
  invert?: boolean;
  /** Spoken sentence, e.g. "Earnings up 12 percent versus the previous period". */
  accessibilityLabel?: string;
  labels?: { flat: string; none: string };
};

/**
 * Always renders: ▲ 12% / ▼ 5% / "No change" / "New". "No change" and
 * "no data" are different states, so neither is hidden.
 */
export function DeltaChip({
  value,
  onBrand,
  invert,
  accessibilityLabel,
  labels = { flat: "No change", none: "New" },
}: DeltaChipProps) {
  const c = useThemeColors();
  const finite = value != null && Number.isFinite(value);
  const pct = finite ? Math.abs(Math.round((value as number) * 100)) : 0;
  const kind = !finite ? "none" : pct === 0 ? "flat" : (value as number) > 0 ? "up" : "down";
  const good = kind === "up" ? !invert : kind === "down" ? !!invert : null;

  const fg = onBrand
    ? c.brandTextOn
    : good === true
      ? c.successText
      : good === false
        ? c.dangerText
        : c.textMuted;
  const bg = onBrand
    ? c.brandHeroTint
    : good === true
      ? c.successSubtle
      : good === false
        ? c.dangerSubtle
        : c.surfaceMuted;

  const text = kind === "up" || kind === "down" ? `${pct}%` : kind === "flat" ? labels.flat : labels.none;

  return (
    <View
      style={[styles.chip, { backgroundColor: bg }]}
      accessible
      accessibilityLabel={accessibilityLabel ?? text}
    >
      {kind === "up" || kind === "down" ? (
        <Icon
          name="trending-up"
          size={12}
          color={fg}
          style={kind === "down" ? { transform: [{ scaleY: -1 }] } : undefined}
        />
      ) : null}
      <Text style={[typography.captionStrong, { color: fg }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: space.xxs,
    paddingHorizontal: space.sm,
    paddingVertical: space.xxs,
    borderRadius: radii.pill,
  },
});
