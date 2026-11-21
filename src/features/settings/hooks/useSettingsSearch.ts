import { useCallback, useMemo, useRef, useState } from "react";
import type { LayoutChangeEvent, ScrollViewInstance } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { fuzzySearch } from "../../../lib/search/fuzzyMatch";
import { useDebouncedValue } from "../../../lib/search/useDebouncedValue";
import { space } from "../../../theme";
import type { SettingsSectionId } from "../lib/groupSettingsSearch";
import { buildSettingsSearchRows, type SettingsSearchRowDeps } from "../lib/settingsSearchRows";

type Args = Omit<SettingsSearchRowDeps, "t" | "revealSection"> & {
  friendsForOverrides: any[];
};

/**
 * Search box state, fuzzy results, section scroll-to-reveal and the friend
 * list filtered by the same query (for per-friend overrides).
 */
export function useSettingsSearch({ friendsForOverrides, ...rowDeps }: Args) {
  const { t } = useAppTranslation();
  const [settingsSearch, setSettingsSearch] = useState("");
  const debouncedSettingsSearch = useDebouncedValue(settingsSearch, 280);

  const scrollRef = useRef<ScrollViewInstance>(null);
  const sectionY = useRef<Partial<Record<SettingsSectionId, number>>>({});
  const [friendSharingOpen, setFriendSharingOpen] = useState(false);

  const trackSection = (id: SettingsSectionId) => (e: LayoutChangeEvent) => {
    sectionY.current[id] = e.nativeEvent.layout.y;
  };

  /** Leave search mode and scroll the matching section into view. */
  const revealSection = useCallback((section: SettingsSectionId) => {
    setSettingsSearch("");
    if (section === "friendSharing") setFriendSharingOpen(true);
    setTimeout(() => {
      const y = sectionY.current[section];
      if (typeof y === "number") {
        scrollRef.current?.scrollTo({ y: Math.max(0, y - space.md), animated: true });
      }
    }, 180);
  }, []);

  const sectionLabel = (id: SettingsSectionId): string => {
    switch (id) {
      case "expert":
        return t("settings.expertTools", { defaultValue: "Expert settings" });
      case "account":
        return t("settings.accountSection", { defaultValue: "Account" });
      case "security":
        return t("settings.security");
      case "privacy":
        return t("settings.privacy");
      case "friendSharing":
        return t("friends.privacy.title", { defaultValue: "Friend content sharing" });
      case "notifications":
        return t("settings.notificationsHeader", { defaultValue: "Notifications" });
      case "appearance":
        return t("settings.appearance");
      case "storage":
        return t("settings.storage");
      case "regional":
        return t("settings.regionalTitle");
      case "help":
        return t("settings.helpSection", { defaultValue: "Help & support" });
      case "legal":
        return t("settings.legalSection", { defaultValue: "About & legal" });
      case "danger":
        return t("settings.dangerZone");
    }
  };

  const searchableRows = useMemo(
    () => buildSettingsSearchRows({ t, revealSection, ...rowDeps }),
    [
      t,
      revealSection,
      rowDeps.navigation,
      rowDeps.isTrainer,
      rowDeps.unlockLabel,
      rowDeps.tzDraft,
      rowDeps.openShell,
      rowDeps.openDashboard,
      rowDeps.openTimeZone,
      rowDeps.openFeedback,
      rowDeps.handleDeleteAccount,
    ]
  );

  const searchResults = useMemo(() => {
    const q = debouncedSettingsSearch.trim();
    if (!q) return [];
    return fuzzySearch(
      q,
      searchableRows.map((row) => ({
        item: row,
        fields: [row.title, row.subtitle ?? "", row.keywords ?? ""],
      })),
      { limit: 16, fieldWeights: [1, 0.9, 0.7] }
    )
      .map((hit) => hit.item)
      .filter((row) => row.interactive !== false);
  }, [searchableRows, debouncedSettingsSearch]);

  const friendOverrideRows = useMemo(() => {
    const q = debouncedSettingsSearch.trim().toLowerCase();
    return friendsForOverrides
      .map((row) => row?.receiverId ?? row?.senderId ?? row)
      .filter(Boolean)
      .filter((row) => {
        if (!q) return true;
        return `${row.fullname ?? row.fullName ?? ""} ${row.email ?? ""}`.toLowerCase().includes(q);
      })
      .slice(0, 8);
  }, [friendsForOverrides, debouncedSettingsSearch]);

  return {
    settingsSearch,
    setSettingsSearch,
    searching: settingsSearch.trim().length > 0,
    searchResults,
    friendOverrideRows,
    sectionLabel,
    revealSection,
    scrollRef,
    trackSection,
    friendSharingOpen,
    setFriendSharingOpen,
  };
}
