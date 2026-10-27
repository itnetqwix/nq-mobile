import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { fetchStorageInfo } from "../../../home/api/homeApi";
import { layout, radii, space, typography, useThemeColors, useThemedStyles } from "../../../../theme";
import { Icon, type IconName } from "@/components/ui";
import { TourTarget } from "../../../onboarding/tour";

type Props = {
  accountType: string | null;
  onOpenSurface: (id: any, extra?: any) => void;
};

/** Locker shortcuts as one control rail — tools, not another content card. */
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
      <View style={styles.rail} accessibilityRole="toolbar">
        {actions.map((a, index) => (
          <React.Fragment key={a.id}>
            {index > 0 ? <View style={styles.railRule} /> : null}
            <TourTarget id={a.tour} style={styles.chipSlot}>
              <Pressable
                style={({ pressed }) => [styles.cell, pressed && styles.cellPressed]}
                onPress={a.onPress}
                accessibilityRole="button"
                accessibilityLabel={a.a11y}
                testID={`locker-action-${a.id}`}
              >
                <Icon
                  name={a.icon}
                  size={20}
                  color={a.primary ? c.brandNavy : c.textSecondary}
                />
                <Text
                  style={[styles.cellText, a.primary ? styles.cellTextPrimary : styles.cellTextMuted]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                >
                  {a.label}
                </Text>
              </Pressable>
            </TourTarget>
          </React.Fragment>
        ))}
      </View>
    </View>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      container: {
        paddingVertical: space.sm,
        width: "100%",
      },
      rail: {
        flexDirection: "row",
        alignItems: "stretch",
        width: "100%",
        borderRadius: radii.lg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
        backgroundColor: palette.surfaceElevated,
        overflow: "hidden",
      },
      railRule: {
        width: StyleSheet.hairlineWidth,
        backgroundColor: palette.border,
        alignSelf: "stretch",
      },
      chipSlot: { flex: 1 },
      cell: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        gap: 4,
        minHeight: layout.minTapTarget + 12,
        paddingHorizontal: space.xs,
        paddingVertical: space.sm,
      },
      cellPressed: { backgroundColor: palette.surfaceMuted },
      cellText: { ...typography.label, maxWidth: "100%" },
      cellTextPrimary: { color: palette.brandNavy, fontWeight: "700" },
      cellTextMuted: { color: palette.textSecondary, fontWeight: "600" },
    })
  );
}
