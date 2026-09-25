import React, { useCallback, useState } from "react";
import { LayoutChangeEvent, StyleSheet, View } from "react-native";
import { space, useThemedStyles } from "../../../../theme";

const COLS = 3;
const GAP = space.sm;

type Props<T> = {
  items: T[];
  keyExtractor: (item: T, index: number) => string;
  renderItem: (item: T, index: number, cellSize: number) => React.ReactNode;
};

/**
 * Web-parity locker clip grid: 3 square tiles. Cell size follows parent width
 * (works inside CategorySection padding without hard-coded screen math).
 */
export function LockerClipsGrid<T>({ items, keyExtractor, renderItem }: Props<T>) {
  const styles = useStyles();
  const [cellSize, setCellSize] = useState(0);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w <= 0) return;
    const next = Math.floor((w - GAP * (COLS - 1)) / COLS);
    setCellSize((prev) => (prev === next ? prev : next));
  }, []);

  if (items.length === 0) return null;

  return (
    <View style={styles.grid} onLayout={onLayout}>
      {cellSize > 0
        ? items.map((item, index) => (
            <View key={keyExtractor(item, index)} style={{ width: cellSize }}>
              {renderItem(item, index, cellSize)}
            </View>
          ))
        : null}
    </View>
  );
}

function useStyles() {
  return useThemedStyles(() =>
    StyleSheet.create({
      grid: {
        flexDirection: "row",
        flexWrap: "wrap",
        gap: GAP,
      },
    })
  );
}
