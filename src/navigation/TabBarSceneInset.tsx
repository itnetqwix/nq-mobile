import React from "react";
import { StyleSheet, View } from "react-native";
import { useTabBarOverlayInset } from "./TabBarScrollContext";

/**
 * Reserves space above the overlay tab bar for every MainTabs scene.
 * When the bar is hidden (chat), overlay inset is 0 so the screen can fill.
 */
export function TabBarSceneInset({ children }: { children: React.ReactNode }) {
  const overlayInset = useTabBarOverlayInset() ?? 0;
  return <View style={[styles.fill, { paddingBottom: overlayInset }]}>{children}</View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
