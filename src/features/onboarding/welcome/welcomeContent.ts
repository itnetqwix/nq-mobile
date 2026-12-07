import type { IconName } from "@/components/ui";
import type { TourId } from "../tour/tourSteps";

type WelcomeContent = {
  role: "enthusiast" | "expert";
  /** Rows are ordered stages rather than benefits (application under review). */
  timeline?: boolean;
  rows: { id: string; icon: IconName }[];
};

export const WELCOME_CONTENT: Record<TourId, WelcomeContent> = {
  trainee: {
    role: "enthusiast",
    rows: [
      { id: "r1", icon: "search-outline" },
      { id: "r2", icon: "videocam-outline" },
      { id: "r3", icon: "wallet-outline" },
    ],
  },
  trainer_approved: {
    role: "expert",
    rows: [
      { id: "r1", icon: "calendar-outline" },
      { id: "r2", icon: "videocam-outline" },
      { id: "r3", icon: "wallet-outline" },
    ],
  },
  trainer_intro: {
    role: "expert",
    timeline: true,
    rows: [
      { id: "r1", icon: "document-text-outline" },
      { id: "r2", icon: "shield-checkmark-outline" },
      { id: "r3", icon: "calendar-outline" },
    ],
  },
};
