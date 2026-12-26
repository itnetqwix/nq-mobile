import type { NavigatorScreenParams } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import type { DashboardRouteId } from "../features/dashboard/config/dashboardRoutes";
import type { ShellSurfaceMeta } from "../features/dashboard/config/shellSurfaces";
import type { SystemStateId } from "../features/system-states/presets/types";
import type { AuthScreenParams } from "../features/auth/types/authIntent";

export type AuthStackParamList = {
  Login: AuthScreenParams | undefined;
  SignUp:
    | ({
        prefillEmail?: string;
        prefillName?: string;
        prefillPicture?: string;
        ssoProvider?: "google" | "apple";
        isGoogleRegister?: boolean;
        /** Present when completing Google signup — used to sign in after register. */
        googleIdToken?: string;
        appleIdentityToken?: string;
        appleAuthorizationCode?: string;
        ssoSignupToken?: string;
        referralCode?: string;
        referrerId?: string;
        /** Locks seat when opened from an invite deep link. */
        lockedAccountType?: "Trainer" | "Trainee";
      } & AuthScreenParams)
    | undefined;
  ForgotPassword: undefined;
  MagicLinkRequest: { prefillEmail?: string } | undefined;
  MagicLinkVerify: { email: string; expiresInMinutes?: number };
  TwoFactorChallenge: {
    challengeToken: string;
    signInMethod: "password" | "google" | "apple" | "magic-link";
    /** Password route only: the "Remember me" box. */
    rememberMe?: boolean;
  };
  /** Hibernation wake-up OTP flow (Phase 2 item 16). */
  WakeUp: { contact?: string } | undefined;
  LegalDocument: {
    slug: "terms" | "privacy" | "cancellation" | "refund" | "cookies" | "coach-agreement";
  };
};

export type ShellSurfaceRouteId = ShellSurfaceMeta["id"];

export type HomeStackParamList = {
  DashboardHome: undefined;
  /** Root of the Account tab (same stack screens as Home, different first screen). */
  AccountHome: undefined;
  DashboardFeature: {
    featureId: DashboardRouteId;
    bookLessonTrainerId?: string;
    /** Rebook: open the scheduler on this ISO start instead of the profile. */
    bookLessonPreferredStart?: string;
    bookLessonPreferredDuration?: number;
    /** "Book" on a video: clip ids to pre-select in the booking wizards (max 2). */
    bookLessonClipIds?: string[];
    friendsTab?: string;
    preselectedFriendId?: string;
  };
  Blogs: undefined;
  AffiliateMember: undefined;
  BlogPost: { slug: string };
  LegalDocument: {
    slug: "terms" | "privacy" | "cancellation" | "refund" | "cookies" | "coach-agreement";
  };
  ShellSurface: {
    surfaceId: ShellSurfaceRouteId;
    /** Deep-link into the wallet stack (e.g. Add funds from booking). */
    walletScreen?: "WalletTopUp" | "WalletSecurity" | "PointsActivity";
    walletParams?: { suggestedAmount?: number };
  };
  TransactionDetail: { bookingId?: string; ledgerEntryId?: string };
  ReportIssue: {
    bookingId?: string;
    prefillSubject?: string;
    prefillDescription?: string;
  };
  ActiveSessions: undefined;
  StoragePlan: undefined;
  ArchivedChats: undefined;
  NotificationPreferences: undefined;
  BlockedUsers: undefined;
  DataExport: undefined;
  TwoFactor: undefined;
};

/** @deprecated Use HomeStackParamList */
export type MenuStackParamList = HomeStackParamList;

export type ChatTabOpenPayload = {
  conversationId: string;
  partner: {
    _id: string;
    fullname?: string;
    profile_picture?: string;
    isGroup?: boolean;
  };
  isGroup?: boolean;
  memberCount?: number;
  groupAdminId?: string;
  groupDescription?: string;
  /**
   * If set, ChatRoomScreen jumps & highlights this message and pre-fills
   * the in-chat search with `searchSeed`. Used by the global "Search
   * messages" feature on the chat list top bar.
   */
  targetMessageId?: string;
  searchSeed?: string;
};

export type MainTabParamList = {
  Home: NavigatorScreenParams<HomeStackParamList>;
  Schedule: undefined;
  Chats:
    | {
        /** Open a specific conversation immediately. */
        open?: ChatTabOpenPayload;
      }
    | undefined;
  Account: undefined;
  BookNow: undefined;
  Capture: undefined;
};

/** Drawer wraps the bottom-tab shell — mirrors web `DashboardLayout` + left rail. */
export type DashboardDrawerParamList = {
  Tabs: NavigatorScreenParams<MainTabParamList> | undefined;
};

export type RootStackParamList = {
  Auth: NavigatorScreenParams<AuthStackParamList> | undefined;
  Main: undefined;
  Meeting: {
    lessonId: string;
    skipLobby?: boolean;
    /** Precall join audio-only — camera off at call start. */
    joinAudioOnly?: boolean;
    /** Precall mic toggled off — start muted in the lesson. */
    startWithMicOff?: boolean;
    /** Precall camera toggled off (without full audio-only mode). */
    startWithCameraOff?: boolean;
  };
  /** Zizzy assistant — root push so FAB can open from any tab. */
  AIAssistant: { screenId?: string } | undefined;
  SystemState: { stateId: SystemStateId; message?: string };
};

export type AuthScreenProps<T extends keyof AuthStackParamList> = NativeStackScreenProps<
  AuthStackParamList,
  T
>;

export type MainTabScreenProps<T extends keyof MainTabParamList> = BottomTabScreenProps<
  MainTabParamList,
  T
>;
