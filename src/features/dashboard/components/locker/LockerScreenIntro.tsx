import React from "react";
import { StyleSheet, Text } from "react-native";
import { space, typography, useThemedStyles } from "../../../../theme";

type Props = {
  text: string;
};

/** One-line screen job under locker toolbars (Videos, game plans, recordings). */
export function LockerScreenIntro({ text }: Props) {
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      text: {
        ...typography.bodySm,
        color: palette.textMuted,
        paddingTop: space.xs,
        lineHeight: 20,
      },
    })
  );
  return <Text style={styles.text}>{text}</Text>;
}
