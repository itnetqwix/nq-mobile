/**
 * Central React Query keys — use these everywhere instead of inline string tuples.
 * Invalidate via `queryInvalidation.ts` or RTK `queryCacheListenerMiddleware`.
 */

export const queryKeys = {
  sessions: {
    all: ["sessions"] as const,
    list: (tab: string) => ["sessions", tab] as const,
    upcoming: ["sessions", "upcoming"] as const,
    completed: ["sessions", "completed"] as const,
    detail: (sessionId: string) => ["sessions", "detail", sessionId] as const,
    lookup: (lessonId: string) => ["sessionLookup", lessonId] as const,
    joinReadiness: (lessonId: string) => ["session", "join-readiness", lessonId] as const,
    handoff: (sessionId: string) => ["session", "handoff", sessionId] as const,
    timeline: (bookingId: unknown) => ["sessionTimeline", bookingId] as const,
    cancelQuote: (sessionId: string) => ["session", "cancel-quote", sessionId] as const,
  },
  scheduledMeetings: ["scheduledMeetings"] as const,
  verification: {
    status: ["verification", "status"] as const,
  },
  support: {
    raiseConcernSessions: (kind: "confirmed" | "completed" | "upcoming") =>
      ["raiseConcern", "sessions", kind] as const,
    myRaiseConcerns: ["myRaiseConcerns"] as const,
  },
  featureFlags: (userId: string, accountType: string) => ["featureFlags", userId, accountType] as const,
  packages: {
    all: ["packages"] as const,
    offers: (trainerId: string) => ["packages", "offers", trainerId] as const,
    credits: (trainerId: string) => ["packages", "credits", trainerId] as const,
  },
  notifications: {
    all: ["notifications"] as const,
    inbox: ["notifications"] as const,
    preferences: ["notificationPreferences"] as const,
  },
  wallet: {
    all: ["wallet"] as const,
    balance: ["wallet", "balance"] as const,
    ledger: ["wallet", "ledger"] as const,
    sessionTipsReceived: ["wallet", "session-tips", "received"] as const,
    config: ["wallet", "config"] as const,
    earnings: ["wallet", "earnings"] as const,
    stripeConnect: ["wallet", "stripeConnect"] as const,
    paymentMethods: ["wallet", "paymentMethods"] as const,
    autoTopUp: ["wallet", "autoTopUp"] as const,
    trainerPulse: ["wallet", "trainerPulse"] as const,
    trainerEarningsSeries: (range: string) => ["wallet", "trainerEarningsSeries", range] as const,
    refundTimeline: (key: string) => ["wallet", "refundTimeline", key] as const,
  },
  friends: {
    all: ["friends"] as const,
    list: ["friends"] as const,
    requests: ["friendRequests"] as const,
    sentRequests: ["sentFriendRequests"] as const,
    forClipShare: ["friends", "forClipShare"] as const,
    content: (friendId: string) => ["friends", "content", friendId] as const,
    uploadStorage: (friendId: string) => ["friends", "uploadStorage", friendId] as const,
    clips: (friendId: string) => ["friends", "clips", friendId] as const,
    gamePlans: (friendId: string) => ["friends", "gamePlans", friendId] as const,
  },
  chats: {
    all: ["chat"] as const,
    conversations: ["conversations"] as const,
    messages: (chatId: string) => ["chatMessages", chatId] as const,
    archived: ["chat", "archived"] as const,
    groupMembers: (groupId: string, search?: string) =>
      search !== undefined
        ? (["groupMembers", groupId, search] as const)
        : (["groupMembers", groupId] as const),
    groupInvites: ["groupInvites"] as const,
    globalSearch: (q: string) => ["chat", "globalSearch", q] as const,
    scheduled: ["chat", "scheduled"] as const,
    pinned: (conversationId: string) => ["chat", "pinned", conversationId] as const,
  },
  presence: {
    onlineUsers: ["onlineUsers"] as const,
    bookExpertOnline: ["bookExpert", "online"] as const,
    communityAll: ["communityUsers"] as const,
    community: (search: string) => ["communityUsers", search] as const,
    recentTrainees: ["recentTrainees"] as const,
    recentTrainers: ["recentTrainers"] as const,
    topRatedExperts: ["topRatedExperts"] as const,
    personalizedFeed: (recentIds: readonly string[]) =>
      ["personalizedFeed", recentIds.join(",")] as const,
  },
  trainer: {
    myStats: ["trainer", "myStats"] as const,
    insights: ["trainer", "insights"] as const,
    slots: ["trainerSlots"] as const,
    schedule: ["trainerSchedule"] as const,
    promoCodes: ["trainerPromoCodes"] as const,
    availabilityAll: ["trainerAvailability"] as const,
    availability: (trainerId: string) => ["trainerAvailability", trainerId] as const,
    profile: (id: string) => ["trainerProfile", id] as const,
    profileInZone: (id: unknown, tz: unknown) => ["trainerProfile", id, tz] as const,
    byId: (id: unknown, tz: unknown) => ["trainerById", id, tz] as const,
    directoryAll: ["trainersDirectory"] as const,
    directory: (hash: string) => ["trainersDirectory", hash] as const,
    directorySearch: (search: string, filterHash: string) =>
      ["trainersDirectory", search, filterHash] as const,
  },
  instant: {
    eligibility: (trainerId: string, durationMinutes: number) =>
      ["instantEligibility", trainerId, durationMinutes] as const,
    wizardClips: ["instantBookingWizardClips"] as const,
    lessonClips: (lessonId: string) => ["instantLessonClips", lessonId] as const,
    lessonClipsAll: ["instantLessonClips"] as const,
  },
  scheduled: {
    checkSlot: (trainerId: string, bookedDateIso: string, traineeTz: string) =>
      ["scheduledCheckSlot", trainerId, bookedDateIso, traineeTz] as const,
  },
  master: {
    row: ["masterRow"] as const,
    signupRow: ["master", "row"] as const,
    sportCategories: ["sportCategories"] as const,
  },
  locker: {
    all: ["locker"] as const,
    myClips: ["locker", "myClips"] as const,
    sharedClips: ["locker", "sharedClips"] as const,
    shareInbox: ["locker", "shareInbox"] as const,
    libraryClips: ["locker", "libraryClips"] as const,
    capturedForShare: (userId: unknown) => ["capturedClipsForShare", userId] as const,
    savedSessions: ["locker", "savedSessions"] as const,
    reports: ["locker", "reports"] as const,
    emailSharePreview: (email: string) => ["locker", "emailSharePreview", email] as const,
  },
  clips: {
    taxonomy: ["clips", "taxonomy"] as const,
    mySubmissions: ["clips", "mySubmissions"] as const,
  },
  storage: {
    all: ["storage"] as const,
    info: ["storage", "info"] as const,
  },
  user: {
    referrals: ["myReferrals"] as const,
  },
  points: {
    features: (userId: string) => ["pointsFeatures", userId] as const,
    balance: ["pointsBalance"] as const,
    catalog: ["pointsCatalog"] as const,
    ledger: ["pointsLedger"] as const,
    ledgerFiltered: (type: string) => ["pointsLedger", type] as const,
  },
  referral: {
    resolve: (code: unknown, referrerId: unknown) => ["referralResolve", code, referrerId] as const,
    program: ["referralProgram"] as const,
    invites: ["referralInvites"] as const,
    partnerMe: ["affiliatePartnerMe"] as const,
    partnerApplicationForm: ["affiliateApplicationForm"] as const,
    partnerStats: (days: number) => ["affiliatePartnerStats", days] as const,
    partnerReferrals: ["affiliatePartnerReferrals"] as const,
    partnerEarnings: ["affiliatePartnerEarnings"] as const,
    partnerMessageTemplates: ["affiliatePartnerMessageTemplates"] as const,
    checkoutPreview: (
      bookingType: string,
      amount: number,
      coupon: string,
      trainerId = ""
    ) => ["referralCheckoutPreview", bookingType, amount, coupon, trainerId] as const,
  },
  transactions: {
    bookingListById: ["transactions", "booking-list-by-id"] as const,
    detail: (bookingId: unknown, ledgerEntryId: unknown) =>
      ["transaction-detail", bookingId, ledgerEntryId] as const,
  },
  dashboard: {
    aiRecommendations: ["aiRecommendations"] as const,
  },
  ai: {
    reviewAnalysis: (trainerId: string) => ["ai", "reviewAnalysis", trainerId] as const,
    smartSchedule: (trainerId: string) => ["ai", "smartSchedule", trainerId] as const,
  },
  trainerRole: {
    dashboardSummary: ["trainer", "dashboardSummary"] as const,
    recentTraineeClips: ["trainer", "recentTraineeClips"] as const,
  },
  trainee: {
    favorites: ["trainee", "favoriteTrainers"] as const,
    guestSeededTrainers: ["trainee", "guestSeededTrainers"] as const,
  },
  content: {
    all: ["content"] as const,
    home: (guest: boolean) => ["content", "home", guest ? "guest" : "auth"] as const,
    cmsManifest: ["content", "cmsManifest"] as const,
    banners: ["content", "banners"] as const,
    tips: ["content", "tips"] as const,
    education: ["content", "education"] as const,
    faq: ["content", "faq"] as const,
    legal: (slug: string) => ["content", "legal", slug] as const,
    blogs: (guest: boolean) => ["content", "blogs", guest ? "guest" : "auth"] as const,
    blogPost: (slug: string) => ["content", "blogPost", slug] as const,
    page: (slug: string, type: string) => ["content", "page", type, slug] as const,
  },
} as const;

/** Root prefixes for broad invalidation (e.g. after socket reconnect). */
export const queryKeyRoots = {
  sessions: queryKeys.sessions.all,
  wallet: queryKeys.wallet.all,
  friends: queryKeys.friends.all,
  chats: queryKeys.chats.all,
  locker: queryKeys.locker.all,
  storage: queryKeys.storage.all,
  presence: ["presence"] as const,
} as const;
