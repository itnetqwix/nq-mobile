import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { fetchStorageInfo } from "../../../home/api/homeApi";
import { radii, space, useThemeColors, useThemedStyles } from "../../../../theme";
import { Icon } from "@/components/ui";

type Props = {
  accountType: string | null;
  onOpenSurface: (id: string, extra?: any) => void;
};

/** Top locker shortcuts — Videos · Upload · Game Plans · Recordings (trainee + trainer). */
export function LockerQuickChipsRow({ accountType, onOpenSurface }: Props) {
  const c = useThemeColors();
  const styles = useStyles();
  const [allowSessionRecording, setAllowSessionRecording] = useState(true);

  useEffect(() => {
    void fetchStorageInfo()
      .then((info) => setAllowSessionRecording(info.recordingEnabled === true))
      .catch(() => setAllowSessionRecording(true));
  }, [accountType]);

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.buttonRow}
      >
        <Pressable
          style={({ pressed }) => [styles.btn, pressed && { opacity: 0.8 }]}
          onPress={() => onOpenSurface("clips")}
          accessibilityRole="button"
          accessibilityLabel="Open Videos"
        >
          <Icon name="film-outline" size={14} color={c.brandNavy} />
          <Text style={styles.btnText}>Videos</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.btn, pressed && { opacity: 0.8 }]}
          onPress={() => onOpenSurface("clips", { triggerUpload: true })}
          accessibilityRole="button"
          accessibilityLabel="Open Video Upload"
        >
          <Icon name="cloud-upload-outline" size={14} color={c.brandNavy} />
          <Text style={styles.btnText}>Upload</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.btn, pressed && { opacity: 0.8 }]}
          onPress={() => onOpenSurface("gamePlans")}
          accessibilityRole="button"
          accessibilityLabel="Open Game Plans"
        >
          <Icon name="document-text-outline" size={14} color={c.brandNavy} />
          <Text style={styles.btnText}>Game Plans</Text>
        </Pressable>
        {allowSessionRecording ? (
          <Pressable
            style={({ pressed }) => [styles.btn, pressed && { opacity: 0.8 }]}
            onPress={() => onOpenSurface("sessionRecordings")}
            accessibilityRole="button"
            accessibilityLabel="Open Session recordings"
          >
            <Icon name="videocam-outline" size={14} color={c.brandNavy} />
            <Text style={styles.btnText}>Recordings</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      container: {
        paddingVertical: space.xs,
        width: "100%",
      },
      buttonRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingHorizontal: space.sm,
      },
      btn: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: radii.pill,
        borderWidth: 1,
        borderColor: palette.brandNavy,
        backgroundColor: palette.brandSubtle,
        flexShrink: 0,
      },
      btnText: {
        fontSize: 13,
        fontWeight: "700",
        color: palette.brandNavy,
      },
    })
  );
}
