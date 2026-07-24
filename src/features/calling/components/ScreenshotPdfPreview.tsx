import React, { useEffect, useState } from "react";
import { Image, StyleSheet, View, type ImageStyle, type StyleProp, type ViewStyle } from "react-native";
import { isStackedDualScreenshotAspect } from "../screenshotLayout";

type Props = {
  uri: string;
  style?: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ImageStyle>;
  resizeMode?: "contain" | "cover";
};

/**
 * Preview matches PDF layout: dual stacked captures render side-by-side with a
 * thin black border; single frames stay one image.
 */
export function ScreenshotPdfPreview({
  uri,
  style,
  imageStyle,
  resizeMode = "contain",
}: Props) {
  const [dual, setDual] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setDual(false);
    if (!uri) return;
    Image.getSize(
      uri,
      (w, h) => {
        if (!cancelled) setDual(isStackedDualScreenshotAspect(w, h));
      },
      () => {
        if (!cancelled) setDual(false);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [uri]);

  if (dual) {
    return (
      <View style={[styles.dualWrap, style]}>
        <View style={styles.dualPane}>
          <Image source={{ uri }} style={styles.dualTop} resizeMode="cover" />
        </View>
        <View style={styles.dualPane}>
          <Image source={{ uri }} style={styles.dualBot} resizeMode="cover" />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.singleWrap, style]}>
      <Image source={{ uri }} style={[styles.singleImg, imageStyle]} resizeMode={resizeMode} />
    </View>
  );
}

const styles = StyleSheet.create({
  dualWrap: {
    flexDirection: "row",
    gap: 3,
    backgroundColor: "#000",
    borderWidth: 1.5,
    borderColor: "#000",
    overflow: "hidden",
  },
  dualPane: {
    flex: 1,
    aspectRatio: 16 / 9,
    overflow: "hidden",
    backgroundColor: "#000",
    borderWidth: 1.5,
    borderColor: "#000",
  },
  dualTop: {
    position: "absolute",
    left: 0,
    top: 0,
    width: "100%",
    height: "200%",
  },
  dualBot: {
    position: "absolute",
    left: 0,
    top: "-100%",
    width: "100%",
    height: "200%",
  },
  singleWrap: {
    backgroundColor: "#000",
    borderWidth: 1.5,
    borderColor: "#000",
    overflow: "hidden",
  },
  singleImg: {
    width: "100%",
    height: "100%",
  },
});
