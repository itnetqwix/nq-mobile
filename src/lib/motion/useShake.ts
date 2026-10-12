import {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useCallback } from "react";
import { haptics } from "../haptics";
import { useReduceMotion } from "../a11y/useReduceMotion";

/**
 * Horizontal "no" shake for a failed submit (wrong password, validation). Pair `style` with an
 * Animated.View; call `shake()` on failure. Reduce Motion keeps the haptic but skips the movement.
 */
export function useShake() {
  const reduceMotion = useReduceMotion();
  const x = useSharedValue(0);

  const shake = useCallback(() => {
    haptics.error();
    if (reduceMotion) return;
    x.value = withSequence(
      withTiming(-9, { duration: 55 }),
      withTiming(9, { duration: 90 }),
      withTiming(-7, { duration: 80 }),
      withTiming(5, { duration: 70 }),
      withTiming(0, { duration: 55 })
    );
  }, [reduceMotion, x]);

  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return { style, shake };
}
