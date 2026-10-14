import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { Keyboard, Platform, type View } from "react-native";

/**
 * How many px of `containerRef` the Android keyboard currently covers.
 *
 * `softwareKeyboardLayoutMode: resize` does not reliably shrink Modal windows when the app is
 * edge-to-edge, which leaves pinned footers behind the keyboard. Measuring the real overlap
 * (instead of assuming the window resized, or always adding the keyboard height) stays correct
 * either way and never double-counts. Always 0 on iOS, where KeyboardAvoidingView handles it.
 */
export function useAndroidKeyboardOverlap(containerRef: RefObject<View | null>) {
  const [overlap, setOverlap] = useState(0);
  const keyboardTopRef = useRef<number | null>(null);

  const measure = useCallback(() => {
    const keyboardTop = keyboardTopRef.current;
    if (keyboardTop == null) {
      setOverlap(0);
      return;
    }
    containerRef.current?.measureInWindow((_x, y, _w, h) => {
      setOverlap(Math.max(0, Math.round(y + h - keyboardTop)));
    });
  }, [containerRef]);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    const onShow = Keyboard.addListener("keyboardDidShow", (e) => {
      keyboardTopRef.current = e.endCoordinates.screenY;
      measure();
    });
    const onHide = Keyboard.addListener("keyboardDidHide", () => {
      keyboardTopRef.current = null;
      setOverlap(0);
    });
    return () => {
      onShow.remove();
      onHide.remove();
    };
  }, [measure]);

  // Window resizes (when they happen) re-trigger layout; re-measure so we drop to 0 instead of double-padding.
  const onLayout = useCallback(() => {
    if (Platform.OS === "android" && keyboardTopRef.current != null) measure();
  }, [measure]);

  return { overlap, onLayout };
}
