import React from "react";
import { Image, StyleSheet, View, type ImageStyle, type StyleProp, type ViewStyle } from "react-native";

type Props = {
  uri: string;
  style?: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ImageStyle>;
  resizeMode?: "contain" | "cover";
};

/**
 * Preview matches PDF layout. New dual captures are already side-by-side;
 * never invent a split from aspect alone (that sliced single 3:4 clips).
 */
export function ScreenshotPdfPreview({
  uri,
  style,
  imageStyle,
  resizeMode = "contain",
}: Props) {
  return (
    <View style={[styles.singleWrap, style]}>
      <Image source={{ uri }} style={[styles.singleImg, imageStyle]} resizeMode={resizeMode} />
    </View>
  );
}

const styles = StyleSheet.create({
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
