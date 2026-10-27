/**
 * Theme barrel — the only entry point screens/components should consume from.
 *
 *   import { colors, typography, shadows, durations, easings } from "@/theme";
 *
 * Backwards-compat:
 *   - `theme/tokens` re-exports from here so the in-progress migration to the
 *     new tokens doesn't require atomic touches across the app.
 */

import { type AppColors, colorsDark, colorsLight } from "./colors";
export { useTheme, useThemeColors, ThemeProvider, LightThemeScope, type ThemeMode } from "./ThemeContext";
export { useThemedStyles } from "./useThemedStyles";
export { useStaticStyles } from "./useStaticStyles";
export { buildNavigationTheme } from "./navigationTheme";

export { immersiveMediaColors } from "./immersiveMediaColors";
export { meetingColors } from "./meetingColors";
export { splashColors } from "./splashColors";
export { paymentBrandColors, socialBrandColors, ssoBrandColors } from "./brandColors";
export { colorsDark, colorsLight, type AppColors } from "./colors";
export {
  introSlideAccents,
  introSplashAccent,
  introSplashBg,
  introSplashBgTop,
  type IntroSlideAccentId,
} from "./introOnboarding";
export {
  typography,
  useScaledTypography,
  scaledFontSize,
  type TypographyToken,
} from "./typography";
export { shadows, themedShadow, type ShadowToken } from "./shadows";
export { durations, easings, type DurationToken, type EasingToken } from "./motion";

/**
 * Default (light) palette — used by StyleSheet.create() at module scope.
 * Runtime code should prefer `useThemeColors()` for dark-mode support.
 */
export const colors = colorsLight;

/** Resolve light or dark — explicit form for non-hook callers. */
export function resolveColors(scheme: "light" | "dark" | null | undefined): AppColors {
  return scheme === "dark" ? colorsDark : colorsLight;
}

/** Spacing scale. Kept here so design tokens live next to each other. */
export const space = {
  xxs: 2,
  xs: 4,
  sm: 8,
  /** 12 — card inner padding, chip gaps. */
  smd: 12,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

/** Border radii. */
export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

/** Width breakpoints for responsive layout (see `lib/layout/responsive.ts`). */
export const breakpoints = {
  compact: 0,
  regular: 360,
  large: 414,
  tablet: 768,
} as const;

/** Layout primitives matching the website rails. */
export const layout = {
  drawerWidth: 300,
  sidebarRailCompact: 65,
  sidebarRailExpanded: 105,
  /** Floating pill tab bar (see `FloatingTabBar`). */
  tabBarHeight: 58,
  tabBarFloatingBottomGap: 10,
  tabBarFloatingHorizontalInset: 16,
  minTapTarget: 44,
} as const;
