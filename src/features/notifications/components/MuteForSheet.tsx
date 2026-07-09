import React, { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { haptics } from "../../../lib/haptics";
import { setMuteUntil } from "../api/notificationsPrefsApi";

type Option = {
  id: string;
  label: string;
  /** Returns the `until` Date relative to now. */
  resolve: () => Date;
};

const OPTIONS: Option[] = [
  {
    id: "1h",
    label: "1 hour",
    resolve: () => new Date(Date.now() + 60 * 60 * 1000),
  },
  {
    id: "8h",
    label: "8 hours",
    resolve: () => new Date(Date.now() + 8 * 60 * 60 * 1000),
  },
  {
    id: "24h",
    label: "24 hours",
    resolve: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
  },
  {
    id: "tomorrow",
    label: "Until tomorrow morning",
    resolve: () => {
      const d = new Date();
      d.setDate(d.getDate() + 1);
      d.setHours(7, 0, 0, 0);
      return d;
    },
  },
];

type Props = {
  visible: boolean;
  onClose: () => void;
  onApplied: (until: Date) => void;
};

export function MuteForSheet({ visible, onClose, onApplied }: Props) {
  const c = useThemeColors();
  const styles = useMuteForStyles();
  const [busyId, setBusyId] = useState<string | null>(null);

  const handlePick = async (opt: Option) => {
    haptics.tap();
    setBusyId(opt.id);
    try {
      const until = opt.resolve();
      await setMuteUntil(until);
      onApplied(until);
      onClose();
    } catch {
      haptics.error();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <Text style={[typography.titleMd, styles.title]}>Mute notifications</Text>
        <Text style={[typography.bodySm, styles.description]}>
          We'll keep delivering urgent calls and session-starting alerts.
        </Text>
        {OPTIONS.map((opt) => (
          <Pressable
            key={opt.id}
            onPress={() => void handlePick(opt)}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            disabled={busyId !== null}
          >
            <Ionicons name="moon-outline" size={18} color={c.brandAccent} />
            <Text style={[typography.bodyMd, styles.rowLabel]}>{opt.label}</Text>
            {busyId === opt.id ? (
              <ActivityIndicator color={c.brandAccent} size="small" />
            ) : (
              <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
            )}
          </Pressable>
        ))}
      </View>
    </Modal>
  );
}

function useMuteForStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      backdrop: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: palette.scrim,
      },
      sheet: {
        position: "absolute",
        bottom: 0,
        left: 0,
        right: 0,
        borderTopLeftRadius: radii.xl,
        borderTopRightRadius: radii.xl,
        padding: 18,
        paddingBottom: 30,
        backgroundColor: palette.surfaceElevated,
      },
      handle: {
        alignSelf: "center",
        width: 44,
        height: 4,
        borderRadius: 2,
        backgroundColor: palette.neutral300,
        marginBottom: 14,
      },
      title: { color: palette.text, marginBottom: 4 },
      description: { color: palette.textMuted, marginBottom: space.md },
      row: {
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: 14,
        paddingHorizontal: 14,
        borderRadius: radii.md,
        borderWidth: StyleSheet.hairlineWidth,
        marginBottom: 8,
        borderColor: palette.border,
      },
      rowPressed: { opacity: 0.7 },
      rowLabel: { color: palette.text, flex: 1, marginLeft: 12 },
    })
  );
}
