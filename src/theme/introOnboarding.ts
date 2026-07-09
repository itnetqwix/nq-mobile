/** Intro onboarding — branded slide accents and splash wash (fixed light palette). */
export const introSlideAccents = {
  leap: "#1976D2",
  coaches: "#0F2B5B",
  live: "#2E7D32",
} as const;

export type IntroSlideAccentId = keyof typeof introSlideAccents;

/** Light branded wash behind the intro carousel (not scheme-dependent). */
export const introSplashBg = "#E8F1FF";
export const introSplashBgTop = "#F4F8FF";
export const introSplashAccent = "#1976d2";
