import { Image } from "expo-image";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  LayoutAnimation,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  UIManager,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import Animated, {
  Easing,
  Extrapolation,
  FadeInUp,
  interpolate,
  type SharedValue,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";

if (
  Platform.OS === "android" &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NetqwixLogo } from "../../../components/brand/NetqwixLogo";
import { Button } from "../../../components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { haptics } from "../../../lib/haptics";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import {
  introSlideAccents,
  introSplashAccent,
  introSplashBg,
  radii,
  space,
  typography,
  useThemeColors,
  useThemedStyles,
} from "../../../theme";
import { INTRO_SLIDE_DURATION_MS } from "../introConstants";
import { INTRO_SLIDES, type IntroSlide } from "../introSlides";
import { Icon } from "@/components/ui";

type Props = {
  onGetStarted: () => void | Promise<void>;
  /** When true, skip persists completion (first launch only). */
  persistOnSkip?: boolean;
};

export function IntroOnboardingScreen({ onGetStarted }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const reduceMotion = useReduceMotion();
  const styles = useIntroOnboardingStyles();
  const insets = useSafeAreaInsets();
  const { width: pageWidth, height: pageHeight } = useWindowDimensions();
  const listRef = useRef<Animated.FlatList<IntroSlide>>(null);
  const pageRef = useRef(0);
  const autoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [page, setPage] = useState(0);
  const lastPage = INTRO_SLIDES.length - 1;
  const activeSlide = INTRO_SLIDES[page]!;
  const scrollX = useSharedValue(0);

  const clearAutoTimer = useCallback(() => {
    if (autoTimerRef.current) {
      clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
  }, []);

  const finish = useCallback(() => {
    clearAutoTimer();
    haptics.tap();
    void Promise.resolve(onGetStarted());
  }, [clearAutoTimer, onGetStarted]);

  const scrollToPage = useCallback(
    (index: number, animated = true) => {
      const clamped = Math.min(lastPage, Math.max(0, index));
      listRef.current?.scrollToIndex({ index: clamped, animated });
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      pageRef.current = clamped;
      setPage(clamped);
    },
    [lastPage]
  );

  const goNext = useCallback(() => {
    clearAutoTimer();
    if (pageRef.current >= lastPage) {
      finish();
      return;
    }
    haptics.tap();
    scrollToPage(pageRef.current + 1);
  }, [clearAutoTimer, finish, lastPage, scrollToPage]);

  const onSkip = finish;

  const scheduleAutoAdvance = useCallback(() => {
    clearAutoTimer();
    // Auto-advancing slides can't be paused by people using reduce-motion /
    // assistive tech, so they advance manually with the Continue button.
    if (reduceMotion || pageRef.current >= lastPage) return;
    autoTimerRef.current = setTimeout(() => {
      scrollToPage(pageRef.current + 1);
    }, INTRO_SLIDE_DURATION_MS);
  }, [clearAutoTimer, lastPage, reduceMotion, scrollToPage]);

  useEffect(() => {
    pageRef.current = page;
    scheduleAutoAdvance();
    return clearAutoTimer;
  }, [page, scheduleAutoAdvance, clearAutoTimer]);

  const progress = useSharedValue(0);
  const trackWidth = useSharedValue(0);

  useEffect(() => {
    progress.value = 0;
    if (page < lastPage && !reduceMotion) {
      progress.value = withTiming(1, {
        duration: INTRO_SLIDE_DURATION_MS,
        easing: Easing.linear,
      });
    }
  }, [page, lastPage, progress, reduceMotion]);

  const progressStyle = useAnimatedStyle(() => ({
    width: trackWidth.value * progress.value,
  }));

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollX.value = e.contentOffset.x;
    },
  });

  const onScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const next = Math.round(e.nativeEvent.contentOffset.x / pageWidth);
      const clamped = Math.min(lastPage, Math.max(0, next));
      if (clamped !== pageRef.current) {
        clearAutoTimer();
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        haptics.select();
        pageRef.current = clamped;
        setPage(clamped);
      }
    },
    [clearAutoTimer, lastPage, pageWidth]
  );

  const title = t(activeSlide.titleKey, {
    defaultValue:
      activeSlide.id === "leap"
        ? "Level up your game"
        : activeSlide.id === "coaches"
          ? "Find your perfect coach"
          : "Train live, anywhere",
  });
  const body = t(activeSlide.bodyKey, {
    defaultValue:
      activeSlide.id === "leap"
        ? "Get 1-on-1 coaching from verified experts."
        : activeSlide.id === "coaches"
          ? "Browse by sport, skill level, and schedule."
          : "HD video sessions, videos, and game plans in your locker.",
  });
  const badge = t(activeSlide.badgeKey, {
    defaultValue:
      activeSlide.id === "leap"
        ? "Live coaching"
        : activeSlide.id === "coaches"
          ? "Verified experts"
          : "All-in-one",
  });

  return (
    <View style={styles.root}>
      <View style={[styles.safe, { paddingTop: insets.top }]}>
        <View style={styles.topBar}>
          <NetqwixLogo variant="wordmark" maxWidth={148} height={40} compact align="start" />
          <Pressable
            onPress={onSkip}
            hitSlop={12}
            disabled={page >= lastPage}
            style={[styles.skipBtn, page >= lastPage && { opacity: 0 }]}
            importantForAccessibility={page >= lastPage ? "no-hide-descendants" : "auto"}
            accessibilityRole="button"
            accessibilityLabel={t("intro.skip", { defaultValue: "Skip" })}
          >
            <Text style={[styles.skip, { color: c.textMuted }]}>
              {t("intro.skip", { defaultValue: "Skip" })}
            </Text>
          </Pressable>
        </View>

        <Animated.FlatList
          ref={listRef}
          data={[...INTRO_SLIDES]}
          keyExtractor={(item) => item.id}
          horizontal
          pagingEnabled
          bounces={false}
          showsHorizontalScrollIndicator={false}
          style={styles.pager}
          extraData={page}
          onScroll={onScroll}
          scrollEventThrottle={16}
          onScrollBeginDrag={clearAutoTimer}
          onMomentumScrollEnd={onScrollEnd}
          getItemLayout={(_, index) => ({
            length: pageWidth,
            offset: pageWidth * index,
            index,
          })}
          renderItem={({ item, index }) => (
            <View style={[styles.page, { width: pageWidth }]}>
              <IntroSlideHero
                slide={item}
                index={index}
                pageWidth={pageWidth}
                scrollX={scrollX}
                maxImageHeight={pageHeight * 0.4}
                active={item.id === activeSlide.id}
              />
            </View>
          )}
        />

        <View
          style={[
            styles.footerCard,
            {
              backgroundColor: c.surfaceElevated,
              borderColor: c.borderSubtle,
              paddingBottom: Math.max(insets.bottom, space.lg),
            },
          ]}
        >
          <Animated.View
            key={`intro-copy-${page}`}
            entering={FadeInUp.duration(280)}
            style={styles.footerCopy}
          >
            <View style={[styles.badge, { backgroundColor: `${activeSlide.accent}18` }]}>
              <Icon name={activeSlide.icon} size={14} color={activeSlide.accent} />
              <Text style={[styles.badgeText, { color: activeSlide.accent }]}>{badge}</Text>
            </View>

            <Text style={[styles.title, { color: c.text }]}>{title}</Text>
            <Text style={[styles.body, { color: c.textMuted }]}>{body}</Text>
            <View style={styles.chips}>
              {activeSlide.chipKeys.map((key) => (
                <View key={key} style={[styles.chip, { borderColor: c.borderSubtle }]}>
                  <Icon name="checkmark-circle" size={14} color={activeSlide.accent} />
                  <Text style={[styles.chipText, { color: c.text }]}>{t(key)}</Text>
                </View>
              ))}
            </View>
          </Animated.View>

          <View style={styles.segments}>
            {INTRO_SLIDES.map((slide, i) => (
              <View
                key={slide.id}
                style={styles.segment}
                onLayout={(e) => {
                  trackWidth.value = e.nativeEvent.layout.width;
                }}
              >
                {i < page ? <View style={[styles.autoFill, { width: "100%" }]} /> : null}
                {i === page ? (
                  <Animated.View
                    style={[styles.autoFill, reduceMotion || page >= lastPage ? { width: "100%" } : progressStyle]}
                  />
                ) : null}
              </View>
            ))}
          </View>

          <Button
            label={
              page >= lastPage
                ? t("intro.getStarted", { defaultValue: "Get started" })
                : t("intro.next", { defaultValue: "Continue" })
            }
            size="lg"
            onPress={goNext}
          />
        </View>
      </View>
    </View>
  );
}

function IntroSlideHero({
  slide,
  index,
  pageWidth,
  scrollX,
  active,
  maxImageHeight,
}: {
  slide: IntroSlide;
  index: number;
  pageWidth: number;
  scrollX: SharedValue<number>;
  active: boolean;
  maxImageHeight: number;
}) {
  const c = useThemeColors();
  const styles = useIntroOnboardingStyles();
  const scale = useSharedValue(active ? 1 : 0.94);
  const opacity = useSharedValue(active ? 1 : 0.88);

  useEffect(() => {
    scale.value = withSpring(active ? 1 : 0.94, { damping: 16, stiffness: 140 });
    opacity.value = withTiming(active ? 1 : 0.88, { duration: 280 });
  }, [active, opacity, scale]);

  const motionStyle = useAnimatedStyle(() => {
    const parallax = interpolate(
      scrollX.value,
      [(index - 1) * pageWidth, index * pageWidth, (index + 1) * pageWidth],
      [28, 0, -28],
      Extrapolation.CLAMP
    );
    return {
      transform: [{ translateX: parallax }, { scale: scale.value }],
      opacity: opacity.value,
    };
  });

  return (
    <View style={styles.hero}>
      <View
        style={[
          styles.glow,
          { backgroundColor: `${slide.accent}22`, borderColor: `${slide.accent}33` },
        ]}
      />
      <Animated.View style={[styles.heroMotion, motionStyle]}>
        <View
          style={[
            styles.imageFrame,
            {
              maxWidth: Math.min(320, maxImageHeight * 0.8),
              borderColor: `${slide.accent}44`,
              shadowColor: slide.accent,
            },
          ]}
        >
          <Image
            source={slide.image}
            style={styles.heroImage}
            contentFit="cover"
            accessibilityRole="image"
            transition={320}
          />
          <View style={[styles.iconBadge, { backgroundColor: slide.accent }]}>
            <Icon name={slide.icon} size={18} color={c.brandTextOn} />
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

function useIntroOnboardingStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: introSplashBg },
      safe: { flex: 1 },
      topBar: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingHorizontal: space.lg,
        paddingVertical: space.sm,
      },
      skipBtn: {
        minHeight: 44,
        justifyContent: "center",
        paddingHorizontal: space.sm,
        paddingVertical: space.xs,
        borderRadius: radii.pill,
      },
      skip: { ...typography.labelStrong },
      pager: { flex: 1 },
      page: { flex: 1, justifyContent: "center" },
      hero: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: space.lg,
        paddingTop: space.sm,
      },
      heroMotion: {
        width: "100%",
        alignItems: "center",
      },
      glow: {
        position: "absolute",
        width: "88%",
        maxWidth: 320,
        aspectRatio: 1,
        borderRadius: 999,
        borderWidth: 1,
      },
      imageFrame: {
        width: "100%",
        maxWidth: 320,
        aspectRatio: 4 / 5,
        borderRadius: radii.xl,
        overflow: "hidden",
        borderWidth: 1.5,
        backgroundColor: palette.surfaceElevated,
        ...Platform.select({
          ios: {
            shadowOffset: { width: 0, height: 12 },
            shadowOpacity: 0.18,
            shadowRadius: 20,
          },
          android: { elevation: 8 },
          default: {},
        }),
      },
      heroImage: {
        width: "100%",
        height: "100%",
      },
      iconBadge: {
        position: "absolute",
        top: space.md,
        right: space.md,
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: "center",
        justifyContent: "center",
      },
      footerCard: {
        marginHorizontal: space.md,
        marginBottom: space.sm,
        borderRadius: radii.xl,
        borderWidth: StyleSheet.hairlineWidth,
        paddingHorizontal: space.lg,
        paddingTop: space.lg,
        gap: space.sm,
        ...Platform.select({
          ios: {
            shadowColor: introSlideAccents.coaches,
            shadowOffset: { width: 0, height: -4 },
            shadowOpacity: 0.08,
            shadowRadius: 16,
          },
          android: { elevation: 6 },
          default: {},
        }),
      },
      footerCopy: {
        gap: space.sm,
      },
      badge: {
        alignSelf: "center",
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: radii.pill,
      },
      badgeText: { ...typography.captionStrong, letterSpacing: 0.3 },
      title: {
        ...typography.titleLg,
        textAlign: "center",
        letterSpacing: -0.3,
      },
      body: {
        ...typography.body,
        textAlign: "center",
        lineHeight: 23,
      },
      segments: { flexDirection: "row", gap: 6, marginVertical: space.xs },
      segment: {
        flex: 1,
        height: 4,
        borderRadius: 2,
        overflow: "hidden",
        backgroundColor: palette.neutral200,
      },
      autoFill: { height: "100%", borderRadius: 2, backgroundColor: introSplashAccent },
      chips: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6 },
      chip: {
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: radii.pill,
        borderWidth: StyleSheet.hairlineWidth,
      },
      chipText: { ...typography.caption },
    })
  );
}
