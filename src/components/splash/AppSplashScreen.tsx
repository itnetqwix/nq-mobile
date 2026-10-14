import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, type LayoutChangeEvent } from "react-native";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { useReduceMotion } from "../../lib/a11y/useReduceMotion";
import { BrandBootScreen } from "./BrandBootScreen";
import { getIrisReveal } from "./irisLoader";
import { CONTENT_EXIT_MS, IRIS_DELAY_MS, IRIS_MS, REVEAL_REDUCED_MS } from "./splashMotion";

type Props = {
  /** When true, the content lifts away and an iris opens on the (already mounted) app underneath. */
  exiting?: boolean;
  /** True while the app mounts underneath: the splash freezes its looping motion. */
  calm?: boolean;
  /** Overrides the default status copy, e.g. to reflect the current boot phase. */
  message?: string;
  /** The logo has painted — the native launch screen can go. */
  onReady?: () => void;
  /** The reveal animation has actually finished (not a timer), so the splash can be unmounted. */
  onRevealed?: () => void;
};

export function AppSplashScreen({ exiting = false, calm = false, message, onReady, onRevealed }: Props) {
  const reduceMotion = useReduceMotion();
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const contentExit = useSharedValue(0);
  const iris = useSharedValue(0);
  const fade = useSharedValue(0);
  const revealedFired = useRef(false);

  const finish = useCallback(() => {
    if (revealedFired.current) return;
    revealedFired.current = true;
    onRevealed?.();
  }, [onRevealed]);

  // Mounted as soon as the splash goes calm — fully covering and identical to the backdrop, so invisible —
  // which lets Skia create its surface and compile its shaders while nothing is moving, not at reveal time.
  // `null` (Skia unavailable / Reduce Motion) falls back to a plain fade.
  const Iris = useMemo(() => (calm && !reduceMotion ? getIrisReveal() : null), [calm, reduceMotion]);
  const irisMounted = !!Iris && !!size;
  const useIris = irisMounted && exiting;

  useEffect(() => {
    if (!exiting) return;
    if (!irisMounted) {
      fade.value = withTiming(1, { duration: REVEAL_REDUCED_MS, easing: Easing.linear }, (done) => {
        if (done) runOnJS(finish)();
      });
      return;
    }
    // 1. content lifts away and softens, 2. a beat later the iris opens from the logo.
    contentExit.value = withTiming(1, { duration: CONTENT_EXIT_MS, easing: Easing.out(Easing.cubic) });
    iris.value = withDelay(
      IRIS_DELAY_MS,
      withTiming(1, { duration: IRIS_MS, easing: Easing.bezier(0.5, 0, 0.25, 1) }, (done) => {
        if (done) runOnJS(finish)();
      })
    );
  }, [exiting, irisMounted, contentExit, iris, fade, finish]);

  const rootStyle = useAnimatedStyle(() => ({ opacity: 1 - fade.value }));

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((prev) => (prev && prev.w === width && prev.h === height ? prev : { w: width, h: height }));
  };

  return (
    <Animated.View style={[styles.root, rootStyle]} onLayout={onLayout}>
      <BrandBootScreen
        message={message}
        calm={calm}
        onReady={onReady}
        contentExit={useIris ? contentExit : undefined}
        iris={irisMounted ? iris : undefined}
        overlay={
          irisMounted && Iris && size ? (
            <Iris progress={iris} cx={size.w / 2} cy={size.h / 2} width={size.w} height={size.h} />
          ) : null
        }
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
