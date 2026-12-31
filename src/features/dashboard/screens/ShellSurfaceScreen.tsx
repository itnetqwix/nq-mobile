import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import React from "react";
import { View } from "react-native";
import type { HomeStackParamList } from "../../../navigation/types";
import { NotificationsScreen } from "../../notifications/screens/NotificationsScreen";
import { FriendsScreen } from "../../friends/screens/FriendsScreen";
import { ClipsScreen } from "./ClipsScreen";
import { MyLibrarySubmissionsScreen } from "../../clips/screens/MyLibrarySubmissionsScreen";
import { EditProfileScreen } from "./EditProfileScreen";
import { ProfessionalProfileScreen } from "../../trainer-profile/screens/ProfessionalProfileScreen";
import { GamePlansScreen } from "./GamePlansScreen";
import { ReportIssueScreen } from "./ReportIssueScreen";
import { SavedLessonsScreen } from "./SavedLessonsScreen";
import { useGuestMode } from "../../auth/hooks/useGuestMode";
import { GuestSettingsScreen } from "./GuestSettingsScreen";
import { SettingsScreen } from "./SettingsScreen";
import { TrainerScheduleScreen } from "./TrainerScheduleScreen";
import { WalletNavigator } from "../../wallet/navigation/WalletNavigator";
import { StackSwipeBackShell } from "../../../navigation/StackSwipeBackShell";
import { ShellNestedBackProvider } from "../../../navigation/ShellNestedBackContext";
import { SupportChatScreen } from "../../support/SupportChatScreen";
import { DeleteAccountScreen } from "../../account-lifecycle/screens/DeleteAccountScreen";
import { HibernateAccountScreen } from "../../account-lifecycle/screens/HibernateAccountScreen";
import { TrainerReviewsScreen } from "./TrainerReviewsScreen";
import { TrainerInsightsScreen } from "./TrainerInsightsScreen";
import { EducationScreen } from "../../education/screens/EducationScreen";
import { TrainerPromoCodesScreen } from "../../promo/screens/TrainerPromoCodesScreen";
import { GuestTabGateScreen } from "../../auth/screens/GuestTabGateScreen";
import { SoftGateLockedScreen } from "../../verification/softGate/SoftGateLockedScreen";
import { MoneyBlockedNotice } from "../../verification/components/MoneyBlockedNotice";
import { space } from "../../../theme";
import {
  SOFT_GATE_ALLOWED_SURFACES,
  useTrainerSoftGate,
} from "../../verification/softGate/TrainerSoftGateContext";

export type ShellSurfaceScreenProps = NativeStackScreenProps<HomeStackParamList, "ShellSurface">;

function guestGatedContent(
  isGuest: boolean,
  surfaceId: string,
  content: React.ReactNode
): React.ReactNode {
  if (!isGuest) return content;
  if (surfaceId === "clips" || surfaceId === "clipSubmissions") {
    return (
      <GuestTabGateScreen
        icon="videocam-outline"
        titleKey="guest.clipsTitle"
        bodyKey="guest.clipsBody"
      />
    );
  }
  if (surfaceId === "gamePlans") {
    return (
      <GuestTabGateScreen
        icon="document-text-outline"
        titleKey="guest.gamePlansTitle"
        bodyKey="guest.gamePlansBody"
      />
    );
  }
  if (surfaceId === "sessionRecordings") {
    return (
      <GuestTabGateScreen
        icon="videocam-outline"
        titleKey="guest.sessionRecordingsTitle"
        bodyKey="guest.sessionRecordingsBody"
      />
    );
  }
  return content;
}

export function ShellSurfaceScreen({ route }: ShellSurfaceScreenProps) {
  const { surfaceId } = route.params;
  const isGuest = useGuestMode();
  const { softGate, moneyBlocked } = useTrainerSoftGate();

  const wrap = (node: React.ReactNode) => (
    <ShellNestedBackProvider>
      <StackSwipeBackShell>{node}</StackSwipeBackShell>
    </ShellNestedBackProvider>
  );

  if (softGate && !SOFT_GATE_ALLOWED_SURFACES.has(surfaceId)) {
    // Say why money is held. The wallet itself stays closed.
    if (moneyBlocked && surfaceId === "wallet") {
      return wrap(
        <View style={{ flex: 1, justifyContent: "center", padding: space.lg }}>
          <MoneyBlockedNotice />
        </View>
      );
    }
    return wrap(
      <SoftGateLockedScreen
        title="Locked"
        subtitle="Available after your profile is confirmed."
      />
    );
  }

  switch (surfaceId) {
    case "notifications":
      return wrap(<NotificationsScreen />);
    case "wallet":
      return wrap(
        <WalletNavigator
          initialRouteName={route.params.walletScreen}
          initialParams={route.params.walletParams}
        />
      );
    case "transactions":
      return wrap(
        <WalletNavigator initialRouteName="WalletTransactions" />
      );
    case "clips":
      return wrap(guestGatedContent(isGuest, surfaceId, <ClipsScreen />));
    case "clipSubmissions":
      return wrap(guestGatedContent(isGuest, surfaceId, <MyLibrarySubmissionsScreen />));
    case "gamePlans":
      return wrap(guestGatedContent(isGuest, surfaceId, <GamePlansScreen />));
    case "sessionRecordings":
      return wrap(
        guestGatedContent(isGuest, surfaceId, <GamePlansScreen mode="recordings" />)
      );
    case "savedLessons":
      return wrap(<SavedLessonsScreen />);
    case "invite":
      return wrap(<FriendsScreen initialTab="invite" />);
    case "settings":
      return wrap(isGuest ? <GuestSettingsScreen /> : <SettingsScreen />);
    case "trainerSchedule":
      return wrap(<TrainerScheduleScreen />);
    case "editProfile":
      return wrap(<EditProfileScreen />);
    case "professionalProfile":
      return wrap(<ProfessionalProfileScreen />);
    case "reportIssue":
      return wrap(<ReportIssueScreen />);
    case "supportChat":
      return wrap(<SupportChatScreen />);
    case "deleteAccount":
      return wrap(<DeleteAccountScreen />);
    case "hibernateAccount":
      return wrap(<HibernateAccountScreen />);
    case "trainerPromoCodes":
      return wrap(<TrainerPromoCodesScreen />);
    case "trainerReviews":
      return wrap(<TrainerReviewsScreen />);
    case "trainerInsights":
      return wrap(<TrainerInsightsScreen />);
    case "education":
      return wrap(<EducationScreen />);
    default:
      return null;
  }
}
