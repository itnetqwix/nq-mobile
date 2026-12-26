import React from "react";
import {
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardSheetInsets } from "../../lib/keyboard";
import { space } from "../../theme";
import { KeyboardLiftView } from "./KeyboardLiftView";

type Props = {
  /** Main scrollable/list region. */
  children: React.ReactNode;
  /** Composer, send bar, or CTA pinned above the keyboard. */
  composer: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  keyboardVerticalOffset?: number;
  /** False when the host moves the whole panel above the keyboard itself. */
  avoidKeyboard?: boolean;
};

/**
 * Chat / support layout: list fills the screen; composer stays above the keyboard.
 */
export function KeyboardStickyComposerLayout({
  children,
  composer,
  style,
  keyboardVerticalOffset = 0,
  avoidKeyboard = true,
}: Props) {
  const insets = useSafeAreaInsets();
  // The keyboard covers the home bar, so its safe area would only leave a gap while typing.
  const { keyboardOpen } = useKeyboardSheetInsets();

  const Root = avoidKeyboard ? KeyboardLiftView : View;

  return (
    <Root
      style={[styles.flex, style]}
      keyboardVerticalOffset={keyboardVerticalOffset}
    >
      <View style={styles.flex}>{children}</View>
      <View style={{ paddingBottom: keyboardOpen ? space.sm : Math.max(insets.bottom, space.xs) }}>{composer}</View>
    </Root>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
