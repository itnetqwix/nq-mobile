import React from "react";
import { Text, type TextProps, type TextStyle } from "react-native";
import { typography, useThemeColors, type TypographyToken } from "../../theme";

export type AppTextProps = TextProps & {
  /** Typography token; family + weight + size always travel together. */
  variant?: TypographyToken;
  tone?: "default" | "muted" | "danger" | "accent";
  style?: TextStyle | TextStyle[] | TextProps["style"];
};

/**
 * Text that always renders in the app font. Using a token guarantees
 * `fontFamily` is set, so there is no system-font fallback.
 */
export function AppText({
  variant = "bodyMd",
  tone = "default",
  style,
  ...rest
}: AppTextProps) {
  const c = useThemeColors();
  const color =
    tone === "muted"
      ? c.textMuted
      : tone === "danger"
        ? c.danger
        : tone === "accent"
          ? c.brandAccent
          : c.text;
  return <Text {...rest} style={[typography[variant], { color }, style]} />;
}
