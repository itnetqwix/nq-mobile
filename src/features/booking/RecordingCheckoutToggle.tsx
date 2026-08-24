import { Pressable, StyleSheet, Text, View } from "react-native";

import { useThemeColors } from "../../theme/ThemeContext";
import { recordingCheckoutKind } from "./recordingCheckout";

type Props = {
  traineeEnabled: boolean;
  trainerEnabled: boolean;
  requested: boolean;
  onRequestedChange: (next: boolean) => void;
  onOpenStorage?: () => void;
};

/** Checkout hint — Record is in-call only; toggle no longer arms capture. */
export function RecordingCheckoutToggle({
  traineeEnabled,
  onOpenStorage,
}: Props) {
  const colors = useThemeColors();
  const kind = recordingCheckoutKind({
    traineeEnabled,
    trainerEnabled: true,
  });

  if (kind === "trainee_free" || !traineeEnabled) {
    return (
      <View
        style={[
          styles.box,
          { borderColor: colors.border, backgroundColor: colors.surfaceMuted },
        ]}
      >
        <Text style={[styles.title, { color: colors.text }]}>
          Record this lesson
        </Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          Upgrade to Plus to hit Record during the lesson. Your copy stays in
          your locker unless you share it.
        </Text>
        {onOpenStorage ? (
          <Pressable onPress={onOpenStorage} hitSlop={8}>
            <Text style={[styles.link, { color: colors.brand }]}>
              Open Locker & recording
            </Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  return (
    <View
      style={[
        styles.box,
        { borderColor: colors.border, backgroundColor: colors.surfaceMuted },
      ]}
    >
      <Text style={[styles.title, { color: colors.text }]}>
        Record this lesson
      </Text>
      <Text style={[styles.body, { color: colors.textSecondary }]}>
        You can hit Record during the lesson if you have Plus. It stays in your
        locker unless you share it.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginBottom: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 12, fontWeight: "600" },
  body: { marginTop: 4, fontSize: 11, lineHeight: 16 },
  link: { marginTop: 8, fontSize: 11, fontWeight: "700" },
});
