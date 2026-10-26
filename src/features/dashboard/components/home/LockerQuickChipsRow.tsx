import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { fetchStorageInfo } from "../../../home/api/homeApi";
import { radii, space, themedShadow, typography, useTheme, useThemeColors, useThemedStyles } from "../../../../theme";
import { Icon, type IconName } from "@/components/ui";
import { TourTarget } from "../../../onboarding/tour";

type Props = {
  accountType: string | null;
  onOpenSurface: (id: string, extra?: any) => void;
};

/** Locker shortcuts — Upload · Game Plans · Recordings (Videos lives in locker preview). */
export function LockerQuickChipsRow({ accountType, onOpenSurface }: Props) {
  const c = useThemeColors();
  const styles = useStyles();
  const { t } = useAppTranslation();
  const [allowSessionRecording, setAllowSessionRecording] = useState(true);

  useEffect(() => {
    void fetchStorageInfo()
      .then((info) => setAllowSessionRecording(info.recordingEnabled === true))
      .catch(() => setAllowSessionRecording(true));
  }, [accountType]);

  const actions: Array<{
    id: string;
    tour: string;
    icon: IconName;
    label: string;
    a11y: string;
    primary?: boolean;
    onPress: () => void;
  }> = [
    {
      id: "upload",
      tour: "locker.upload",
      icon: "cloud-upload-outline",
      label: t("locker.chips.upload", { defaultValue: "Upload" }),
      a11y: t("locker.chips.uploadA11y", { defaultValue: "Open video upload" }),
      primary: true,
      onPress: () => onOpenSurface("clips", { triggerUpload: true }),
    },
    {
      id: "gamePlans",
      tour: "locker.gamePlans",
      icon: "document-text-outline",
      label: t("locker.chips.gamePlans", { defaultValue: "Game Plans" }),
      a11y: t("locker.chips.gamePlansA11y", { defaultValue: "Open game plans" }),
      onPress: () => onOpenSurface("gamePlans"),
    },
    ...(allowSessionRecording
      ? [
          {
            id: "recordings",
            tour: "locker.recordings",
            icon: "videocam-outline" as IconName,
            label: t("locker.chips.recordings", { defaultValue: "Recordings" }),
            a11y: t("locker.chips.recordingsA11y", { defaultValue: "Open session recordings" }),
            onPress: () => onOpenSurface("sessionRecordings"),
          },
        ]
      : []),
  ];

  return (
    <View style={styles.container}>
      <View style={styles.buttonRow}>
        {actions.map((a) => (
          <TourTarget key={a.id} id={a.tour} style={styles.chipSlot}>
            <Pressable
              style={({ pressed }) => [
                styles.btn,
                a.primary ? styles.btnPrimary : styles.btnTonal,
                pressed && styles.btnPressed,
              ]}
              onPress={a.onPress}
              accessibilityRole="button"
              accessibilityLabel={a.a11y}
              testID={`locker-action-${a.id}`}
            >
              <View style={[styles.iconWrap, a.primary ? styles.iconWrapPrimary : styles.iconWrapTonal]}>
                <Icon name={a.icon} size={20} color={a.primary ? c.brandTextOn : c.brandNavy} />
              </View>
              <Text
                style={[styles.btnText, a.primary ? styles.btnTextPrimary : styles.btnTextTonal]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
              >
                {a.label}
              </Text>
            </Pressable>
          </TourTarget>
        ))}
      </View>
    </View>
  );
}

function useStyles() {
  const { scheme } = useTheme();
  const isDark = scheme === "dark";
  return useThemedStyles((palette) =>
    StyleSheet.create({
      container: {
        paddingVertical: space.sm,
        width: "100%",
        paddingHorizontal: space.sm,
      },
      buttonRow: {
        flexDirection: "row",
        alignItems: "stretch",
        gap: space.sm + 2,
        width: "100%",
      },
      chipSlot: { flex: 1 },
      btn: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        minHeight: 76,
        paddingHorizontal: space.sm,
        paddingVertical: space.sm + 2,
        borderRadius: radii.lg,
        borderWidth: 1,
        ...themedShadow("sm", isDark),
      },
      btnPrimary: {
        backgroundColor: palette.brandNavy,
        borderColor: palette.brandNavy,
      },
      btnTonal: {
        backgroundColor: palette.surfaceElevated,
        borderColor: palette.border,
      },
      btnPressed: { opacity: 0.85, transform: [{ scale: 0.97 }] },
      iconWrap: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: "center",
        justifyContent: "center",
      },
      iconWrapPrimary: { backgroundColor: "rgba(255,255,255,0.18)" },
      iconWrapTonal: { backgroundColor: palette.brandSubtle },
      btnText: { ...typography.label, fontWeight: "700", maxWidth: "100%" },
      btnTextPrimary: { color: palette.brandTextOn },
      btnTextTonal: { color: palette.brandNavy },
    })
  );
}
