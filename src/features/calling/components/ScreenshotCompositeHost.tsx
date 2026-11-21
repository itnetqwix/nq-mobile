import React, { useEffect, useState } from "react";
import { Image, Platform, View, type LayoutChangeEvent, type ViewInstance } from "react-native";

type Props = {
  frameUris: string[];
  captureRef: React.RefObject<ViewInstance | null>;
  onLayout: (e: LayoutChangeEvent) => void;
  /** Called when all frame images have finished loading (for composite capture timing). */
  onFramesReady?: () => void;
};

const PANE_W = 960;
const PANE_H = 540;

/** Near-invisible host: dual clips side-by-side before upload (matches PDF layout). */
export function ScreenshotCompositeHost({
  frameUris,
  captureRef,
  onLayout,
  onFramesReady,
}: Props) {
  const [loadedCount, setLoadedCount] = useState(0);

  useEffect(() => {
    setLoadedCount(0);
  }, [frameUris]);

  useEffect(() => {
    if (frameUris.length >= 2 && loadedCount >= frameUris.length) {
      onFramesReady?.();
    }
  }, [frameUris.length, loadedCount, onFramesReady]);

  if (frameUris.length < 2) return null;
  return (
    <View
      ref={captureRef}
      collapsable={false}
      onLayout={onLayout}
      pointerEvents="none"
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: PANE_W * 2 + 3,
        flexDirection: "row",
        backgroundColor: "#000",
        opacity: Platform.OS === "android" ? 0.02 : 0.01,
        zIndex: -1,
      }}
    >
      {frameUris.map((uri, i) => (
        <Image
          key={`${uri}-${i}`}
          source={{ uri }}
          style={{
            width: PANE_W,
            height: PANE_H,
            marginRight: i === 0 ? 3 : 0,
            backgroundColor: "#000",
          }}
          resizeMode="contain"
          onLoadEnd={() => setLoadedCount((n) => n + 1)}
        />
      ))}
    </View>
  );
}
