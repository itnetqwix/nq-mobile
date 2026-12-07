import React from "react";
import { Pressable, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "../../../../lib/queryKeys";
import { fetchTrainerSlots } from "../../../home/api/homeApi";
import type { UtilitySurfaceId } from "../../config/shellSurfaces";
import { TrainerOnlineToggle } from "../TrainerOnlineToggle";
import { HomeUserAvatar } from "../home/HomeUserAvatar";
import { useDashboardSessions } from "../../hooks/useDashboardSessions";
import { PendingRequestsBanner } from "./PendingRequestsBanner";
import { TrainerPayoutSetupBanner } from "./TrainerPayoutSetupBanner";
import { TrainerGreetingRating } from "./TrainerGreetingRating";
import { TrainerRecentTraineesSection } from "./TrainerRecentTraineesSection";
import { FriendRequestTilesSkeleton } from "../../../../components/ui";
import { TrainerFriendRequestsSection } from "./TrainerFriendRequestsSection";
import { TrainerLockerSection } from "./TrainerLockerSection";
import { DashboardClipsPreviewSection } from "../shared/DashboardClipsPreviewSection";
import { ReferFriendsBanner } from "../shared/ReferFriendsBanner";
import { createTrainerDashboardStyles } from "./trainerDashboardTheme";
import { space, typography, useThemeColors, useThemedStyles } from "../../../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { TrainerReviewHubCard } from "../../../verification/softGate/TrainerReviewHubCard";
import { useTrainerSoftGate } from "../../../verification/softGate/TrainerSoftGateContext";
import { useWalletBalance } from "../../../wallet/hooks/useWalletBalance";
import { Icon } from "@/components/ui";
import {
  getTrainerBookability,
  trainerGoOnlineChecklist,
} from "../../../../lib/trainer/bookability";

type Props = {
  name: string;
  accountType: string;
  profilePicture?: string;
  showAsOnline: boolean;
  user?: Record<string, unknown> | null;
  recentTrainees?: Record<string, unknown>[];
  friendRequests?: Array<Record<string, unknown>>;
  loadingFriendRequests?: boolean;
  onAcceptFriend?: (id: string) => void;
  onRejectFriend?: (id: string) => void;
  onSettings: () => void;
  onAvailabilityToggle: (next: boolean) => Promise<boolean | void>;
  onOpenSchedule: () => void;
  onOpenSessions: () => void;
  onOpenClips: () => void;
  onOpenStudents?: () => void;
  onSelectRecentTrainee?: (trainee: Record<string, unknown>) => void;
  onOpenSurface: (id: UtilitySurfaceId) => void;
  onOpenReviews?: () => void;
  onSessionPress: (session: Record<string, unknown>) => void;
  onPressInvite?: () => void;
  /** When true, top profile card is omitted (marketplace chrome handles header). */
  marketplaceHeader?: boolean;
};

function SoftGateLockerBody({
  name,
  profilePicture,
  onOpenSurface,
  marketplaceHeader,
}: {
  name: string;
  profilePicture?: string;
  onOpenSurface: (id: UtilitySurfaceId) => void;
  marketplaceHeader?: boolean;
}) {
  const c = useThemeColors();
  const { t } = useAppTranslation();

  return (
    <View style={{ gap: space.md }}>
      <View
        style={{
          backgroundColor: c.surface,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: c.border,
          padding: space.lg,
          gap: space.md,
        }}
      >
        <Text style={[typography.caption, { color: c.textSecondary, fontWeight: "700", letterSpacing: 0.6 }]}>
          {t("softGate.yourApplication", { defaultValue: "YOUR APPLICATION" })}
        </Text>
        <Pressable
          onPress={() => onOpenSurface("editProfile")}
          style={{ flexDirection: "row", alignItems: "center", gap: space.md }}
          accessibilityRole="button"
          accessibilityLabel={t("softGate.viewProfileA11y", { defaultValue: "View your profile" })}
        >
          <HomeUserAvatar uri={profilePicture} name={name} size={72} onlineStatus="offline" />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[typography.titleMd, { color: c.text }]}>{name}</Text>
            <Text style={[typography.body, { color: c.textSecondary }]}>
              {t("trainerDashboard.roleTrainer")}
            </Text>
            <Text style={[typography.caption, { color: c.primary, fontWeight: "600" }]}>
              {t("softGate.reviewInProgress", { defaultValue: "Review in progress" })}
            </Text>
          </View>
          <Icon name="chevron-forward" size={20} color={c.textSecondary} />
        </Pressable>

        <View style={{ height: 1, backgroundColor: c.border }} />

        <Text style={[typography.body, { color: c.textSecondary }]}>
          {t("softGate.applicationSubmittedLockerHint", {
            defaultValue:
              "Your Expert application is with our team. You can still tweak Settings or Schedule while you wait — booking stays locked until you’re confirmed.",
          })}
        </Text>

        <Pressable
          onPress={() => onOpenSurface("editProfile")}
          style={{ flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: 4 }}
        >
          <Icon name="cash-outline" size={20} color={c.primary} />
          <View style={{ flex: 1 }}>
            <Text style={[typography.body, { color: c.text, fontWeight: "600" }]}>
              {t("softGate.editRate", { defaultValue: "Hourly rate" })}
            </Text>
            <Text style={[typography.caption, { color: c.textSecondary }]}>
              {t("softGate.editRateHint", { defaultValue: "Update anytime before confirmation" })}
            </Text>
          </View>
          <Icon name="chevron-forward" size={18} color={c.textSecondary} />
        </Pressable>

        <Pressable
          onPress={() => onOpenSurface("trainerSchedule")}
          style={{ flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: 4 }}
        >
          <Icon name="calendar-outline" size={20} color={c.primary} />
          <View style={{ flex: 1 }}>
            <Text style={[typography.body, { color: c.text, fontWeight: "600" }]}>
              {t("softGate.editSchedule", { defaultValue: "Availability" })}
            </Text>
            <Text style={[typography.caption, { color: c.textSecondary }]}>
              {t("softGate.editScheduleHint", { defaultValue: "Fine-tune your weekly hours" })}
            </Text>
          </View>
          <Icon name="chevron-forward" size={18} color={c.textSecondary} />
        </Pressable>

        <Pressable
          onPress={() => onOpenSurface("professionalProfile")}
          style={{ flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: 4 }}
        >
          <Icon name="ribbon-outline" size={20} color={c.primary} />
          <View style={{ flex: 1 }}>
            <Text style={[typography.body, { color: c.text, fontWeight: "600" }]}>
              {t("softGate.editCredentials", { defaultValue: "Credentials & experience" })}
            </Text>
            <Text style={[typography.caption, { color: c.textSecondary }]}>
              {t("softGate.editCredentialsHint", {
                defaultValue: "Optional extras for your public profile",
              })}
            </Text>
          </View>
          <Icon name="chevron-forward" size={18} color={c.textSecondary} />
        </Pressable>
      </View>

      <TrainerReviewHubCard />

      <View
        style={{
          backgroundColor: c.background,
          borderRadius: 12,
          padding: space.md,
          borderWidth: 1,
          borderColor: c.border,
        }}
      >
        <Text style={[typography.caption, { color: c.textSecondary, lineHeight: 18 }]}>
          Videos, uploads, friends, and going online unlock after NetQwix confirms your profile.
        </Text>
      </View>
    </View>
  );
}

function TrainerDashboardHubInner({
  name,
  accountType,
  profilePicture,
  showAsOnline,
  user,
  recentTrainees = [],
  friendRequests = [],
  loadingFriendRequests = false,
  onAcceptFriend,
  onRejectFriend,
  onSettings,
  onAvailabilityToggle,
  onOpenSchedule,
  onOpenSessions,
  onOpenClips,
  onOpenStudents,
  onSelectRecentTrainee,
  onOpenSurface,
  onOpenReviews,
  onSessionPress,
  onPressInvite,
  marketplaceHeader = false,
  onOpenFeature,
}: Props & { onOpenFeature: (id: any, extra?: any) => void }) {
  const { t } = useAppTranslation();
  const theme = useThemedStyles((palette) => createTrainerDashboardStyles(palette));
  const c = useThemeColors();
  const { softGate } = useTrainerSoftGate();
  const { pendingSessions } = useDashboardSessions(accountType);
  const { data: walletBalance } = useWalletBalance(true);
  const goOnlineReady = React.useMemo(
    () =>
      getTrainerBookability(
        user ?? null,
        walletBalance == null
          ? { requireAvailability: false }
          : {
              walletPinSet: walletBalance.pinSet === true,
              requireAvailability: false,
            }
      ),
    [user, walletBalance]
  );
  const goOnlineItems = trainerGoOnlineChecklist(goOnlineReady);
  const canGoOnline =
    goOnlineReady.ok && walletBalance != null && walletBalance.pinSet === true;

  useQuery({
    queryKey: queryKeys.trainer.slots,
    queryFn: fetchTrainerSlots,
    staleTime: 120_000,
    enabled: !softGate,
  });

  if (softGate) {
    return (
      <View style={[theme.stack, marketplaceHeader && theme.stackMarketplace]}>
        <SoftGateLockerBody
          name={name}
          profilePicture={profilePicture}
          onOpenSurface={onOpenSurface}
          marketplaceHeader={marketplaceHeader}
        />
      </View>
    );
  }

  return (
    <View style={[theme.stack, marketplaceHeader && theme.stackMarketplace]}>
      {!marketplaceHeader ? (
        <View style={[theme.card, theme.cardPadding, theme.cardGap]}>
          <Pressable style={theme.rowStart} onPress={onSettings}>
            <HomeUserAvatar
              uri={profilePicture}
              name={name}
              size={64}
              onlineStatus={showAsOnline ? "online" : "offline"}
            />
            <View style={theme.flex1}>
              <Text style={theme.welcome}>{name}</Text>
              <Text style={theme.role}>{t("trainerDashboard.roleTrainer")}</Text>
              <TrainerGreetingRating onPress={() => onOpenReviews?.()} />
            </View>
            <TrainerOnlineToggle
              compact
              value={showAsOnline}
              disabled={!canGoOnline}
              onToggle={onAvailabilityToggle}
            />
          </Pressable>
          {!showAsOnline && !canGoOnline ? (
            <View
              style={{
                marginTop: space.sm,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: c.warning + "55",
                backgroundColor: c.warningSubtle,
                padding: space.sm,
                gap: 4,
              }}
            >
              <Text style={[typography.caption, { color: c.text, fontWeight: "700" }]}>
                Finish setup to go online
              </Text>
              <Text style={[typography.caption, { color: c.textSecondary, lineHeight: 18 }]}>
                Complete these so enthusiasts can find you for instant lessons:
              </Text>
              {goOnlineItems.map((item) => (
                <Text
                  key={item.reason}
                  style={[typography.caption, { color: c.textSecondary, lineHeight: 18 }]}
                >
                  • {item.label}
                </Text>
              ))}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 6 }}>
                {goOnlineReady.reasons.includes("missing_availability") ? (
                  <Pressable onPress={onOpenSchedule} accessibilityRole="button">
                    <Text style={[typography.caption, { color: c.primary, fontWeight: "700" }]}>
                      Open Schedule
                    </Text>
                  </Pressable>
                ) : null}
                {goOnlineReady.reasons.some(
                  (r) => r === "missing_about" || r === "missing_hourly_rate"
                ) ? (
                  <Pressable onPress={onSettings} accessibilityRole="button">
                    <Text style={[typography.caption, { color: c.primary, fontWeight: "700" }]}>
                      Open Settings
                    </Text>
                  </Pressable>
                ) : null}
                {goOnlineReady.reasons.includes("missing_wallet_pin") ? (
                  <Pressable
                    onPress={() => onOpenSurface("wallet")}
                    accessibilityRole="button"
                  >
                    <Text style={[typography.caption, { color: c.primary, fontWeight: "700" }]}>
                      Set wallet PIN
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null}
        </View>
      ) : null}

      <TrainerPayoutSetupBanner
        onSetup={() => onOpenSurface("wallet")}
        onOpenWallet={() => onOpenSurface("wallet")}
      />

      <PendingRequestsBanner count={pendingSessions.length} onPress={onOpenSessions} />

      <TrainerReviewHubCard />

      <TrainerLockerSection accountType={accountType} onOpenFeature={onOpenFeature} onOpenSurface={onOpenSurface} />

      <TrainerRecentTraineesSection
        trainees={recentTrainees}
        onSelectTrainee={
          onSelectRecentTrainee
            ? (trainee) => {
                if (trainee) onSelectRecentTrainee(trainee);
              }
            : onOpenStudents
              ? () => onOpenStudents()
              : undefined
        }
      />

      {loadingFriendRequests ? (
        <FriendRequestTilesSkeleton count={2} />
      ) : friendRequests.length > 0 && onAcceptFriend && onRejectFriend ? (
        <TrainerFriendRequestsSection
          requests={friendRequests}
          onAccept={onAcceptFriend}
          onReject={onRejectFriend}
        />
      ) : null}

      <DashboardClipsPreviewSection onViewMore={onOpenClips} />

      <ReferFriendsBanner onPressInvite={() => onPressInvite?.()} />
    </View>
  );
}

export const TrainerDashboardHub = React.memo(TrainerDashboardHubInner);
