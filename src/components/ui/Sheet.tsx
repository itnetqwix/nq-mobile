import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type ViewStyle,
} from "react-native";
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReduceMotion } from "../../lib/a11y/useReduceMotion";
import { CloseButton } from "./CloseButton";
import {
  durations,
  radii,
  space,
  themedShadow,
  typography,
  useTheme,
  useThemedStyles,
} from "../../theme";
import { KeyboardLiftView } from "./KeyboardLiftView";

export type SheetProps = {
  visible: boolean;
  onClose: () => void;
  /**
   * Called once the sheet's native modal is gone. Anything that presents another modal (or a
   * share or payment sheet) starts here, not in the tap that closes this sheet: iOS drops that
   * presentation and can leave the app frozen.
   */
  onClosed?: () => void;
  title?: string;
  description?: string;
  children?: React.ReactNode;
  /** Optional dismiss icon top-right. */
  showClose?: boolean;
  /** Stretch sheet to almost full height (used for forms). */
  fullHeight?: boolean;
  contentStyle?: ViewStyle;
  /** Pinned below the body (e.g. a `StickyCtaBar`-style action row). */
  footer?: React.ReactNode;
  /** Drag the handle/header down to dismiss. Default true. */
  swipeToDismiss?: boolean;
};

/** Drag distance (px) or release velocity past which the sheet dismisses. */
const DISMISS_DISTANCE = 96;
const DISMISS_VELOCITY = 0.9;
/** Longest wait for iOS to report the dismissal before `onClosed` runs anyway. */
const DISMISS_FALLBACK_MS = 600;
/** Used until the sheet reports its real height, so the first frame is already off-screen. */
const INITIAL_SHEET_HEIGHT = 600;

const OPEN_SPRING = { damping: 22, stiffness: 260, mass: 0.8 } as const;

/**
 * Native bottom sheet built on `Modal`.
 *
 * Open: the backdrop fades in while the sheet springs up from the bottom.
 * Close: it slides back down and the backdrop fades out *before* the Modal
 * unmounts (so there is no instant "pop"). Drag the handle or header down to
 * dismiss; release velocity and distance both count. Honors reduce-motion.
 */
export function Sheet({
  visible,
  onClose,
  onClosed,
  title,
  description,
  children,
  showClose,
  fullHeight,
  contentStyle,
  footer,
  swipeToDismiss = true,
}: SheetProps) {
  const insets = useSafeAreaInsets();
  const { scheme } = useTheme();
  const isDark = scheme === "dark";
  const reduceMotion = useReduceMotion();

  /** Keeps the Modal mounted while the exit animation runs. */
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0);
  const dragY = useSharedValue(0);
  const sheetHeight = useSharedValue(INITIAL_SHEET_HEIGHT);

  const styles = useThemedStyles((c) =>
    StyleSheet.create({
      backdrop: { ...StyleSheet.absoluteFill, backgroundColor: c.scrim },
      root: { flex: 1, justifyContent: "flex-end" },
      sheet: {
        backgroundColor: c.surfaceElevated,
        borderTopLeftRadius: radii.xl,
        borderTopRightRadius: radii.xl,
        paddingTop: space.sm,
        paddingHorizontal: space.lg,
        flexShrink: 1,
        ...(Platform.OS === "ios" ? themedShadow("xl", isDark) : { elevation: 12 }),
      },
      sheetTall: { minHeight: "70%" },
      handle: {
        alignSelf: "center",
        width: 36,
        height: 4,
        borderRadius: 2,
        backgroundColor: c.neutral300,
        marginBottom: space.sm,
      },
      header: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space.sm,
        paddingBottom: space.sm,
      },
      title: { ...typography.titleMd, color: c.text },
      description: { ...typography.bodySm, color: c.textMuted, marginTop: 4 },
      closeBtn: { marginTop: -6, marginRight: -6 },
      body: { paddingTop: space.xs, flexShrink: 1, overflow: "hidden" },
      footer: {
        paddingTop: space.smd,
        marginTop: space.smd,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: c.border,
      },
    })
  );

  const onClosedRef = useRef(onClosed);
  onClosedRef.current = onClosed;
  const closedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reportClosed = useCallback(() => {
    if (!closedTimer.current) return;
    clearTimeout(closedTimer.current);
    closedTimer.current = null;
    onClosedRef.current?.();
  }, []);
  useEffect(
    () => () => {
      if (closedTimer.current) clearTimeout(closedTimer.current);
    },
    []
  );

  const finishClose = useCallback(() => {
    setMounted(false);
    dragY.value = 0;
    if (!onClosedRef.current) return;
    // iOS reports through the Modal's onDismiss; Android has no such event.
    closedTimer.current = setTimeout(reportClosed, Platform.OS === "ios" ? DISMISS_FALLBACK_MS : 0);
  }, [dragY, reportClosed]);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      progress.value = reduceMotion
        ? withTiming(1, { duration: 0 })
        : withSpring(1, OPEN_SPRING);
      return;
    }
    if (!mounted) return;
    if (reduceMotion) {
      progress.value = 0;
      finishClose();
      return;
    }
    progress.value = withTiming(
      0,
      { duration: durations.base, easing: Easing.in(Easing.cubic) },
      (finished) => {
        if (finished) runOnJS(finishClose)();
      }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const dragResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 4 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => {
        if (g.dy > 0) dragY.value = g.dy;
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > DISMISS_DISTANCE || g.vy > DISMISS_VELOCITY) {
          // Continue the drag off-screen, then let the parent hide the sheet.
          dragY.value = withTiming(sheetHeight.value, { duration: durations.fast }, (finished) => {
            if (finished) runOnJS(onCloseRef.current)();
          });
        } else {
          dragY.value = withSpring(0, { damping: 20, stiffness: 320, mass: 0.75 });
        }
      },
    })
  ).current;

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 1], [0, 1]) * (1 - Math.min(1, dragY.value / (sheetHeight.value * 1.2))),
  }));
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(progress.value, [0, 1], [sheetHeight.value, 0]) + dragY.value },
    ],
  }));

  const onSheetLayout = (e: LayoutChangeEvent) => {
    sheetHeight.value = e.nativeEvent.layout.height;
  };

  // With `onClosed` the Modal stays rendered (hidden) so iOS can report the dismissal.
  if (!mounted && !onClosed) return null;

  return (
    <Modal
      visible={mounted}
      onDismiss={reportClosed}
      transparent
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <KeyboardLiftView style={styles.root}>
        <Animated.View style={[styles.backdrop, backdropStyle]} pointerEvents="none" />
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Dismiss" />
        <Animated.View
          onLayout={onSheetLayout}
          style={[
            styles.sheet,
            fullHeight && styles.sheetTall,
            // A tall sheet shrinks under the status bar instead of running off the top.
            { marginTop: insets.top },
            { paddingBottom: Math.max(space.lg, insets.bottom + space.sm) },
            sheetStyle,
          ]}
        >
          <View {...(swipeToDismiss ? dragResponder.panHandlers : {})}>
            <View style={styles.handle} />
          </View>
          {(title || showClose) && (
            <View
              style={styles.header}
              {...(swipeToDismiss ? dragResponder.panHandlers : {})}
            >
              <View style={{ flex: 1 }}>
                {title ? <Text style={styles.title}>{title}</Text> : null}
                {description ? <Text style={styles.description}>{description}</Text> : null}
              </View>
              {showClose ? <CloseButton onPress={onClose} size={32} style={styles.closeBtn} /> : null}
            </View>
          )}
          <View style={[styles.body, contentStyle]}>{children}</View>
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </Animated.View>
      </KeyboardLiftView>
    </Modal>
  );
}
