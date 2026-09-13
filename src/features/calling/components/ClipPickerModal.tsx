/**
 * ClipPickerModal — trainer sheet to pick up to 2 clips to broadcast.
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ClipThumbnailImage } from "../../../components/ui";
import { isLikelyPdf } from "../../../lib/clipMediaUrl";
import { useOverlaySheetStyles } from "../../../lib/ui/useOverlaySheetStyles";
import {
  flattenGroupedClips,
  fetchMyClipsGrouped,
  type ClipRow,
} from "../../instant-lesson/instantLessonClipsApi";
import {
  clipConvertLabel,
  clipListHasProcessing,
  clipPlaybackStatusOf,
  isPlayableVideoClip,
} from "../clipSyncUtils";
import { nextClipSelection } from "../clipPickerSelection";
import {
  postLibraryClipsNested,
  postSessionTraineeClipsNested,
  postSharedClipsBySharer,
  type NestedCategoryGroup,
  type SharedClipsGroup,
} from "../../clips/api/clipsApi";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, useThemeColors, useThemedStyles } from "../../../theme";
import { Icon } from "@/components/ui";

const MAX_CLIPS = 2;

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Called when trainer confirms selection (1–2 clips). */
  onDone: (clips: ClipRow[]) => void;
  /** Trainer sees shared + locker; trainee shares from locker (+ session). */
  audience?: "trainer" | "trainee";
  traineeId?: string;
  /** Active session id — unlocks trainer access to the trainee's full locker. */
  sessionId?: string;
  /** Clips the trainee attached during booking — shown first for live review. */
  bookingClips?: ClipRow[];
  /** Currently broadcast clip ids (for highlight). */
  selectedClipIds?: string[];
};

export function ClipPickerModal({
  visible,
  onClose,
  onDone,
  audience = "trainer",
  traineeId,
  sessionId,
  bookingClips = [],
  selectedClipIds = [],
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const overlay = useOverlaySheetStyles();
  const local = useThemedStyles((palette) =>
    StyleSheet.create({
      headerCenter: { flex: 1, alignItems: "center" },
      gridRow: { justifyContent: "space-between", marginBottom: space.md - space.xs },
      clipCard: { width: "47%" },
      thumbWrap: { position: "relative", borderRadius: radii.sm, overflow: "hidden" },
      checkWrap: {
        position: "absolute",
        top: 6,
        right: 6,
        width: 22,
        height: 22,
        borderRadius: 11,
        backgroundColor: palette.brandNavy,
        alignItems: "center",
        justifyContent: "center",
      },
    })
  );
  const isTraineeAudience = audience === "trainee";
  const [loading, setLoading] = useState(false);
  const [lockerClips, setLockerClips] = useState<ClipRow[]>([]);
  const [traineeClips, setTraineeClips] = useState<ClipRow[]>([]);
  const [sharedClips, setSharedClips] = useState<ClipRow[]>([]);
  const [libraryClips, setLibraryClips] = useState<ClipRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [tabErrors, setTabErrors] = useState<
    Partial<Record<"session" | "locker" | "trainee" | "shared" | "library", string>>
  >({});
  const [picked, setPicked] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<
    "session" | "locker" | "trainee" | "shared" | "library"
  >("locker");

  const dedupeClips = useCallback((rows: ClipRow[]): ClipRow[] => {
    const seen = new Set<string>();
    const out: ClipRow[] = [];
    for (const row of rows) {
      const id = String(row?._id ?? "");
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push(row);
    }
    return out;
  }, []);

  const sessionClips = useMemo(
    () => dedupeClips(bookingClips.filter((c) => Boolean(c?._id))),
    [bookingClips, dedupeClips]
  );

  const flattenNestedGroups = useCallback(
    (groups: NestedCategoryGroup[]): ClipRow[] => {
      const out: ClipRow[] = [];
      for (const group of groups ?? []) {
        for (const sub of group?.subcategories ?? []) {
          for (const clip of sub?.clips ?? []) {
            if (clip?._id) out.push(clip as ClipRow);
          }
        }
      }
      return dedupeClips(out);
    },
    [dedupeClips]
  );

  const flattenSharedGroups = useCallback(
    (groups: SharedClipsGroup[]): ClipRow[] => {
      const out: ClipRow[] = [];
      for (const group of groups ?? []) {
        for (const clip of group?.clips ?? []) {
          if (clip?._id) out.push(clip as ClipRow);
        }
      }
      return dedupeClips(out);
    },
    [dedupeClips]
  );

  const loadLists = useCallback(
    async (opts?: { showSpinner?: boolean }) => {
      const canLoadTrainee = !isTraineeAudience && (!!sessionId || !!traineeId);
      if (opts?.showSpinner) {
        setLoading(true);
        setError(null);
        setTabErrors({});
      }
      const [mineResult, sharedResult, libraryResult, traineeResult] =
        await Promise.allSettled([
          fetchMyClipsGrouped(),
          isTraineeAudience
            ? Promise.resolve([] as SharedClipsGroup[])
            : postSharedClipsBySharer(),
          isTraineeAudience
            ? Promise.resolve([] as NestedCategoryGroup[])
            : postLibraryClipsNested(),
          canLoadTrainee
            ? postSessionTraineeClipsNested({
                session_id: sessionId,
                trainee_id: traineeId,
              })
            : Promise.resolve([] as NestedCategoryGroup[]),
        ]);

      const nextTabErrors: Partial<
        Record<"session" | "locker" | "trainee" | "shared" | "library", string>
      > = {};
      const loadFailed = t("calling.clipPicker.loadFailed");

      if (mineResult.status === "fulfilled") {
        setLockerClips(dedupeClips(flattenGroupedClips(mineResult.value)));
      } else {
        setLockerClips([]);
        nextTabErrors.locker = loadFailed;
      }
      if (sharedResult.status === "fulfilled") {
        setSharedClips(flattenSharedGroups(sharedResult.value));
      } else if (!isTraineeAudience) {
        setSharedClips([]);
        nextTabErrors.shared = loadFailed;
      }
      if (libraryResult.status === "fulfilled") {
        setLibraryClips(flattenNestedGroups(libraryResult.value));
      } else if (!isTraineeAudience) {
        setLibraryClips([]);
        nextTabErrors.library = loadFailed;
      }
      if (traineeResult.status === "fulfilled") {
        setTraineeClips(flattenNestedGroups(traineeResult.value));
      } else if (canLoadTrainee) {
        setTraineeClips([]);
        nextTabErrors.trainee = loadFailed;
      }

      setTabErrors(nextTabErrors);

      if (
        mineResult.status === "rejected" &&
        sharedResult.status === "rejected" &&
        libraryResult.status === "rejected" &&
        (!canLoadTrainee || traineeResult.status === "rejected")
      ) {
        setError(loadFailed);
      }
      if (opts?.showSpinner) setLoading(false);
    },
    [
      dedupeClips,
      flattenNestedGroups,
      flattenSharedGroups,
      isTraineeAudience,
      sessionId,
      traineeId,
      t,
    ]
  );

  useEffect(() => {
    if (!visible) return;
    // Preserve stage order so FIFO replace drops the oldest first.
    setPicked(selectedClipIds.map(String).filter(Boolean));
    setActiveTab(sessionClips.length > 0 ? "session" : "locker");
    void loadLists({ showSpinner: true });
    // Snapshot the current broadcast selection only when the sheet opens.
  }, [visible, loadLists]);

  const convertingOpen =
    clipListHasProcessing(lockerClips) ||
    clipListHasProcessing(sharedClips) ||
    clipListHasProcessing(traineeClips) ||
    clipListHasProcessing(sessionClips);

  useEffect(() => {
    if (!visible || !convertingOpen) return;
    const timer = setInterval(() => {
      void loadLists();
    }, 8000);
    return () => clearInterval(timer);
  }, [visible, convertingOpen, loadLists]);

  const allClips = useMemo(
    () =>
      dedupeClips([
        ...sessionClips,
        ...lockerClips,
        ...traineeClips,
        ...sharedClips,
        ...libraryClips,
      ]),
    [sessionClips, lockerClips, traineeClips, sharedClips, libraryClips, dedupeClips]
  );

  const pickedSet = useMemo(() => new Set(picked), [picked]);

  const toggleClip = useCallback((clip: ClipRow) => {
    if (clipPlaybackStatusOf(clip) !== "ready" || !isPlayableVideoClip(clip)) return;
    const id = String(clip._id);
    setPicked((prev) => nextClipSelection(prev, id, MAX_CLIPS));
  }, []);

  const clearAll = useCallback(() => {
    onDone([]);
    onClose();
  }, [onClose, onDone]);

  const confirm = useCallback(() => {
    const byId = new Map(allClips.map((c) => [String(c._id), c]));
    const selected = picked
      .map((id) => byId.get(id))
      .filter((c): c is ClipRow => !!c)
      .slice(0, MAX_CLIPS);
    if (selected.length === 0) return;
    const playable = selected.filter((c) => isPlayableVideoClip(c));
    if (playable.length === 0) {
      setError(t("calling.clipPicker.playbackError"));
      return;
    }
    onDone(playable);
    onClose();
  }, [allClips, onClose, onDone, picked, t]);

  const tabCounts = useMemo(
    () => ({
      session: sessionClips.length,
      locker: lockerClips.length,
      trainee: traineeClips.length,
      shared: sharedClips.length,
      library: libraryClips.length,
    }),
    [
      sessionClips.length,
      lockerClips.length,
      traineeClips.length,
      sharedClips.length,
      libraryClips.length,
    ]
  );

  const activeClips = useMemo(() => {
    if (activeTab === "session") return sessionClips;
    if (activeTab === "trainee") return traineeClips;
    if (activeTab === "shared") return sharedClips;
    if (activeTab === "library") return libraryClips;
    return lockerClips;
  }, [activeTab, sessionClips, traineeClips, lockerClips, sharedClips, libraryClips]);

  const selectionLabel = t("calling.clipPicker.selection", {
    selected: picked.length,
    max: MAX_CLIPS,
  });

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={overlay.root}>
        <View style={[overlay.header, { paddingTop: insets.top + space.sm }]}>
          <Pressable onPress={onClose} hitSlop={12} style={overlay.headerSide}>
            <Text style={overlay.headerAction}>{t("common.close")}</Text>
          </Pressable>
          <View style={local.headerCenter}>
            <Text style={overlay.headerTitle}>
              {isTraineeAudience
                ? t("calling.clipPicker.titleTrainee")
                : t("calling.clipPicker.titleTrainer")}
            </Text>
            <Text style={overlay.headerSubtitle}>
              {selectionLabel}
              {selectedClipIds.length > 0
                ? ` · replaces ${selectedClipIds.length} currently on stage`
                : ""}
            </Text>
          </View>
          <Pressable
            onPress={confirm}
            hitSlop={12}
            disabled={picked.length === 0}
            style={overlay.headerSide}
          >
            <Text
              style={[
                overlay.headerActionPrimary,
                picked.length === 0 && overlay.headerActionMuted,
              ]}
            >
              {t("common.done")}
            </Text>
          </Pressable>
        </View>

        {selectedClipIds.length > 0 ? (
          <Pressable style={overlay.clearRow} onPress={clearAll}>
            <Text style={overlay.clearText}>{t("calling.clipPicker.clearAndReturn")}</Text>
          </Pressable>
        ) : null}

        {loading ? (
          <View style={overlay.center}>
            <ActivityIndicator size="small" color={c.brandNavy} />
          </View>
        ) : allClips.length === 0 ? (
          <View style={overlay.center}>
            <Text style={overlay.muted}>{error ?? t("calling.clipPicker.emptyAll")}</Text>
            {error ? (
              <Pressable
                style={{ marginTop: space.md }}
                onPress={() => void loadLists({ showSpinner: true })}
              >
                <Text style={overlay.headerActionPrimary}>{t("common.tryAgain")}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <View style={overlay.body}>
            <View style={overlay.tabsRow}>
              {sessionClips.length > 0 ? (
                <Pressable
                  style={[overlay.tabBtn, activeTab === "session" && overlay.tabBtnActive]}
                  onPress={() => setActiveTab("session")}
                >
                  <Text
                    style={[overlay.tabLabel, activeTab === "session" && overlay.tabLabelActive]}
                  >
                    {t("calling.clipPicker.sessionTab")}
                  </Text>
                </Pressable>
              ) : null}
              <Pressable
                style={[overlay.tabBtn, activeTab === "locker" && overlay.tabBtnActive]}
                onPress={() => setActiveTab("locker")}
              >
                <Text style={[overlay.tabLabel, activeTab === "locker" && overlay.tabLabelActive]}>
                  {t("locker.myClips")}
                </Text>
              </Pressable>
              {!isTraineeAudience && tabCounts.trainee > 0 ? (
                <Pressable
                  style={[overlay.tabBtn, activeTab === "trainee" && overlay.tabBtnActive]}
                  onPress={() => setActiveTab("trainee")}
                >
                  <Text
                    style={[overlay.tabLabel, activeTab === "trainee" && overlay.tabLabelActive]}
                  >
                    {t("locker.traineeClipsTab", { defaultValue: "Enthusiast" })}
                  </Text>
                </Pressable>
              ) : null}
              {!isTraineeAudience && tabCounts.shared > 0 ? (
                <Pressable
                  style={[overlay.tabBtn, activeTab === "shared" && overlay.tabBtnActive]}
                  onPress={() => setActiveTab("shared")}
                >
                  <Text
                    style={[overlay.tabLabel, activeTab === "shared" && overlay.tabLabelActive]}
                  >
                    {t("locker.sharedClips")}
                  </Text>
                </Pressable>
              ) : null}
              {!isTraineeAudience ? (
                <Pressable
                  style={[overlay.tabBtn, activeTab === "library" && overlay.tabBtnActive]}
                  onPress={() => setActiveTab("library")}
                >
                  <Text
                    style={[overlay.tabLabel, activeTab === "library" && overlay.tabLabelActive]}
                  >
                    {t("locker.netqwixLibrary")}
                  </Text>
                </Pressable>
              ) : null}
            </View>

            {activeClips.length === 0 ? (
              <View style={overlay.center}>
                <Text style={overlay.muted}>
                  {tabErrors[activeTab] ?? t("calling.clipPicker.emptyTab")}
                </Text>
                {tabErrors[activeTab] ? (
                  <Pressable
                    style={{ marginTop: space.md }}
                    onPress={() => void loadLists({ showSpinner: true })}
                  >
                    <Text style={overlay.headerActionPrimary}>{t("common.tryAgain")}</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : (
              <FlatList
                data={activeClips}
                keyExtractor={(item, index) => `${activeTab}-${String(item._id)}-${index}`}
                contentContainerStyle={{ padding: space.md }}
                numColumns={2}
                columnWrapperStyle={local.gridRow}
                renderItem={({ item: clip }) => {
                  const id = String(clip._id);
                  const selected = pickedSet.has(id);
                  const playbackStatus = clipPlaybackStatusOf(clip);
                  const converting = playbackStatus !== "ready";
                  const clipName = String(
                    clip.title ?? clip.name ?? (clip as { file_name?: string }).file_name ?? ""
                  );
                  const isPdf = isLikelyPdf(clipName);
                  const canPlay = !converting && !isPdf && isPlayableVideoClip(clip);
                  return (
                    <Pressable
                      style={[
                        overlay.card,
                        local.clipCard,
                        selected && overlay.cardActive,
                        (isPdf || converting) && overlay.cardDisabled,
                      ]}
                      onPress={() => toggleClip(clip)}
                      disabled={isPdf || converting}
                    >
                      <View style={local.thumbWrap}>
                        <ClipThumbnailImage
                          clip={clip}
                          width={160}
                          height={100}
                          borderRadius={radii.sm}
                          resizeMode="cover"
                        />
                        {selected ? (
                          <View style={local.checkWrap}>
                            <Icon name="checkmark" size={14} color={c.brandTextOn} />
                          </View>
                        ) : null}
                      </View>
                      <Text style={overlay.title} numberOfLines={2}>
                        {clip.title || clip.name || t("calling.clipPicker.untitled")}
                      </Text>
                      {clip.category ? <Text style={overlay.meta}>{clip.category}</Text> : null}
                      {isPdf ? (
                        <Text style={overlay.warning}>{t("calling.clipPicker.pdfWarning")}</Text>
                      ) : converting ? (
                        <Text style={overlay.warning}>
                          {playbackStatus === "failed"
                            ? t("locker.clipPlaybackFailed")
                            : clipConvertLabel(clip)}
                        </Text>
                      ) : !canPlay ? (
                        <Text style={overlay.warning}>{t("calling.clipPicker.cannotPlay")}</Text>
                      ) : null}
                    </Pressable>
                  );
                }}
              />
            )}
          </View>
        )}
      </View>
    </Modal>
  );
}
