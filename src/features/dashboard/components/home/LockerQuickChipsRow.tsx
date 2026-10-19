import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { fetchStorageInfo } from "../../../home/api/homeApi";
import { layout, radii, space, typography, useThemeColors, useThemedStyles } from "../../../../theme";
import { Icon } from "@/components/ui";
import { TourTarget } from "../../../onboarding/tour";

type Props = {
  accountType: string | null;
  onOpenSurface: (id: string, extra?: any) => void;
};

/** Locker shortcuts — Upload · Game Plans · Recordings (Videos lives in locker preview). */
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
      <View style={styles.buttonRow}>
        <TourTarget id="locker.upload" style={styles.chipSlot}>
<Pressable
          style={({ pressed }) => [styles.btn, pressed && { opacity: 0.8 }]}
          onPress={() => onOpenSurface("clips", { triggerUpload: true })}
          accessibilityRole="button"
          accessibilityLabel="Open Video Upload"
        >
          <Icon name="cloud-upload-outline" size={14} color={c.brandNavy} />
          <Text style={styles.btnText} numberOfLines={1}>
            Upload
          </Text>
        </Pressable>
</TourTarget>
        <TourTarget id="locker.gamePlans" style={styles.chipSlot}>
<Pressable
          style={({ pressed }) => [styles.btn, pressed && { opacity: 0.8 }]}
          onPress={() => onOpenSurface("gamePlans")}
          accessibilityRole="button"
          accessibilityLabel="Open Game Plans"
        >
          <Icon name="document-text-outline" size={14} color={c.brandNavy} />
          <Text style={styles.btnText} numberOfLines={1}>
            Game Plans
          </Text>
        </Pressable>
</TourTarget>
        {allowSessionRecording ? (
          <TourTarget id="locker.recordings" style={styles.chipSlot}>
<Pressable
            style={({ pressed }) => [styles.btn, pressed && { opacity: 0.8 }]}
            onPress={() => onOpenSurface("sessionRecordings")}
            accessibilityRole="button"
            accessibilityLabel="Open Session recordings"
          >
            <Icon name="videocam-outline" size={14} color={c.brandNavy} />
            <Text style={styles.btnText} numberOfLines={1}>
              Recordings
            </Text>
          </Pressable>
</TourTarget>
        ) : null}
      </View>
    </View>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      container: {
        paddingVertical: space.xs,
        width: "100%",
        paddingHorizontal: space.sm,
      },
      buttonRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        width: "100%",
      },
      chipSlot: { flex: 1 },
      btn: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: space.xs,
        minHeight: layout.minTapTarget,
        paddingHorizontal: space.sm,
        paddingVertical: space.xs,
        borderRadius: radii.pill,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
        backgroundColor: palette.surfaceElevated,
      },
      btnText: {
        ...typography.label,
        color: palette.brandNavy,
        flexShrink: 1,
      },
    })
  );
}
