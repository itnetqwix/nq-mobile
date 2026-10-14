import React from "react";
import { StyleSheet } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { SPLASH_GRADIENT_COLORS, SPLASH_GRADIENT_STOPS } from "./splashConstants";

/**
 * Static vertical brand gradient. Deliberately not animated: it never repaints, so it costs nothing while
 * the rest of the splash plays. `IrisReveal` draws the identical gradient so the hand-off to the iris is
 * invisible.
 */
export function SplashBackdrop() {
  return (
    <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="splashBackdrop" x1="0" y1="0" x2="0" y2="1">
          {SPLASH_GRADIENT_COLORS.map((color, i) => (
            <Stop key={color + i} offset={SPLASH_GRADIENT_STOPS[i]} stopColor={color} stopOpacity={1} />
          ))}
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#splashBackdrop)" />
    </Svg>
  );
}
