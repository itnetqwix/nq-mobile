import { Canvas, Group, LinearGradient, RadialGradient, Rect, vec } from "@shopify/react-native-skia";
import React from "react";
import { StyleSheet } from "react-native";
import { useDerivedValue, type SharedValue } from "react-native-reanimated";
import { SPLASH_GRADIENT_COLORS, SPLASH_GRADIENT_STOPS } from "./splashConstants";

/** Soft edge of the opening, in px: the circle feathers into the splash instead of cutting a hard ring. */
const FEATHER = 90;
/** The opening starts as a visible dot, not nothing, so there is never a blank beat before it grows. */
const START_RADIUS = 36;

export type IrisRevealProps = {
  /** 0 = fully covered, 1 = fully open. Drive it with `withTiming` on the UI thread. */
  progress: SharedValue<number>;
  /** Centre of the opening (the logo), in px within the overlay. */
  cx: number;
  cy: number;
  /** Overlay size in px. */
  width: number;
  height: number;
};

/**
 * The splash backdrop, drawn on the GPU with a circular hole that grows from the logo, so the finished
 * Locker is revealed through an expanding, soft-edged iris. Same gradient stops as `SplashBackdrop`, so it
 * swaps in without a visible seam. Loaded lazily (see `irisLoader`) — Skia is never touched on cold start.
 */
export default function IrisReveal({ progress, cx, cy, width, height }: IrisRevealProps) {
  const rMax = Math.hypot(Math.max(cx, width - cx), Math.max(cy, height - cy)) + FEATHER;

  const r = useDerivedValue(() => START_RADIUS + progress.value * (rMax - START_RADIUS));
  const stops = useDerivedValue(() => {
    const inner = Math.max(0, Math.min(1, (r.value - FEATHER) / r.value));
    return [0, inner, 1];
  });

  return (
    <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
      <Group layer>
        <Rect x={0} y={0} width={width} height={height}>
          <LinearGradient
            start={vec(0, 0)}
            end={vec(0, height)}
            colors={[...SPLASH_GRADIENT_COLORS]}
            positions={[...SPLASH_GRADIENT_STOPS]}
          />
        </Rect>
        {/* Erases the backdrop inside the circle: opaque in the middle, feathering to nothing at the edge. */}
        <Rect x={0} y={0} width={width} height={height} blendMode="dstOut">
          <RadialGradient
            c={vec(cx, cy)}
            r={r}
            colors={["rgba(0,0,0,1)", "rgba(0,0,0,1)", "rgba(0,0,0,0)"]}
            positions={stops}
          />
        </Rect>
      </Group>
    </Canvas>
  );
}
