import React from "react";
import { StyleSheet } from "react-native";
import Animated from "react-native-reanimated";
import { useTabBarAnimatedSceneStyle } from "./TabBarScrollContext";

/**
 * Reserves space above the overlay tab bar for every MainTabs scene.
 * When the bar is hidden (chat), overlay inset is 0 so the screen can fill.
 */
export function TabBarSceneInset({ children }: { children: React.ReactNode }) {
  const sceneStyle = useTabBarAnimatedSceneStyle();
  return <Animated.View style={[styles.fill, sceneStyle]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
