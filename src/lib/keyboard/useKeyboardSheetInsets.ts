import { useEffect, useState } from "react";
import { Dimensions, Keyboard, Platform, type KeyboardEvent } from "react-native";

/**
 * Keyboard height + open state for sheet/form screens (share, invite, upload).
 *
 * iOS also fires `keyboardWillChangeFrame` when the keyboard grows or shrinks while it stays
 * open (QuickType/autofill bar appearing, switching keyboards, tapping between inputs). Listening
 * only to show/hide kept the first, shorter height, so pinned footers were lifted "a little" and
 * still ended up partly behind the keyboard.
 */
export function useKeyboardSheetInsets() {
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const apply = (e: KeyboardEvent) => {
      const { height, screenY } = e.endCoordinates;
      // A frame that starts at/below the screen bottom is a hide animation (or a floating iPad keyboard).
      const docked = height > 0 && screenY < Dimensions.get("screen").height - 1;
      setKeyboardOpen(docked);
      setKeyboardHeight(docked ? height : 0);
    };
    const reset = () => {
      setKeyboardOpen(false);
      setKeyboardHeight(0);
    };
    const subs =
      Platform.OS === "ios"
        ? [
            Keyboard.addListener("keyboardWillShow", apply),
            Keyboard.addListener("keyboardWillChangeFrame", apply),
            Keyboard.addListener("keyboardWillHide", reset),
          ]
        : [
            Keyboard.addListener("keyboardDidShow", apply),
            Keyboard.addListener("keyboardDidHide", reset),
          ];
    return () => subs.forEach((s) => s.remove());
  }, []);

  return { keyboardOpen, keyboardHeight };
}
