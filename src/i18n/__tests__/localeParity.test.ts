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
    "pageSub", "inviteFriends", "statOnline", "statExperts", "statFriends",
    "statRequests", "featuredCoaches", "activeNetwork", "liveNow", "discoverPeers", "connect",
    "accept", "message", "errorTitle", "errorDescription", "emptyFriendsTitle",
    "emptyFriendsDescription", "clearFilters", "cancelRequestA11y", "messageA11y",
    "removeA11y", "statusFriends", "statusRequested",
  ].map((k) => `community.${k}`),
  "settings.searchNoResultsTitle",
  "settings.rateApp",
  "settings.rateAppHint",
  "storeReview.title",
  "storeReview.later",
  "storeReview.rate",
  "storeReview.lowRatingCta",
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
  // Plan prompts, autopay and continue-your-plan: fully translated, not English fallbacks
  "common.cancel",
  "common.loading",
  "locker.clipTooLargeBody",
  "locker.clipTooLargeTitle",
  "locker.storageFullBody",
  "locker.storageFullTitle",
  "plans.autopay.a11y",
  "plans.autopay.endsOn",
  "plans.autopay.error",
  "plans.autopay.fromWallet",
  "plans.autopay.keepOn",
  "plans.autopay.label",
  "plans.autopay.pinTitle",
  "plans.autopay.renewsOn",
  "plans.autopay.renewsOnAmount",
  "plans.autopay.toCard",
  "plans.autopay.turnOff",
  "plans.autopay.turnOffBody",
  "plans.autopay.turnOffTitle",
  "plans.autopay.turnOn",
  "plans.autopay.turnOnBodyWallet",
  "plans.autopay.turnOnTitle",
  "plans.cancelAnytime",
  "plans.clipTooLarge.cta",
  "plans.clipTooLarge.upgradeBody",
  "plans.continue.autopayFailed.body",
  "plans.continue.autopayFailed.title",
  "plans.continue.autopayToggle",
  "plans.continue.choosePlan",
  "plans.continue.ended.body",
  "plans.continue.ended.title",
  "plans.continue.ending.body",
  "plans.continue.ending.title",
  "plans.continue.gotIt",
  "plans.continue.info.autopayFailed",
  "plans.continue.info.ended",
  "plans.continue.info.ending",
  "plans.continue.info.paymentFailed",
  "plans.continue.keepPlan",
  "plans.continue.later",
  "plans.continue.manage",
  "plans.continue.paymentFailed.body",
  "plans.continue.paymentFailed.title",
  "plans.continue.renew",
  "plans.continue.renewsSoon.body",
  "plans.continue.handoffError",
  "plans.continue.handoffUnavailable",
  "plans.continue.openWebAgain",
  "plans.continue.slowAutopay.body",
  "plans.continue.slowAutopay.title",
  "plans.continue.waitingAutopay.body",
  "plans.continue.waitingAutopay.title",
  "plans.continue.refresh",
  "plans.continue.slow.body",
  "plans.continue.slow.title",
  "plans.continue.waiting.body",
  "plans.continue.waiting.title",
  "plans.continue.when.inDays",
  "plans.continue.when.onDate",
  "plans.continue.when.soon",
  "plans.continue.when.today",
  "plans.continue.when.tomorrow",
  "plans.continue.renewsSoon.title",
  "plans.continue.updatePayment",
  "plans.insightsEnded.body",
  "plans.insightsEnded.title",
  "plans.manage.accessUntil",
  "plans.manage.billing",
  "plans.manage.billingInvoices",
  "plans.manage.card",
  "plans.manage.changePlan",
  "plans.manage.endedOn",
  "plans.manage.endsOn",
  "plans.manage.keepCurrent",
  "plans.manage.actionError",
  "plans.manage.turnOffAutoRenew",
  "plans.manage.cancelPlan",
  "plans.manage.cancelTitle",
  "plans.manage.cancelBody",
  "plans.manage.cancelBodyNoDate",
  "plans.manage.lockerFull",
  "plans.manage.nextCharge",
  "plans.manage.off",
  "plans.manage.on",
  "plans.manage.oneTime",
  "plans.manage.paidWith",
  "plans.manage.plan",
  "plans.manage.renewsOn",
  "plans.manage.scheduled",
  "plans.manage.scheduledNextRenewal",
  "plans.manage.status.active",
  "plans.manage.status.ended",
  "plans.manage.status.notRenewing",
  "plans.manage.status.paymentFailed",
  "plans.manage.status.renewalFailed",
  "plans.manage.statusLabel",
  "plans.manage.storage",
  "plans.manage.title",
  "plans.manage.turnOnAutoRenew",
  "plans.manage.wallet",
  "plans.nudge.blocked.body",
  "plans.nudge.blocked.title",
  "plans.nudge.cta",
  "plans.nudge.dismiss",
  "plans.nudge.fixPayment",
  "plans.nudge.pastDue.body",
  "plans.nudge.pastDue.title",
  "plans.nudge.soft.body",
  "plans.nudge.soft.title",
  "plans.nudge.strong.body",
  "plans.nudge.strong.title",
  "plans.payWithWallet",
  "plans.popular",
  "plans.reason.default.body",
  "plans.reason.default.title",
  "plans.reason.pastDue.body",
  "plans.reason.pastDue.title",
  "plans.reason.recording.body",
  "plans.reason.recording.title",
  "plans.reason.storageFull.body",
  "plans.reason.storageFull.title",
  "plans.reason.uploadBlocked.body",
  "plans.reason.uploadBlocked.title",
  "plans.renew.adds",
  "plans.renew.cardStartsToday",
  "plans.renew.cta",
  "plans.renew.resume",
  "plans.success.body",
  "plans.success.done",
  "plans.success.title",
  "plans.summary.a11y",
  "plans.summary.manage",
  "plans.summary.manageOnWeb",
  "plans.summary.upgrade",
  "plans.upsell.addsStorage",
  "plans.upsell.ctaPlan",
  "plans.upsell.endingSoon.body",
  "plans.upsell.endingSoon.title",
  "plans.upsell.keepPlan",
  "plans.upsell.reason.endingSoon.body",
  "plans.upsell.reason.endingSoon.title",
  "plans.upsell.reason.nextTier.body",
  "plans.upsell.reason.nextTier.title",
  "plans.upsell.reason.winBack.body",
  "plans.upsell.reason.winBack.title",
  "plans.upsell.recording.body",
  "plans.upsell.recording.cta",
  "plans.upsell.recording.title",
  "plans.upsell.recordingsLockedA11y",
  "plans.upsell.winBack.body",
  "plans.upsell.winBack.title",
  "plans.whatYouGet",
  "plans.yourLocker",
  "storage.checkoutError",
  "storage.currentBadge",
  "storage.interval.monthly",
  "storage.interval.yearly",
  "storage.perMonth",
  "storage.perYear",
  "storage.yearlySavings",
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

/** Words that are genuinely identical in the target language (not a missing translation). */
const COGNATES: Record<string, string[]> = { es: ["plans.popular"] };

describe("plan flows are translated, not English fallbacks", () => {
  const planKeys = GUARDED.filter((k) => k.startsWith("plans.") || k.startsWith("storage.") || k === "common.loading" || k === "common.cancel" || k.startsWith("locker.storageFull") || k.startsWith("locker.clipTooLarge"));
  for (const [code, tree] of Object.entries(LOCALES)) {
    it(`${code} actually translates the plan strings`, () => {
      const same = planKeys.filter((k) => {
        const v = get(tree, k);
        const e = get(en as Tree, k);
        return typeof v === "string" && v === e && !(COGNATES[code] ?? []).includes(k);
      });
      expect(same).toEqual([]);
    });
  }
});
