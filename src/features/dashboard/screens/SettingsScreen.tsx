import { useNavigation } from "@react-navigation/native";
import React, { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import {
  AppText,
  Card,
  GroupedRows,
  ListRow,
  ScreenContainer,
  SearchBar,
  SectionHeader,
  SettingsSectionSkeleton,
  SkeletonGroup,
  TimeZoneSearchModal,
} from "../../../components/ui";
import { AccountType } from "../../../constants/accountType";
import { haptics } from "../../../lib/haptics";
import { queryKeys } from "../../../lib/queryKeys";
import {
  openHomeStackScreen,
  openShellSurface,
} from "../../../navigation/openShellSurface";
import type { ShellSurfaceRouteId } from "../../../navigation/types";
import { space, typography, useThemeColors } from "../../../theme";
import { SHELL_SURFACES } from "../config/shellSurfaces";
import { useAuth } from "../../auth/context/AuthContext";
import { FeedbackSheet } from "../../feedback/FeedbackSheet";
import { openStoreListing } from "../../reviews/storeReviewPrompt";
import { PlanSummaryCard } from "../../plans/components/PlanSummaryCard";
import { resetCoachMarks, ProfileCompletionPill } from "../../onboarding";
import { TourTarget, useTour } from "../../onboarding/tour";
import { navigateHomeDashboard } from "../../../navigation/navigateHomeDashboard";
import { SettingsFooter } from "../../settings/components/SettingsFooter";
import { SettingsInviteBanner } from "../../settings/components/SettingsInviteBanner";
import { SettingsAffiliateBanner } from "../../settings/components/SettingsAffiliateBanner";
import { usePointsFeatures } from "../../points/hooks/usePointsFeatures";
import { SettingsProfileHero } from "../../settings/components/SettingsProfileHero";
import { SettingsQuickJump } from "../../settings/components/SettingsQuickJump";
import { AppearanceSection } from "../../settings/components/sections/AppearanceSection";
import { FriendSharingSection } from "../../settings/components/sections/FriendSharingSection";
import {
  DangerSection,
  ExpertSection,
  HelpSection,
  LegalSection,
  RegionalSection,
  SessionSection,
  type SettingsLinkRow,
} from "../../settings/components/sections/MoreSections";
import { NotificationsSection } from "../../settings/components/sections/NotificationsSection";
import { PrivacySection } from "../../settings/components/sections/PrivacySection";
import { SecuritySection } from "../../settings/components/sections/SecuritySection";
import type { SettingsNavigation } from "../../settings/components/sections/types";
import { useSettingsStyles } from "../../settings/components/settingsStyles";
import { useSettingsPreferences } from "../../settings/hooks/useSettingsPreferences";
import { useSettingsSearch } from "../../settings/hooks/useSettingsSearch";
import { groupSettingsSearch } from "../../settings/lib/groupSettingsSearch";

type SettingsScreenProps = {
  /** "account" is the Account tab: same settings plus "My content" shortcuts and an Account title. */
  variant?: "settings" | "account";
};

/** Quiet group heading that organises the long list into Account / Preferences / Support. */
function GroupLabel({ label }: { label: string }) {
  const c = useThemeColors();
  return (
    <Text
      accessibilityRole="header"
      style={[
        typography.captionStrong,
        {
          color: c.textMuted,
          textTransform: "uppercase",
          letterSpacing: 0.8,
          marginTop: space.xl,
          marginBottom: space.xxs,
          paddingHorizontal: space.xs,
        },
      ]}
    >
      {label}
    </Text>
  );
}

export function SettingsScreen({ variant = "settings" }: SettingsScreenProps = {}) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useSettingsStyles();
  const navigation = useNavigation<SettingsNavigation>();
  const { user, accountType } = useAuth();
  const prefs = useSettingsPreferences();
  const { replay: replayTour } = useTour();

  const name = (user?.fullname as string) || (user?.fullName as string) || t("settings.defaultUser");
  const email = (user?.email as string) ?? "";
  const isTrainer = accountType === AccountType.TRAINER;

  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const closeFeedback = useCallback(() => setFeedbackOpen(false), []);
  const [tzOpen, setTzOpen] = useState(false);

  const walletQuery = useQuery({
    queryKey: queryKeys.wallet.balance,
    queryFn: async () => {
      const { fetchWalletBalance } = await import("../../wallet/walletApi");
      return fetchWalletBalance();
    },
    staleTime: 60_000,
  });
  const walletBalance = walletQuery.data?.balances?.available ?? 0;

  const pointsFeatures = usePointsFeatures();
  const showPoints = pointsFeatures.master && pointsFeatures.hub;
  const pointsQuery = useQuery({
    enabled: showPoints,
    queryKey: queryKeys.points.balance,
    queryFn: async () => {
      const { fetchPointsBalance } = await import("../../points/api/pointsApi");
      return fetchPointsBalance();
    },
    staleTime: 60_000,
  });
  const pointsBalance = pointsQuery.data?.balance ?? 0;


  const openShell = useCallback(
    (id: ShellSurfaceRouteId) => {
      openShellSurface(navigation, { surfaceId: id });
    },
    [navigation]
  );

  const openDashboard = useCallback(
    (featureId: "contact-us" | "about-us" | "faq") => {
      navigation.navigate("DashboardFeature", { featureId });
    },
    [navigation]
  );

  /** Routes to the OTP-gated delete flow; the legacy `requestAccountDeletion()` stays in `accountDeletionApi.ts`. */
  const handleDeleteAccount = useCallback(() => openShell("deleteAccount"), [openShell]);
  const handleHibernateAccount = useCallback(() => openShell("hibernateAccount"), [openShell]);

  const search = useSettingsSearch({
    friendsForOverrides: prefs.friendsForOverrides,
    navigation,
    isTrainer,
    unlockLabel: prefs.unlockLabel,
    tzDraft: prefs.tzDraft,
    openShell,
    openDashboard,
    openTimeZone: () => setTzOpen(true),
    openFeedback: () => setFeedbackOpen(true),
    handleDeleteAccount,
  });

  const allowedSurface = useCallback(
    (id: ShellSurfaceRouteId) =>
      SHELL_SURFACES.find((surface) => surface.id === id)?.allowedRoles.includes(
        accountType as never
      ) ?? false,
    [accountType]
  );

  /** Most-used first: answers, a human, then the "something is wrong" and "I have an idea" paths. */
  const helpRows = useMemo<SettingsLinkRow[]>(() => {
    const rows: SettingsLinkRow[] = [
      {
        icon: "help-circle-outline",
        label: t("settings.faq", { defaultValue: "FAQ" }),
        subtitle: t("settings.faqHint", { defaultValue: "Answers to common questions" }),
        onPress: () => openDashboard("faq"),
      },
    ];
    if (allowedSurface("supportChat")) {
      rows.push({
        icon: "chatbubble-ellipses-outline",
        label: t("account.support", { defaultValue: "Chat with support" }),
        subtitle: t("settings.supportChatHint", { defaultValue: "Talk to our team" }),
        onPress: () => openShell("supportChat"),
      });
    }
    rows.push({
      icon: "mail-outline",
      label: t("settings.contactUs"),
      subtitle: t("settings.contactUsHint", { defaultValue: "Write to us and we'll reply by email" }),
      onPress: () => openDashboard("contact-us"),
    });
    if (allowedSurface("reportIssue")) {
      rows.push({
        icon: "alert-circle-outline",
        label: t("account.reportIssue", { defaultValue: "Report a problem" }),
        subtitle: t("settings.reportIssueHint", { defaultValue: "Something isn't working" }),
        onPress: () => openShell("reportIssue"),
      });
    }
    rows.push({
      icon: "chatbubble-outline",
      label: t("settings.shareFeedback"),
      subtitle: t("settings.shareFeedbackHint", { defaultValue: "Tell us what to improve" }),
      onPress: () => setFeedbackOpen(true),
    });
    rows.push({
      icon: "star-outline",
      label: t("settings.rateApp", { defaultValue: "Rate NetQwix" }),
      subtitle: t("settings.rateAppHint", { defaultValue: "Enjoying it? Leave a rating" }),
      onPress: () => void openStoreListing(),
    });
    /** Replay onboarding: runs the full modal tour again (coach marks fire on their own the first time). */
    rows.push({
      icon: "play-circle-outline",
      label: t("settings.replayTour", { defaultValue: "Replay onboarding tour" }),
      onPress: () => {
        // The tour starts on Home — go there first, then start.
        void resetCoachMarks();
        navigateHomeDashboard(navigation);
        setTimeout(replayTour, 600);
      },
    });
    return rows;
  }, [allowedSurface, openDashboard, openShell, t, navigation, replayTour]);

  const legalRows = useMemo<SettingsLinkRow[]>(
    () => [
      {
        icon: "information-circle-outline",
        label: t("settings.aboutUs", { defaultValue: "About NetQwix" }),
        onPress: () => openDashboard("about-us"),
      },
      {
        icon: "reader-outline",
        label: t("settings.termsConditions"),
        onPress: () => openHomeStackScreen(navigation, "LegalDocument", { slug: "terms" }),
      },
      {
        icon: "shield-checkmark-outline",
        label: t("settings.privacyPolicy"),
        onPress: () => openHomeStackScreen(navigation, "LegalDocument", { slug: "privacy" }),
      },
      {
        icon: "calendar-outline",
        label: t("settings.cancellationPolicy"),
        onPress: () => openHomeStackScreen(navigation, "LegalDocument", { slug: "cancellation" }),
      },
      {
        icon: "cash-outline",
        label: t("settings.refundPolicy"),
        onPress: () => openHomeStackScreen(navigation, "LegalDocument", { slug: "refund" }),
      },
      {
        icon: "finger-print-outline",
        label: t("settings.cookiePolicy", { defaultValue: "Cookie policy" }),
        onPress: () => openHomeStackScreen(navigation, "LegalDocument", { slug: "cookies" }),
      },
    ],
    [t, navigation, openDashboard]
  );

  if (!user) {
    return (
      <ScreenContainer scroll padding={0} background={c.surface} clearFloatingTabBar>
        <SkeletonGroup count={4} gap={0} renderRow={() => <SettingsSectionSkeleton rows={4} />} />
      </ScreenContainer>
    );
  }

  let sectionIndex = 0;
  const nextIndex = () => sectionIndex++;

  return (
    <ScreenContainer
      scroll
      scrollRef={search.scrollRef}
      padding="md"
      background={c.surface}
      clearFloatingTabBar
    >
      <SearchBar
        value={search.settingsSearch}
        onChangeText={search.setSettingsSearch}
        placeholder={t("settings.searchPlaceholder", { defaultValue: "Search settings" })}
        clearLabel={t("common.clear", { defaultValue: "Clear search" })}
        style={styles.searchWrap}
      />

      {search.searching ? (
        search.searchResults.length > 0 ? (
          <>
            <Text style={[typography.caption, { color: c.textMuted, marginBottom: space.sm }]}>
              {t("settings.searchResultsCount", {
                defaultValue: "{{count}} results",
                count: search.searchResults.length,
              })}
            </Text>
            {groupSettingsSearch(search.searchResults).map((group) => (
              <View key={group.section} style={{ marginBottom: space.sm }}>
                <SectionHeader label={search.sectionLabel(group.section)} variant="title" />
                <Card variant="outlined" padding={0} style={styles.sectionCard}>
                  <GroupedRows>
                    {group.rows.map((row) => (
                      <ListRow
                        key={row.key}
                        density="compact"
                        icon={row.icon}
                        title={row.title}
                        subtitle={row.subtitle}
                        onPress={row.onPress}
                      />
                    ))}
                  </GroupedRows>
                </Card>
              </View>
            ))}
          </>
        ) : (
          <View style={{ paddingVertical: space.lg, alignItems: "center" }}>
            <AppText variant="subtitle">
              {t("settings.searchNoResultsTitle", { defaultValue: "No matching settings" })}
            </AppText>
            <AppText
              variant="bodySm"
              tone="muted"
              style={{ marginTop: space.xs, textAlign: "center" }}
            >
              {t("settings.searchNoResults", {
                defaultValue: "Try words like privacy, language, wallet, or notifications.",
              })}
            </AppText>
          </View>
        )
      ) : (
        <>
          {/* Top-of-page stack: one consistent rhythm instead of per-block margins. */}
          <View style={styles.topStack}>
            {isTrainer ? <ProfileCompletionPill allowSnooze={false} /> : null}

            <TourTarget id="account.profile">
              <SettingsProfileHero
                showPoints={showPoints}
                name={name}
                email={email}
                user={user as Record<string, unknown>}
                walletBalance={walletBalance}
                pointsBalance={pointsBalance}
                onEditProfile={() => {
                  haptics.tap();
                  openShell("editProfile");
                }}
                onOpenWallet={() => openShell("wallet")}
                onOpenPoints={() =>
                  openShellSurface(navigation, { surfaceId: "wallet", walletScreen: "PointsActivity" })
                }
              />
            </TourTarget>

            <SettingsQuickJump onJump={search.revealSection} />

            <SettingsInviteBanner onPress={() => openShell("invite")} />
            <SettingsAffiliateBanner onPress={() => openHomeStackScreen(navigation, "AffiliateMember")} />
          </View>

          {isTrainer ? (
            <ExpertSection
              onLayout={search.trackSection("expert")}
              enterIndex={nextIndex()}
              onOpenSchedule={() => openShell("trainerSchedule")}
              onOpenPromoCodes={() => openShell("trainerPromoCodes")}
              onOpenBilling={() => openShellSurface(navigation, { surfaceId: "wallet" })}
            />
          ) : null}

          <GroupLabel label={t("settings.groupPlan", { defaultValue: "Plan & storage" })} />
          <View onLayout={search.trackSection("storage")}>
            <PlanSummaryCard compact />
          </View>
          <GroupLabel label={t("settings.groupAccount", { defaultValue: "Account" })} />
          <SecuritySection
            prefs={prefs}
            navigation={navigation}
            onLayout={search.trackSection("security")}
            enterIndex={nextIndex()}
          />
          <PrivacySection
            prefs={prefs}
            navigation={navigation}
            isTrainer={isTrainer}
            onLayout={search.trackSection("privacy")}
            enterIndex={nextIndex()}
          />
          <FriendSharingSection
            prefs={prefs}
            friendOverrideRows={search.friendOverrideRows}
            open={search.friendSharingOpen}
            onOpenChange={search.setFriendSharingOpen}
            onLayout={search.trackSection("friendSharing")}
            enterIndex={nextIndex()}
          />
          <GroupLabel label={t("settings.groupPreferences", { defaultValue: "Preferences" })} />
          <NotificationsSection
            prefs={prefs}
            navigation={navigation}
            onLayout={search.trackSection("notifications")}
            enterIndex={nextIndex()}
          />
          <AppearanceSection
            prefs={prefs}
            onLayout={search.trackSection("appearance")}
            enterIndex={nextIndex()}
          />
          <RegionalSection
            timeZone={prefs.tzDraft}
            busy={prefs.regionalBusy}
            onOpenTimeZone={() => setTzOpen(true)}
            onLayout={search.trackSection("regional")}
            enterIndex={nextIndex()}
          />

          <TimeZoneSearchModal
            visible={tzOpen}
            selectedId={prefs.tzDraft}
            onClose={() => setTzOpen(false)}
            onConfirm={(iana) => void prefs.saveRegional(iana)}
          />

          <GroupLabel label={t("settings.groupSupport", { defaultValue: "Support" })} />
          <HelpSection
            rows={helpRows}
            onLayout={search.trackSection("help")}
            enterIndex={nextIndex()}
          />
          <LegalSection
            rows={legalRows}
            onLayout={search.trackSection("legal")}
            enterIndex={nextIndex()}
          />
          <SessionSection
            onSignOut={prefs.handleSignOut}
            onSignOutAll={prefs.handleSignOutAll}
            enterIndex={nextIndex()}
          />
          <DangerSection
            onHibernate={handleHibernateAccount}
            onDelete={handleDeleteAccount}
            onLayout={search.trackSection("danger")}
            enterIndex={nextIndex()}
          />

          <SettingsFooter />
        </>
      )}

      <FeedbackSheet visible={feedbackOpen} onClose={closeFeedback} isSignedIn />
    </ScreenContainer>
  );
}
