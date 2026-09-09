import { Image } from "expo-image";
import React, { useEffect, useState } from "react";
import {
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

type Props = {
  uri: string;
  /** Second URL (e.g. direct S3) when CDN GET fails. */
  fallbackUri?: string;
  style?: StyleProp<ViewStyle>;
  resizeMode?: "contain" | "cover";
};

/**
 * Preview matches PDF layout. New dual captures are already side-by-side;
 * never invent a split from aspect alone (that sliced single 3:4 clips).
 */
export function ScreenshotPdfPreview({
  uri,
  fallbackUri,
  style,
  resizeMode = "contain",
}: Props) {
  const [activeUri, setActiveUri] = useState(uri);

  useEffect(() => {
    setActiveUri(uri);
  }, [uri]);

  if (!activeUri?.trim()) {
    return <View style={[styles.singleWrap, styles.empty, style]} />;
  }

  return (
    <View style={[styles.singleWrap, style]}>
      <Image
        source={{ uri: activeUri }}
        style={StyleSheet.absoluteFillObject}
        contentFit={resizeMode}
        cachePolicy="disk"
        onError={() => {
          if (fallbackUri && activeUri !== fallbackUri) {
            setActiveUri(fallbackUri);
          }
        }}
      />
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
  empty: {
    minHeight: 72,
  },
});
