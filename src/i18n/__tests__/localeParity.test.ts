import ar from "../locales/ar.json";
import de from "../locales/de.json";
import en from "../locales/en.json";
import es from "../locales/es.json";
import fr from "../locales/fr.json";
import ja from "../locales/ja.json";
import ko from "../locales/ko.json";
import ru from "../locales/ru.json";
import zh from "../locales/zh.json";

type Tree = { [key: string]: string | Tree };

const LOCALES: Record<string, Tree> = { ar, de, es, fr, ja, ko, ru, zh } as Record<string, Tree>;

/** Keys added in the Settings + Community overhaul; they must exist in every locale. */
const GUARDED: string[] = [
  ...[
    "pageTitle", "pageSub", "inviteFriends", "statOnline", "statExperts", "statFriends",
    "statRequests", "featuredCoaches", "activeNetwork", "liveNow", "discoverPeers", "connect",
    "accept", "message", "errorTitle", "errorDescription", "emptyFriendsTitle",
    "emptyFriendsDescription", "clearFilters", "cancelRequestA11y", "messageA11y",
    "removeA11y", "statusFriends", "statusRequested",
  ].map((k) => `community.${k}`),
  "settings.searchNoResultsTitle",
  "settings.sessionSection",
  "settings.privacyHint",
  "settings.accountSection",
  "settings.themeSystemShort",
  "settings.themeLightShort",
  "settings.themeDarkShort",
  "friends.privacy.sectionHint",
  "common.openMenu",
  "common.action",
  "common.back",
  // Reviews overhaul
  "reviews.needsReply",
  "reviews.reply",
  "reviews.addReply",
  "reviews.errorTitle",
  "reviews.errorBody",
  "reviews.filter.all",
  "reviews.filter.needsReply",
  "reviews.filter.positive",
  "reviews.filter.critical",
  "reviews.showingStar",
  "reviews.clearFilter",
  "reviews.clearFilters",
  "reviews.emptyFilteredTitle",
  "reviews.emptyFilteredBody",
  "reviews.filterStarA11y",
  "trainerInsights.openReviews",
  // Insights + Sessions overhaul
  "sessions.status.booked",
  "sessions.status.confirmed",
  "sessions.status.completed",
  "sessions.status.cancelled",
  "sessions.status.upcoming",
  "sessions.today",
  "sessions.tomorrow",
  "sessions.dayUnknown",
  "sessions.moreActions",
  "sessions.errorTitle",
  "sessions.errorBody",
  "sessions.refreshFailed",
  "sessions.calendar.hasSessions",
  "sessions.details",
  "trainerInsights.rangeShort.d7",
  "trainerInsights.rangeShort.d30",
  "trainerInsights.rangeShort.d90",
  "trainerInsights.rangeShort.d180",
  "trainerInsights.rangeShort.d365",
  "trainerInsights.updatedAt",
  "trainerInsights.loadingRange",
  "trainerInsights.refreshFailedTitle",
  "trainerInsights.emptyTitle",
  "trainerInsights.emptyBody",
  "trainerInsights.unlockTitle",
  "trainerInsights.deltaFlat",
  "trainerInsights.deltaNew",
  "trainerInsights.a11y.up",
  "trainerInsights.a11y.down",
  "trainerInsights.a11y.flat",
  "trainerInsights.a11y.none",
  "trainerInsights.barReadout",
  "trainerInsights.barHint",
  "locker.chips.upload",
  "locker.chips.gamePlans",
  "locker.chips.recordings",
  "locker.chips.uploadA11y",
  "locker.chips.gamePlansA11y",
  "locker.chips.recordingsA11y",
  "softGate.sessionsTitle",
  "softGate.chatsTitle",
  "softGate.captureTitle",
  "softGate.subtitle",
];

function get(tree: Tree, path: string): string | Tree | undefined {
  return path.split(".").reduce<string | Tree | undefined>((node, part) => {
    if (node === undefined || typeof node === "string") return undefined;
    return node[part];
  }, tree);
}

function leaves(node: string | Tree, prefix: string, out: Record<string, string> = {}) {
  if (typeof node === "string") out[prefix] = node;
  else for (const [k, v] of Object.entries(node)) leaves(v, `${prefix}.${k}`, out);
  return out;
}

const placeholders = (s: string) => (s.match(/\{\{\w+\}\}/g) ?? []).sort().join(",");

describe("locale parity for guarded keys", () => {
  const enLeaves: Record<string, string> = {};
  for (const path of GUARDED) {
    const node = get(en as Tree, path);
    if (node !== undefined) leaves(node, path, enLeaves);
  }

  it("guards a non-trivial set of keys", () => {
    expect(Object.keys(enLeaves).length).toBe(GUARDED.length);
  });

  for (const [code, tree] of Object.entries(LOCALES)) {
    it(`${code} has every guarded key with matching placeholders`, () => {
      const problems: string[] = [];
      for (const [path, enValue] of Object.entries(enLeaves)) {
        const value = get(tree, path);
        if (typeof value !== "string" || value.length === 0) problems.push(`missing ${path}`);
        else if (placeholders(value) !== placeholders(enValue)) problems.push(`placeholder mismatch ${path}`);
      }
      expect(problems).toEqual([]);
    });
  }
});
