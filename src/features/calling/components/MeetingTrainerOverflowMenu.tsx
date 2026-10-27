import React, { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { meetingTheme } from "../meetingTheme";
import { Icon, type IconName } from "@/components/ui";

export type TrainerOverflowAction =
  | "lock"
  | "audio"
  | "record"
  | "screenshots"
  | "screenshot"
  | "gallery";

type MenuItem = {
  id: TrainerOverflowAction;
  label: string;
  icon: IconName;
  disabled?: boolean;
  active?: boolean;
};

type Props = {
  items: MenuItem[];
  onSelect: (id: TrainerOverflowAction) => void;
  disabled?: boolean;
};

/** Google Meet–style ⋮ menu for secondary trainer controls. */
export function MeetingTrainerOverflowMenu({ items, onSelect, disabled }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        disabled={disabled}
        hitSlop={10}
        style={({ pressed }) => [
          styles.trigger,
          pressed && { opacity: 0.85 },
          disabled && { opacity: 0.4 },
        ]}
        accessibilityRole="button"
        accessibilityLabel="More options"
      >
        <Icon name="ellipsis-vertical" size={14} color={meetingTheme.chromeIcon} />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <View style={styles.menu}>
            {items.map((item) => (
              <Pressable
                key={item.id}
                style={[styles.row, item.disabled && styles.rowDisabled]}
                disabled={item.disabled}
                onPress={() => {
                  setOpen(false);
                  onSelect(item.id);
                }}
                accessibilityRole="button"
                accessibilityLabel={item.label}
              >
                <Icon
                  name={item.icon}
                  size={20}
                  color={item.active ? meetingTheme.modalPrimary : meetingTheme.modalText}
                />
                <Text style={[styles.rowLabel, item.active && styles.rowLabelActive]}>
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: meetingTheme.chromeBtnBg,
    borderWidth: 1,
    borderColor: meetingTheme.chromeBorder,
  },
  backdrop: {
    flex: 1,
    backgroundColor: meetingTheme.modalBackdrop,
    justifyContent: "flex-start",
    alignItems: "flex-end",
    paddingTop: 100,
    paddingRight: 12,
  },
  menu: {
    minWidth: 220,
    backgroundColor: meetingTheme.modalSurface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: meetingTheme.modalBorder,
    overflow: "hidden",
    shadowColor: meetingTheme.black,
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: meetingTheme.modalBorder,
  },
  rowDisabled: { opacity: 0.45 },
  rowLabel: { fontSize: 15, color: meetingTheme.modalText, fontWeight: "500" },
  rowLabelActive: { fontWeight: "700", color: meetingTheme.modalPrimary },
});
