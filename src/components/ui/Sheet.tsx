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

export type SheetProps = {
  visible: boolean;
  onClose: () => void;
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
      backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: c.scrim },
      root: { flex: 1, justifyContent: "flex-end" },
      sheet: {
        backgroundColor: c.surfaceElevated,
        borderTopLeftRadius: radii.xl,
        borderTopRightRadius: radii.xl,
        paddingTop: space.sm,
        paddingHorizontal: space.lg,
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
      body: { paddingTop: space.xs },
      footer: {
        paddingTop: space.smd,
        marginTop: space.smd,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: c.border,
      },
    })
  );

  const finishClose = useCallback(() => {
    setMounted(false);
    dragY.value = 0;
  }, [dragY]);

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

  if (!mounted) return null;

  return (
    <Modal
      visible
      transparent
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.root}>
        <Animated.View style={[styles.backdrop, backdropStyle]} pointerEvents="none" />
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Dismiss" />
        <Animated.View
          onLayout={onSheetLayout}
          style={[
            styles.sheet,
            fullHeight && styles.sheetTall,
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
      </View>
    </Modal>
  );
}
