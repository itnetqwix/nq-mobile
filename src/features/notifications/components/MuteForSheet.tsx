import React, { useState } from "react";
import { ActivityIndicator } from "react-native";
import { GroupedRows, ListRow, Sheet } from "../../../components/ui";
import { haptics } from "../../../lib/haptics";
import { space, useThemeColors } from "../../../theme";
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
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Mute notifications"
      description="We'll keep delivering urgent calls and session-starting alerts."
      showClose
    >
      <GroupedRows inset={space.md + 40 + space.md}>
        {OPTIONS.map((opt) => (
          <ListRow
            key={opt.id}
            icon="moon-outline"
            title={opt.label}
            haptic="none"
            onPress={busyId === null ? () => void handlePick(opt) : undefined}
            rightAdornment={
              busyId === opt.id ? <ActivityIndicator color={c.brandAccent} size="small" /> : undefined
            }
          />
        ))}
      </GroupedRows>
    </Sheet>
  );
}
