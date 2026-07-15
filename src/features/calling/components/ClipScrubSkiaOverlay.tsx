/**
 * Mid-scrub paint: predecoded SkImages + SharedValue scrubSec (UI-thread pick).
 * Avoids React/expo-Image file:// swaps every finger move.
 */

import React, { useEffect, useState } from "react";
import { LayoutChangeEvent, StyleSheet, View } from "react-native";
import {
  Canvas,
  Image as SkiaImage,
  type SkImage,
} from "@shopify/react-native-skia";
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";

import { nearestStripIndex } from "../clipScrubThumbnailPump";

type Props = {
  images: SkImage[];
  times: number[];
  scrubSec: SharedValue<number>;
  active: SharedValue<number>;
};

export function ClipScrubSkiaOverlay({
  images,
  times,
  scrubSec,
  active,
}: Props) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const activeImage = useSharedValue<SkImage | null>(null);
  const imagesSV = useSharedValue<SkImage[]>(images);
  const timesSV = useSharedValue<number[]>(times);

  useEffect(() => {
    imagesSV.value = images;
    timesSV.value = times;
    if (images.length > 0) {
      const idx = nearestStripIndex(times, scrubSec.value);
      activeImage.value = images[idx] ?? images[images.length - 1] ?? null;
    }
  }, [activeImage, images, imagesSV, scrubSec, times, timesSV]);

  useAnimatedReaction(
    () => scrubSec.value,
    (sec) => {
      const t = timesSV.value;
      const imgs = imagesSV.value;
      if (!imgs.length || !t.length) return;
      const idx = nearestStripIndex(t, sec);
      const next = imgs[idx] ?? null;
      if (next && next !== activeImage.value) {
        activeImage.value = next;
      }
    },
    [activeImage, imagesSV, timesSV]
  );

  const wrapStyle = useAnimatedStyle(() => ({
    opacity: active.value > 0.5 ? 1 : 0,
  }));

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (!(width > 0 && height > 0)) return;
    // Bail when unchanged — unconditional setState({w,h}) loops forever
    // because a new object is never Object.is-equal to the previous one.
    setSize((prev) =>
      prev.w === width && prev.h === height ? prev : { w: width, h: height }
    );
  };

  if (images.length === 0) return null;

  return (
    <Animated.View
      style={[styles.overlay, wrapStyle]}
      pointerEvents="none"
      onLayout={onLayout}
      collapsable={false}
    >
      {size.w > 0 && size.h > 0 ? (
        <Canvas style={StyleSheet.absoluteFill}>
          <SkiaImage
            image={activeImage}
            fit="contain"
            x={0}
            y={0}
            width={size.w}
            height={size.h}
          />
        </Canvas>
      ) : (
        <View style={StyleSheet.absoluteFill} />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 3,
  },
});
