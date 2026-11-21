import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { Keyboard, Platform, type View, type ViewInstance } from "react-native";

/**
 * How many px of `containerRef` the Android keyboard currently covers.
 *
 * `softwareKeyboardLayoutMode: resize` does not reliably shrink Modal windows when the app is
 * edge-to-edge, which leaves pinned footers behind the keyboard. Measuring the real overlap
 * (instead of assuming the window resized, or always adding the keyboard height) stays correct
 * either way and never double-counts. On iOS this also replaces KeyboardAvoidingView, whose
 * `keyboardVerticalOffset` has to be guessed and is wrong inside a pageSheet (the sheet starts
 * ~130pt below the screen top), which left footer buttons hidden behind the keyboard.
 */
export function useAndroidKeyboardOverlap(containerRef: RefObject<ViewInstance | null>) {
  const [overlap, setOverlap] = useState(0);
  const keyboardTopRef = useRef<number | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const measure = useCallback(() => {
    const keyboardTop = keyboardTopRef.current;
    if (keyboardTop == null) {
      setOverlap(0);
      return;
    }
    containerRef.current?.measureInWindow((_x, y, _w, h) => {
      // keyboardWillShow can fire before the container (still mid pageSheet
      // slide-up, or not yet laid out on first modal open) has a real frame —
      // measureInWindow then returns 0s, zeroing the overlap and leaving the
      // footer under the keyboard. Retry once the layout settles.
      if (h === 0 && keyboardTopRef.current === keyboardTop) {
        if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
        retryTimerRef.current = setTimeout(measure, 100);
        return;
      }
      setOverlap(Math.max(0, Math.round(y + h - keyboardTop)));
    });
  }, [containerRef]);

  useEffect(() => {
    // iOS: use the "will" events so the footer lifts in step with the keyboard animation.
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const onShow = Keyboard.addListener(showEvent, (e) => {
      keyboardTopRef.current = e.endCoordinates.screenY;
      measure();
    });
    const onHide = Keyboard.addListener(hideEvent, () => {
      keyboardTopRef.current = null;
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      setOverlap(0);
    });
    return () => {
      onShow.remove();
      onHide.remove();
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    };
  }, [measure]);

  // Window resizes (when they happen) re-trigger layout; re-measure so we drop to 0 instead of double-padding.
  const onLayout = useCallback(() => {
    if (keyboardTopRef.current != null) measure();
  }, [measure]);

  return { overlap, onLayout };
}
