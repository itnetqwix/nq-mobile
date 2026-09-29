/**
 * Keyboard-safe modal shell for forms with TextInput fields.
 * Use for any Modal + TextInput combo to prevent the keyboard from covering inputs/actions.
 *
 * KeyboardAvoidingView is the only keyboard mechanism here: stacking it with
 * `automaticallyAdjustKeyboardInsets` or keyboard-height padding double-counts
 * the keyboard and leaves a jumpy gap above it.
 */
import React from "react";
import {
  KeyboardAvoidingView,
  Modal,
  ScrollView,
  StyleSheet,
  View,
  type ModalProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { keyboardAvoidingBehavior, useKeyboardSheetInsets } from "../../lib/keyboard";
import { pageSheetKeyboardOffset } from "../../lib/ui/useOverlaySheetStyles";
import { space, useThemeColors } from "../../theme";

export type KeyboardFormModalProps = {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  /** Fixed footer (submit buttons) — stays above keyboard via KAV sibling layout. */
  footer?: React.ReactNode;
  presentationStyle?: ModalProps["presentationStyle"];
  animationType?: ModalProps["animationType"];
  transparent?: boolean;
  /** Bottom padding inside ScrollView content (default: insets.bottom + space.md). */
  scrollBottomPadding?: number;
  keyboardVerticalOffset?: number;
  contentContainerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
};

export function KeyboardFormModal({
  visible,
  onClose,
  children,
  footer,
  presentationStyle = "pageSheet",
  animationType = "slide",
  transparent = false,
  scrollBottomPadding,
  keyboardVerticalOffset,
  contentContainerStyle,
  style,
}: KeyboardFormModalProps) {
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  const { keyboardOpen } = useKeyboardSheetInsets();
  const isPageSheet = presentationStyle === "pageSheet";
  const kavOffset =
    keyboardVerticalOffset ??
    (isPageSheet ? pageSheetKeyboardOffset(insets) : insets.top + 8);
  const bottomPad = scrollBottomPadding ?? (footer ? space.md : insets.bottom + space.md);

  return (
    <Modal
      visible={visible}
      animationType={animationType}
      presentationStyle={presentationStyle}
      transparent={transparent}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={[styles.flex, style]}
        behavior={keyboardAvoidingBehavior()}
        keyboardVerticalOffset={kavOffset}
      >
        <ScrollView
          style={styles.flex}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={[
            styles.scrollContent,
            isPageSheet ? styles.scrollContentPageSheet : null,
            { paddingBottom: bottomPad },
            contentContainerStyle,
          ]}
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
        {footer ? (
          <View
            style={[
              styles.footer,
              {
                borderTopColor: c.border,
                paddingBottom: keyboardOpen ? space.sm : Math.max(insets.bottom, space.md),
              },
            ]}
          >
            {footer}
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
  },
  scrollContentPageSheet: {
    paddingTop: space.sm,
  },
  footer: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
