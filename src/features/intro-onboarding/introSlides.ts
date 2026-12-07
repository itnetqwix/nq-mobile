import { introSlideAccents } from "../../theme";
import { introImages } from "../../constants/images";

export type IntroSlide = {
  id: string;
  image: (typeof introImages)[keyof typeof introImages];
  titleKey: string;
  bodyKey: string;
  badgeKey: string;
  icon: "trending-up" | "people" | "videocam";
  accent: string;
  /** Short feature names under the body copy. */
  chipKeys: string[];
};

export const INTRO_SLIDES: readonly IntroSlide[] = [
  {
    id: "leap",
    image: introImages.leap,
    titleKey: "intro.slides.leap.title",
    bodyKey: "intro.slides.leap.body",
    badgeKey: "intro.slides.leap.badge",
    icon: "trending-up",
    accent: introSlideAccents.leap,
    chipKeys: [1, 2, 3].map((n) => `intro.slides.leap.chip${n}`),
  },
  {
    id: "coaches",
    image: introImages.coaches,
    titleKey: "intro.slides.coaches.title",
    bodyKey: "intro.slides.coaches.body",
    badgeKey: "intro.slides.coaches.badge",
    icon: "people",
    accent: introSlideAccents.coaches,
    chipKeys: [1, 2, 3].map((n) => `intro.slides.coaches.chip${n}`),
  },
  {
    id: "live",
    image: introImages.live,
    titleKey: "intro.slides.live.title",
    bodyKey: "intro.slides.live.body",
    badgeKey: "intro.slides.live.badge",
    icon: "videocam",
    accent: introSlideAccents.live,
    chipKeys: [1, 2, 3].map((n) => `intro.slides.live.chip${n}`),
  },
] as const;
