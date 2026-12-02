/**
 * Settings section: readable heading + optional hint over a rounded card.
 * Rows inside are separated automatically (no manual dividers). Always visible
 * by default; pass `collapsible` for long groups.
 *
 * Motion: sections can fade/slide in staggered (`enterIndex`), collapsible
 * groups animate their height and rotate the chevron.
 */

import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useReduceMotion } from "../../lib/a11y/useReduceMotion";
import { haptics } from "../../lib/haptics";
import { durations, radii, space, typography, useThemeColors, useThemedStyles } from "../../theme";
import { Card } from "./Card";
import { Icon, type IconName } from "./Icon";
import { ICON_TILE_SIZES, IconTile } from "./IconTile";
import { SettingsToneContext, settingsToneColors, type SettingsTone } from "./settingsTone";

type Props = {
  label: string;
  /** Shown under the label (e.g. current theme). */
  summary?: string;
  defaultOpen?: boolean;
  /** Opt-in collapsing for long groups. Default: always-visible section. */
  collapsible?: boolean;
  /** Controlled open state for collapsible sections (e.g. reveal from search). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onLayout?: (e: LayoutChangeEvent) => void;
  /** Position in the page; sections fade in staggered by this index (capped). */
  enterIndex?: number;
  /** Left inset of the hairline between rows. Defaults to the compact row icon width. */
  dividerInset?: number;
  /** Colour family for the heading icon and every row icon inside. */
  tone?: SettingsTone;
  /** Icon shown in a tinted tile beside the section title. */
  icon?: IconName;
  children: React.ReactNode;
};

const DEFAULT_INSET = space.md + ICON_TILE_SIZES.row.box + space.md;
const MAX_STAGGER_STEPS = 8;
const STAGGER_MS = 45;

/** Flattens fragments and drops empty children so dividers only go between real rows. */
function flattenRows(children: React.ReactNode): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  React.Children.forEach(children, (child) => {
    if (child == null || child === false || child === true) return;
    if (React.isValidElement<{ children?: React.ReactNode }>(child) && child.type === React.Fragment) {
      out.push(...flattenRows(child.props.children));
      return;
    }
    out.push(child);
  });
  return out;
}

/** Rows inside a rounded card with hairline separators between them. */
export function GroupedRows({
  children,
  inset = DEFAULT_INSET,
}: {
  children: React.ReactNode;
  inset?: number;
}) {
  const c = useThemeColors();
  const rows = flattenRows(children);
  return (
    <>
      {rows.map((row, i) => (
        <React.Fragment key={React.isValidElement(row) && row.key != null ? row.key : i}>
          {i > 0 ? (
            <View
              style={{
                height: StyleSheet.hairlineWidth,
                backgroundColor: c.border,
                marginLeft: inset,
              }}
            />
          ) : null}
          {row}
        </React.Fragment>
      ))}
    </>
  );
}

export function SettingsAccordion({
  label,
  summary,
  defaultOpen = false,
  collapsible = false,
  open: openProp,
  onOpenChange,
  onLayout,
  enterIndex,
  dividerInset,
  tone,
  icon,
  children,
}: Props) {
  const c = useThemeColors();
  const styles = useStyles();
  const reduceMotion = useReduceMotion();
  const toneColors = tone ? settingsToneColors(tone, c) : null;
  const [openState, setOpenState] = useState(defaultOpen);
  const open = collapsible ? (openProp ?? openState) : true;
  const setOpen = (next: boolean) => {
    setOpenState(next);
    onOpenChange?.(next);
  };

  const rotation = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    rotation.value = withTiming(open ? 1 : 0, { duration: reduceMotion ? 0 : durations.base });
  }, [open, reduceMotion, rotation]);
  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value * 180}deg` }],
  }));

  const entering =
    reduceMotion || enterIndex == null
      ? undefined
      : FadeInDown.delay(Math.min(enterIndex, MAX_STAGGER_STEPS) * STAGGER_MS).duration(durations.slow);

  return (
    <Animated.View
      style={styles.wrap}
      onLayout={onLayout}
      entering={entering}
      layout={reduceMotion ? undefined : LinearTransition.duration(durations.base)}
    >
      <Pressable
        onPress={
          collapsible
            ? () => {
                haptics.select();
                setOpen(!open);
              }
            : undefined
        }
        disabled={!collapsible}
        accessibilityRole={collapsible ? "button" : "header"}
        accessibilityState={collapsible ? { expanded: open } : undefined}
        style={({ pressed }) => [styles.header, pressed && { opacity: 0.88 }]}
      >
        {icon && toneColors ? (
          <IconTile name={icon} size="sm" fg={toneColors.fg} bg={toneColors.bg} />
        ) : null}
        <View style={styles.headerText}>
          <Text style={[styles.label, { color: c.textHeading }]}>{label}</Text>
          {summary ? (
            <Text style={[styles.summary, { color: c.textMuted }]} numberOfLines={2}>
              {summary}
            </Text>
          ) : null}
        </View>
        {collapsible ? (
          <Animated.View style={chevronStyle}>
            <Icon name="chevron-down" size={18} color={c.textMuted} />
          </Animated.View>
        ) : null}
      </Pressable>
      {open ? (
        <Animated.View
          entering={reduceMotion ? undefined : FadeIn.duration(durations.base)}
          exiting={reduceMotion ? undefined : FadeOut.duration(durations.fast)}
        >
          <SettingsToneContext.Provider value={toneColors}>
            <Card variant="outlined" padding={0} style={styles.card}>
              <GroupedRows inset={dividerInset}>{children}</GroupedRows>
            </Card>
          </SettingsToneContext.Provider>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

function useStyles() {
  return useThemedStyles(() =>
    StyleSheet.create({
      wrap: { marginTop: space.md },
      header: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingBottom: space.smd,
        paddingHorizontal: space.xs,
        minHeight: 44,
        gap: space.sm,
      },
      headerText: { flex: 1, gap: 2, minWidth: 0 },
      label: { ...typography.titleSm },
      summary: { ...typography.caption },
      card: {
        borderRadius: radii.xl,
        overflow: "hidden",
      },
    })
  );
}
