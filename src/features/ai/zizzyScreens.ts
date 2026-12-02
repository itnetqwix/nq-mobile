/**
 * Where Zizzy sits and what it talks about. Clients send only the id, never a page title.
 * English chip strings in en.json must match nq-backend-main `zizzyChips.ts`.
 */

export const ZIZZY_SCREEN_IDS = [
  "locker",
  "wallet",
  "schedule",
  "book",
  "chats",
  "chat-thread",
  "clips",
  "game-plans",
  "sessions",
  "settings",
  "friends",
  "capture",
  "live-lobby",
  "live-lesson",
] as const;

export type ZizzyScreenId = (typeof ZIZZY_SCREEN_IDS)[number];

export type ZizzySlot = "tab-right" | "tab-left" | "call-left" | "lobby-right";
/** Tabs push a root stack screen; live call keeps an in-place overlay. */
export type ZizzyOpenAs = "stack" | "call-panel";

export type ZizzyPlace = {
  show: boolean;
  slot: ZizzySlot;
  openAs: ZizzyOpenAs;
  /** i18n keys, overlay in front of the role chips when set. */
  chips: { enthusiast: readonly string[]; expert: readonly string[] };
};

const ROLE_NONE = { enthusiast: [] as const, expert: [] as const };

const TAB_PLACE: ZizzyPlace = {
  show: true,
  slot: "tab-right",
  openAs: "stack",
  chips: ROLE_NONE,
};

export const ZIZZY_PLACES: Record<ZizzyScreenId, ZizzyPlace> = {
  locker: TAB_PLACE,
  wallet: {
    ...TAB_PLACE,
    chips: { enthusiast: ["ai.suggest.addFunds"], expert: ["ai.suggest.getPaid"] },
  },
  schedule: {
    ...TAB_PLACE,
    chips: { enthusiast: ["ai.suggest.bookExpert"], expert: ["ai.suggest.setAvailability"] },
  },
  book: TAB_PLACE,
  chats: {
    ...TAB_PLACE,
    // The new-chat button owns the bottom-right corner on this screen.
    slot: "tab-left",
    chips: {
      enthusiast: ["ai.suggest.deleteChat"],
      expert: ["ai.suggest.deleteChat"],
    },
  },
  "chat-thread": {
    ...TAB_PLACE,
    chips: {
      enthusiast: ["ai.suggest.deleteChat"],
      expert: ["ai.suggest.deleteChat"],
    },
  },
  clips: {
    ...TAB_PLACE,
    chips: {
      enthusiast: ["ai.suggest.uploadVideo", "ai.suggest.downloadVideo"],
      expert: ["ai.suggest.uploadVideo", "ai.suggest.downloadVideo"],
    },
  },
  "game-plans": {
    ...TAB_PLACE,
    chips: { enthusiast: ["ai.suggest.gamePlanAfter"], expert: ["ai.suggest.createGamePlan"] },
  },
  sessions: {
    ...TAB_PLACE,
    chips: {
      enthusiast: ["ai.suggest.liveLessonsOverview"],
      expert: ["ai.suggest.liveLessonsOverview"],
    },
  },
  settings: TAB_PLACE,
  friends: {
    ...TAB_PLACE,
    chips: {
      enthusiast: ["ai.suggest.uploadForFriend"],
      expert: ["ai.suggest.uploadForFriend"],
    },
  },
  capture: { show: false, slot: "tab-right", openAs: "stack", chips: ROLE_NONE },
  "live-lobby": {
    show: true,
    slot: "lobby-right",
    openAs: "call-panel",
    chips: {
      enthusiast: ["ai.suggest.joinLesson", "ai.suggest.otherPersonLate", "ai.suggest.cameraMic"],
      expert: ["ai.suggest.joinLesson", "ai.suggest.otherPersonLate", "ai.suggest.cameraMic"],
    },
  },
  "live-lesson": {
    show: false,
    slot: "call-left",
    openAs: "call-panel",
    chips: {
      enthusiast: ["ai.suggest.extendLesson", "ai.suggest.clipsInLesson", "ai.suggest.gamePlanAfter"],
      expert: ["ai.suggest.takeScreenshot", "ai.suggest.playClipInLesson", "ai.suggest.extendLesson"],
    },
  },
};

const ROLE_CHIPS = {
  enthusiast: [
    "ai.suggest.bookExpert",
    "ai.suggest.instant",
    "ai.suggest.cancelRefund",
    "ai.suggest.reschedule",
    "ai.suggest.pricing",
    "ai.suggest.addFunds",
  ],
  expert: [
    "ai.suggest.setAvailability",
    "ai.suggest.getPaid",
    "ai.suggest.instantExpert",
    "ai.suggest.cancelExpert",
    "ai.suggest.getVerified",
    "ai.suggest.createGamePlan",
  ],
} as const;

export function suggestionKeysFor(screen: ZizzyScreenId | undefined, expert: boolean): readonly string[] {
  const base = expert ? ROLE_CHIPS.expert : ROLE_CHIPS.enthusiast;
  const place = screen ? ZIZZY_PLACES[screen] : undefined;
  const overlay = expert ? place?.chips.expert : place?.chips.enthusiast;
  if (!overlay || overlay.length === 0) return base;
  const rest = base.filter((k) => !(overlay as readonly string[]).includes(k));
  return [...overlay, ...rest].slice(0, 6);
}

export function isLiveZizzyScreen(screen?: string | null): boolean {
  return screen === "live-lesson" || screen === "live-lobby";
}

type NavLeaf = { name?: string; params?: Record<string, unknown> | undefined };

/** Map a navigation leaf + ancestor names to a whitelist screen. Unknown → locker. */
export function resolveZizzyScreen(
  leaf: NavLeaf,
  ancestorNames: string[],
  opts?: { threadOpen?: boolean; meetingJoined?: boolean }
): ZizzyScreenId {
  const names = [...ancestorNames, leaf.name].filter(Boolean) as string[];
  // Assistant stack route: keep prior navScreen (syncZizzyNavScreen skips update).
  if (leaf.name === "AIAssistant") return "locker";
  if (names.includes("Meeting")) {
    return opts?.meetingJoined === false ? "live-lobby" : "live-lesson";
  }
  if (names.includes("Capture")) return "capture";
  if (leaf.name === "Schedule" || names.includes("Schedule")) return "schedule";
  if (leaf.name === "BookNow" || names.includes("BookNow")) return "book";
  if (leaf.name === "Account" || names.includes("AccountHome")) return "settings";
  if (names.includes("Chats")) return opts?.threadOpen ? "chat-thread" : "chats";

  const params = leaf.params ?? {};
  if (leaf.name === "ShellSurface") {
    const id = String(params.surfaceId ?? "");
    if (id === "wallet") return "wallet";
    if (id === "clips") return "clips";
    if (id === "gamePlans") return "game-plans";
    if (id === "trainerSchedule") return "schedule";
  }
  if (leaf.name === "DashboardFeature") {
    const id = String(params.featureId ?? "");
    if (id === "book-lesson") return "book";
    if (id === "upcoming-sessions") return "sessions";
    if (id === "friends") return "friends";
    if (id === "students") return "sessions";
  }
  return "locker";
}

export function walkRouteChain(state: { routes?: any[]; index?: number } | undefined): {
  leaf: NavLeaf;
  ancestorNames: string[];
} {
  const ancestorNames: string[] = [];
  let cur: any = state;
  let leaf: NavLeaf = {};
  while (cur?.routes && typeof cur.index === "number") {
    const route = cur.routes[cur.index];
    if (!route) break;
    leaf = { name: route.name, params: route.params };
    if (route.state) {
      ancestorNames.push(route.name);
      cur = route.state;
    } else {
      break;
    }
  }
  return { leaf, ancestorNames };
}
