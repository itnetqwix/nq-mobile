/**
 * Dimmed full-screen overlay with a rounded cutout around the current step's real
 * component (SVG mask) and a tooltip card with Back / Next / Skip.
 * Steps whose target can't be measured fall back to a centred card.
 */

import React, { useEffect, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Svg, { Defs, Mask, Rect } from "react-native-svg";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { haptics } from "../../../lib/haptics";
import { radii, space, useThemeColors } from "../../../theme";
import { useTour, type TourRect } from "./TourContext";

const AnimatedRect = Animated.createAnimatedComponent(Rect);
const MOVE_MS = 380;
const EASE = Easing.bezier(0.22, 1, 0.36, 1);
const PAD = 6;
const CARD_MAX = 340;
const GAP = 14;

export function SpotlightTourOverlay() {
  const { active, measureTarget, next, back, finish } = useTour();
  const c = useThemeColors();
  const { t } = useAppTranslation();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [rect, setRect] = useState<TourRect | null>(null);
  const [cardH, setCardH] = useState(180);
  const reduceMotion = useReduceMotion();
  const ready = useRef(false);
  // Animated geometry: cutout (hx/hy/hw/hh) and card position. First layout snaps, later ones glide.
  const hx = useSharedValue(0);
  const hy = useSharedValue(0);
  const hw = useSharedValue(0);
  const hh = useSharedValue(0);
  const cardTopV = useSharedValue(0);
  const cardLeftV = useSharedValue(0);
  const scrim = useSharedValue(0);

  const step = active ? active.steps[active.index] : null;
  const targetId = step?.targetId ?? null;

  const stepId = step?.id ?? null;

  useEffect(() => {
    // Drop the old cutout: the next step is usually on a different page.
    setRect(null);
    if (!targetId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    let previous = "";
    let tries = 0;
    // Wait for the page transition, then accept the target once it stops moving.
    const poll = () => {
      void measureTarget(targetId).then((r) => {
        if (cancelled) return;
        const onScreen = !!r && r.x >= -1 && r.x < width && r.y >= 0 && r.y < height;
        const key = onScreen && r ? [r.x, r.y, r.width, r.height].map(Math.round).join("|") : "";
        if (key && key === previous) setRect(r);
        previous = key;
        // Keep checking for a while: content loading above the target can push it down.
        if (++tries < 16) timer = setTimeout(poll, 150);
      });
    };
    timer = setTimeout(poll, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [stepId, targetId, measureTarget, width, height]);

  const isLast = !!active && active.index === active.steps.length - 1;
  const cardW = Math.min(CARD_MAX, width - space.md * 2);
  const hole = rect
    ? {
        x: Math.max(0, rect.x - PAD),
        y: Math.max(0, rect.y - PAD),
        w: rect.width + PAD * 2,
        h: rect.height + PAD * 2,
      }
    : null;

  let cardTop = (height - cardH) / 2;
  let cardLeft = (width - cardW) / 2;
  if (hole) {
    const below = hole.y + hole.h + GAP;
    const fitsBelow = below + cardH < height - insets.bottom - space.sm;
    // Neither side fits (tall target) → pin to the bottom, over the lower part of it.
    const above = hole.y - GAP - cardH;
    const bottom = height - insets.bottom - space.sm - cardH;
    cardTop = fitsBelow ? below : above >= insets.top + space.sm ? above : bottom;
    cardLeft = Math.min(Math.max(space.md, hole.x + hole.w / 2 - cardW / 2), width - cardW - space.md);
  } else if (step?.route) {
    // Page step with nothing to spotlight: stay low so the opened page is visible.
    cardTop = height - insets.bottom - space.md - cardH;
  }

  const holeKey = hole ? `${hole.x}|${hole.y}|${hole.w}|${hole.h}` : "none";
  const isActive = !!active && !!step;

  useEffect(() => {
    if (!isActive) {
      ready.current = false;
      scrim.value = 0;
      return;
    }
    // Hole collapses to a point at screen centre for target-less (centred card) steps.
    const tx = hole ? hole.x : width / 2;
    const ty = hole ? hole.y : height / 2;
    const tw = hole ? hole.w : 0;
    const th = hole ? hole.h : 0;
    if (!ready.current || reduceMotion) {
      hx.value = tx; hy.value = ty; hw.value = tw; hh.value = th;
      cardTopV.value = cardTop; cardLeftV.value = cardLeft;
      scrim.value = reduceMotion ? 1 : withTiming(1, { duration: 280 });
      ready.current = true;
      return;
    }
    const cfg = { duration: MOVE_MS, easing: EASE };
    hx.value = withTiming(tx, cfg); hy.value = withTiming(ty, cfg);
    hw.value = withTiming(tw, cfg); hh.value = withTiming(th, cfg);
    cardTopV.value = withTiming(cardTop, cfg); cardLeftV.value = withTiming(cardLeft, cfg);
  }, [isActive, holeKey, Math.round(cardTop), Math.round(cardLeft), reduceMotion, width, height]);

  const maskProps = useAnimatedProps(() => ({
    x: hx.value,
    y: hy.value,
    width: hw.value,
    height: hh.value,
  }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: scrim.value }));
  const ringStyle = useAnimatedStyle(() => ({
    left: hx.value,
    top: hy.value,
    width: hw.value,
    height: hh.value,
    opacity: hw.value > 1 ? scrim.value : 0,
  }));
  const cardStyle = useAnimatedStyle(() => ({
    top: cardTopV.value,
    left: cardLeftV.value,
    opacity: scrim.value,
  }));

  if (!active || !step) return null;

  const onNext = () => {
    haptics.select();
    if (isLast) finish("complete");
    else next();
  };

  return (
    <Modal visible transparent statusBarTranslucent animationType="none" onRequestClose={() => finish("skip")}>
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <Animated.View style={[StyleSheet.absoluteFill, scrimStyle]} pointerEvents="none">
          <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
            <Defs>
              <Mask id="tour-mask">
                <Rect x={0} y={0} width={width} height={height} fill="white" />
                <AnimatedRect animatedProps={maskProps} rx={14} fill="black" />
              </Mask>
            </Defs>
            <Rect x={0} y={0} width={width} height={height} fill={step.route ? "rgba(8,10,28,0.62)" : "rgba(8,10,28,0.82)"} mask="url(#tour-mask)" />
          </Svg>
        </Animated.View>
        {/* Swallow touches on the dimmed area so the UI underneath can't be tapped mid-tour. */}
        <Pressable style={StyleSheet.absoluteFill} onPress={() => undefined} accessible={false} />
        <Animated.View
          pointerEvents="none"
          style={[styles.ring, { borderColor: c.brandAccent }, ringStyle]}
        />

        <Animated.View
          onLayout={(e) => setCardH(e.nativeEvent.layout.height)}
          accessibilityViewIsModal
          style={[styles.card, { width: cardW, backgroundColor: c.surfaceElevated }, cardStyle]}
        >
          <Animated.View key={step.id} entering={reduceMotion ? undefined : FadeIn.duration(260).delay(120)}>
          <View style={styles.headRow}>
            <View style={[styles.iconWrap, { backgroundColor: c.brandSubtle }]}>
              <Icon name={step.icon} size={20} color={c.brand} />
            </View>
            <Text style={[styles.counter, { color: c.textMuted }]}>
              {t("onboarding.counter", { current: active.index + 1, total: active.steps.length })}
            </Text>
          </View>
          <Text style={[styles.title, { color: c.text }]} accessibilityRole="header">
            {t(step.titleKey)}
          </Text>
          <Text style={[styles.body, { color: c.textSecondary }]}>{t(step.bodyKey)}</Text>
          {step.bulletKeys.map((key) => (
            <View key={key} style={styles.bullet}>
              <Icon name="checkmark-circle" size={16} color={c.brand} />
              <Text style={[styles.bulletText, { color: c.text }]}>{t(key)}</Text>
            </View>
          ))}

          <View style={[styles.track, { backgroundColor: c.borderSubtle }]}>
            <View
              style={[
                styles.fill,
                { backgroundColor: c.brand, width: `${((active.index + 1) / active.steps.length) * 100}%` },
              ]}
            />
          </View>

          <View style={styles.actions}>
            {isLast ? (
              <View />
            ) : (
              <Pressable
                onPress={() => finish("skip")}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t("onboarding.skip", { defaultValue: "Skip" })}
              >
                <Text style={[styles.skip, { color: c.textMuted }]}>{t("onboarding.skip", { defaultValue: "Skip" })}</Text>
              </Pressable>
            )}
            <View style={styles.right}>
              {active.index > 0 ? (
                <Pressable
                  onPress={() => {
                    haptics.select();
                    back();
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  style={styles.backBtn}
                >
                  <Icon name="arrow-back" size={16} color={c.textSecondary} />
                </Pressable>
              ) : null}
              <Pressable
                onPress={onNext}
                accessibilityRole="button"
                style={[styles.nextBtn, { backgroundColor: c.brand }]}
              >
                <Text style={[styles.nextText, { color: c.brandTextOn }]}>
                  {isLast
                    ? t("onboarding.tour.done", { defaultValue: "Got it" })
                    : t("onboarding.next", { defaultValue: "Next" })}
                </Text>
              </Pressable>
            </View>
          </View>
          </Animated.View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  ring: { position: "absolute", borderWidth: 2, borderRadius: 14 },
  card: {
    position: "absolute",
    overflow: "hidden",
    borderRadius: radii.lg,
    padding: space.md,
    gap: space.xs,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  headRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  iconWrap: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  counter: { fontSize: 12, fontWeight: "600" },
  title: { fontSize: 18, fontWeight: "800", marginTop: space.xs },
  body: { fontSize: 14, lineHeight: 20 },
  bullet: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  bulletText: { flex: 1, fontSize: 13, lineHeight: 18 },
  track: { height: 4, borderRadius: 2, overflow: "hidden", marginTop: space.xs },
  fill: { height: "100%", borderRadius: 2 },
  actions: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: space.sm },
  skip: { fontSize: 14, fontWeight: "600" },
  right: { flexDirection: "row", alignItems: "center", gap: space.sm },
  backBtn: { padding: 8 },
  nextBtn: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: radii.pill, minWidth: 80, alignItems: "center" },
  nextText: { fontSize: 14, fontWeight: "700" },
});
