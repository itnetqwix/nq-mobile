/**
 * Keeps inputs and their buttons above the keyboard, in screens and inside a `<Modal>`.
 *
 * With edge-to-edge, Android does not shrink the window for the keyboard even in
 * `resize` mode, so Android pads by the measured overlap (0 if the window did shrink).
 * iOS keeps KeyboardAvoidingView padding.
 */
import React, { useRef } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  View,
  type KeyboardAvoidingViewProps,
  type ViewInstance,
} from "react-native";
import { useAndroidKeyboardOverlap } from "../../lib/keyboard/useAndroidKeyboardOverlap";

type Props = Pick<KeyboardAvoidingViewProps, "children" | "style" | "keyboardVerticalOffset">;

function AndroidKeyboardLiftView({ children, style }: Props) {
  const ref = useRef<ViewInstance>(null);
  const { overlap, onLayout } = useAndroidKeyboardOverlap(ref);
  return (
    <View ref={ref} onLayout={onLayout} collapsable={false} style={[style, overlap > 0 && { paddingBottom: overlap }]}>
      {children}
    </View>
  );
}

export function KeyboardLiftView(props: Props) {
  if (Platform.OS === "android") return <AndroidKeyboardLiftView {...props} />;
  return <KeyboardAvoidingView behavior="padding" {...props} />;
}
