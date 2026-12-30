import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  ActivityIndicator,
} from "react-native";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Avatar, EmptyState, GamePlanCardSkeleton, ImageWithSkeleton, ListRow, Pill, Sheet } from "../../../components/ui";
import { MediaLoadingOverlay } from "../../../components/media";
import { radii, space, typography, useThemeColors } from "../../../theme";
import { getS3ImageUrl } from "../../../lib/imageUtils";
import { isLikelyPdf } from "../../../lib/clipMediaUrl";
import { postReportsGetAll, fetchStorageInfo } from "../../home/api/homeApi";
import { LockerListShell } from "../components/locker/LockerListShell";
import { LockerBrandFooter } from "../components/locker/LockerBrandFooter";
import { LockerRegionLabel } from "../components/locker/LockerRegionLabel";
import { LockerViewerModal, type LockerViewerMode } from "../components/locker/LockerViewerModal";
import { PdfFirstPageThumb, SessionRecordingThumb } from "../components/locker/ListingHeroPreview";
import { SessionRecordingPasswordSheet } from "../components/locker/SessionRecordingPasswordSheet";
import { SessionGamePlanModal } from "../../calling/components/SessionGamePlanModal";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useAuth } from "../../auth/context/AuthContext";
import { AccountType } from "../../../constants/accountType";
import { queryKeys } from "../../../lib/queryKeys";
import { useRecordingUploadStore } from "../../../stores/recordingUploadStore";
import { useDebouncedValue, SEARCH_LOCAL_DEBOUNCE_MS } from "../../../lib/timing";
import {
  createSessionRecordingPublicLink,
  resolveSessionRecordingPlaybackUrl,
  revokeSessionRecordingPublicLink,
  shareSessionRecordingWithPartner,
  type RecordingQuality,
  type RecordingRendition,
} from "../../calling/sessionRecordingApi";
import type { RecordingFraming } from "../../../components/media/videoZoom";
import { Icon, type IconName } from "@/components/ui";
import { reportScreenshotPreviewUrls } from "../../calling/reportDataUtils";
import { recordingCardKind, recordingStatusLabel, recordingTakeLabel } from "../lib/sessionRecordingTake";
import { useSocket } from "../../socket/SocketContext";
import {
  GAME_PLAN_SOCKET_EVENTS,
  SESSION_RECORDING_SOCKET_EVENTS,
} from "../../../lib/sessions/sessionContract";

type PlanFilter = "all" | "draft" | "published" | "pending";
type SortKey = "newest" | "oldest" | "name" | "longest" | "partner";

import { SessionRecordingTake, formatReportDate, KindType, getKindMeta, formatLessonDate, formatRelativeUpdated, isRecentlyUpdated, SessionPlanMeta, visibleTake, visibleTakes, hasSessionRecording, isPdfPlanItem, recordingDurationLabel } from "../lib/gamePlanItems";
import { PLAN_HERO_HEIGHT, useStyles } from "./gamePlansStyles";

type GamePlansScreenProps = {
  mode?: "plans" | "recordings";
};

export function GamePlansScreen({ mode = "plans" }: GamePlansScreenProps) {
  const { t } = useAppTranslation();
  const { user, accountType } = useAuth();
  const myId = String(user?._id ?? "");
  const c = useThemeColors();
  const { width: windowWidth } = useWindowDimensions();
  const cardWidth = windowWidth - space.md * 2;
  const heroWidth = cardWidth;
  const isTrainer = accountType !== AccountType.TRAINEE;
  const { socket } = useSocket();
  const hasLocalUpload = useRecordingUploadStore((s) => {
    for (const key of Object.keys(s.uploads)) {
      if (s.uploads[key]?.status === "uploading") return true;
    }
    return false;
  });

  const styles = useStyles();

  const [searchQuery, setSearchQuery] = useState("");
  const [planFilter, setPlanFilter] = useState<PlanFilter>("all");
  const [sortKey, setSortKey] = useState<SortKey>("newest");
  const [sortOpen, setSortOpen] = useState(false);
  const [canPasswordShare, setCanPasswordShare] = useState(false);
  const debouncedSearch = useDebouncedValue(searchQuery, SEARCH_LOCAL_DEBOUNCE_MS);

  useEffect(() => {
    void fetchStorageInfo()
      .then((info) => {
        setCanPasswordShare(
          (info.entitlements as { sharableRecordingPasswordAllowed?: boolean } | undefined)
            ?.sharableRecordingPasswordAllowed === true
        );
      })
      .catch(() => {
        /* keep default */
      });
  }, []);

  const reportsQ = useInfiniteQuery({
    queryKey: [...queryKeys.locker.reports, mode] as const,
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      postReportsGetAll({
        page: pageParam,
        limit: 50,
        recordings_only: mode === "recordings" ? true : undefined,
      }),
    getNextPageParam: (last) =>
      last.pagination.hasMore ? last.pagination.page + 1 : undefined,
    staleTime: 30_000,
    // Backup only — primary refresh is SESSION_RECORDING_UPDATED / READY sockets.
    refetchInterval: (query) => {
      if (mode === "recordings" && hasLocalUpload) return 40_000;
      const pages = query.state.data?.pages ?? [];
      const hasPending = pages.some((page) =>
        (page.groups ?? []).some((grp: { report?: Record<string, unknown>[] }) =>
          (grp.report ?? []).some((item) => {
            const session = item.session as SessionPlanMeta | undefined;
            const take = visibleTake(item, myId);
            const takePending =
              take?.status === "processing" || take?.status === "uploading";
            return session?.game_plan_pdf_status === "pending" || takePending;
          })
        )
      );
      return hasPending ? 40_000 : false;
    },
  });

  // Search, sort, filters and the header count all run on loaded rows, and the server page also
  // holds non-PDF reports that are filtered out here. Keep loading until every page is in, so the
  // list never stops at the first page's survivors ("15 game plans" while the account has 50+).
  useEffect(() => {
    if (reportsQ.hasNextPage && !reportsQ.isFetchingNextPage && !reportsQ.isError) {
      void reportsQ.fetchNextPage();
    }
  }, [reportsQ.hasNextPage, reportsQ.isFetchingNextPage, reportsQ.isError, reportsQ.data, reportsQ.fetchNextPage]);

  useEffect(() => {
    if (!socket) return;
    const onReady = () => {
      void reportsQ.refetch();
    };
    socket.on(SESSION_RECORDING_SOCKET_EVENTS.READY, onReady);
    socket.on(SESSION_RECORDING_SOCKET_EVENTS.UPDATED, onReady);
    socket.on(GAME_PLAN_SOCKET_EVENTS.PDF_READY, onReady);
    socket.on(GAME_PLAN_SOCKET_EVENTS.SHARED, onReady);
    return () => {
      socket.off(SESSION_RECORDING_SOCKET_EVENTS.READY, onReady);
      socket.off(SESSION_RECORDING_SOCKET_EVENTS.UPDATED, onReady);
      socket.off(GAME_PLAN_SOCKET_EVENTS.PDF_READY, onReady);
      socket.off(GAME_PLAN_SOCKET_EVENTS.SHARED, onReady);
    };
  }, [socket, reportsQ]);

  const [viewer, setViewer] = useState<{
    uri: string;
    title: string;
    mode: LockerViewerMode;
    planId?: string;
    recordingSessionId?: string;
    recordingRenditions?: RecordingRendition[];
    recordingQuality?: RecordingQuality | null;
    recordingTakeId?: string | null;
    recordingTake?: SessionRecordingTake | null;
    recordingSharePassword?: string | null;
    recordingFraming?: RecordingFraming | null;
  } | null>(null);

  const [passwordFlow, setPasswordFlow] = useState<{
    mode: "open" | "share";
    sessionId: string;
    item: Record<string, unknown>;
    title: string;
    take: SessionRecordingTake | null;
  } | null>(null);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [openingMedia, setOpeningMedia] = useState<"recording" | null>(null);

  const [editPlan, setEditPlan] = useState<{
    sessionId: string;
    trainerId: string;
    traineeId: string;
    traineeName?: string;
  } | null>(null);

  const reportSections = useMemo(() => {
    const rows = (reportsQ.data?.pages ?? []).flatMap((p) => p.groups ?? []);
    const reportsFallback = t("gamePlans.reportsFallback", { defaultValue: "Session" });

    return rows
      .map((grp: { _id?: { month?: number; day?: number; year?: number }; report?: unknown[] }) => {
        const data = ((grp.report ?? []) as Record<string, unknown>[]).filter((item) => {
          if (!myId) return true;
          const trainerId = String((item.trainer as { _id?: string })?._id ?? item.trainer ?? "");
          const traineeId = String((item.trainee as { _id?: string })?._id ?? item.trainee ?? "");
          if (!isTrainer && traineeId !== myId) return false;
          if (isTrainer && trainerId !== myId) return false;
          const rec = hasSessionRecording(item, myId);
          if (mode === "recordings") return rec;
          return isPdfPlanItem(item);
        });
        return {
          date: formatReportDate(grp._id, reportsFallback),
          data,
        };
      })
      .filter((s) => s.data.length > 0);
  }, [reportsQ.data, t, isTrainer, myId, mode]);

  const paginationTotal =
    reportsQ.data?.pages?.[0]?.pagination?.total ??
    reportSections.reduce((n, s) => n + s.data.length, 0);

  /** "Lesson with Sarah" — says who the recording is with instead of one generic name for every card. */
  const recordingTitleFor = (
    item: Record<string, unknown>,
    take?: SessionRecordingTake | null
  ): string => {
    const person = (isTrainer ? item.trainee : item.trainer) as
      | { fullname?: string; fullName?: string }
      | undefined;
    const partner = String(person?.fullname ?? person?.fullName ?? "").trim();
    const session = item.session as SessionPlanMeta | undefined;
    const base = partner
      ? t("sessionRecordings.lessonWith", { defaultValue: "Lesson with {{name}}", name: partner })
      : session?.is_instant
        ? t("gamePlans.instantLesson", { defaultValue: "Instant lesson" })
        : t("gamePlans.scheduledLesson", { defaultValue: "Scheduled lesson" });
    return take?.is_share_alias
      ? `${base} · ${t("sessionRecordings.sharedOriginal", { defaultValue: "Shared original" })}`
      : base;
  };

  const openRecordingWithPassword = async (
    sessionId: string,
    item: Record<string, unknown>,
    title: string,
    sharePassword?: string,
    take?: SessionRecordingTake | null
  ) => {
    const takeId = take?._id ? String(take._id) : null;
    const playback = await resolveSessionRecordingPlaybackUrl(
      sessionId,
      undefined,
      {
        ...(sharePassword ? { sharePassword } : {}),
        ...(takeId ? { takeId } : {}),
      }
    );
    setViewer({
      uri: playback.url,
      title,
      mode: "video",
      planId: String(item._id ?? "").trim() || undefined,
      recordingSessionId: sessionId,
      recordingRenditions: playback.renditions,
      recordingQuality: playback.quality,
      recordingTakeId: takeId,
      recordingTake: take ?? null,
      recordingSharePassword: sharePassword ?? null,
      recordingFraming: playback.framing,
    });
  };

  const openPlan = async (
    item: Record<string, unknown>,
    takeOverride?: SessionRecordingTake | null
  ) => {
    const reportData = (item.reportData as { imageUrl?: string; title?: string }[] | undefined)?.[0];
    const img = reportData?.imageUrl;
    const session = item.session as SessionPlanMeta | undefined;
    const pdfName = session?.report;
    const sessionId = String(session?._id ?? item.sessions ?? item.session_id ?? "").trim();
    const take = takeOverride ?? visibleTake(item, myId);
    const title =
      mode === "recordings"
        ? recordingTitleFor(item, take)
        : reportData?.title ??
          String(item.title ?? t("gamePlans.planDefault", { defaultValue: "Game Plan" }));

    if (mode === "recordings") {
      if (take && take.status !== "ready") {
        Alert.alert(
          t("sessionRecordings.cardTitle", { defaultValue: "Session recording" }),
          take.status === "failed"
            ? "Recording failed to process."
            : "Recording is still processing, check back later today."
        );
        return;
      }
      try {
        if (!sessionId) throw new Error("Missing session");
        if (take?.share_password_required && !take?.is_owner) {
          setPasswordError(null);
          setPasswordFlow({ mode: "open", sessionId, item, title, take });
          return;
        }
        setOpeningMedia("recording");
        await openRecordingWithPassword(sessionId, item, title, undefined, take);
      } catch (e: unknown) {
        Alert.alert(
          t("gamePlans.nothingToPreviewTitle"),
          e instanceof Error ? e.message : t("gamePlans.nothingToPreviewBody")
        );
      } finally {
        setOpeningMedia(null);
      }
      return;
    }

    const fromImg = img ? getS3ImageUrl(img) : "";
    // Raw S3 key → signed download in LockerViewer (public URLs often return XML errors).
    const fromPdf = pdfName ? String(pdfName).trim() : "";

    const uri = fromPdf || fromImg;
    if (!uri) {
      Alert.alert(t("gamePlans.nothingToPreviewTitle"), t("gamePlans.nothingToPreviewBody"));
      return;
    }

    let viewerMode: LockerViewerMode;
    if (fromPdf || isLikelyPdf(uri)) viewerMode = "pdf";
    else if (fromImg && !isLikelyPdf(fromImg)) viewerMode = "image";
    else viewerMode = "video";
    const planId = String(item._id ?? "").trim() || undefined;
    setViewer({
      uri,
      title,
      mode: viewerMode,
      planId,
    });
  };

  const shareRecording = (
    item: Record<string, unknown>,
    takeOverride?: SessionRecordingTake | null
  ) => {
    const sessionId = String(
      (item.session as SessionPlanMeta | undefined)?._id ?? item.sessions ?? ""
    ).trim();
    const take = takeOverride ?? visibleTake(item, myId);
    if (!sessionId || take?.status !== "ready") return;
    if (canPasswordShare) {
      setPasswordError(null);
      setPasswordFlow({
        mode: "share",
        sessionId,
        item,
        title: "Share recording",
        take,
      });
      return;
    }
    Alert.alert(
      "Share with lesson partner?",
      "They will get access in their locker (uses their storage).",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Share",
          onPress: () => {
            void (async () => {
              try {
                await shareSessionRecordingWithPartner(sessionId, {
                  ...(take?._id ? { takeId: String(take._id) } : {}),
                });
                void reportsQ.refetch();
              } catch (e: unknown) {
                Alert.alert(
                  "Share failed",
                  e instanceof Error ? e.message : "Could not share."
                );
              }
            })();
          },
        },
      ]
    );
  };

  const sharePublicLink = (sessionId: string, take: SessionRecordingTake | null | undefined) => {
    const takeId = take?._id ? String(take._id) : "";
    if (!sessionId || !takeId || take?.status !== "ready") return;
    const run = async () => {
      try {
        const { url } = await createSessionRecordingPublicLink(sessionId, takeId);
        if (!take?.public_share_url) void reportsQ.refetch();
        // iOS reads `url` (rich preview); Android only shares `message`.
        await Share.share({ message: url, url });
      } catch (e: unknown) {
        Alert.alert(
          t("sessionRecordings.publicLinkFailed", { defaultValue: "Couldn't create link" }),
          e instanceof Error ? e.message : ""
        );
      }
    };
    if (take?.public_share_url) {
      void run();
      return;
    }
    Alert.alert(
      t("sessionRecordings.publicLinkTitle", { defaultValue: "Share a public link?" }),
      t("sessionRecordings.publicLinkBody", {
        defaultValue:
          "Anyone with the link can watch this lesson without an account. Your lesson partner is notified and can turn it off.",
      }),
      [
        { text: t("common.cancel", { defaultValue: "Cancel" }), style: "cancel" },
        {
          text: t("sessionRecordings.publicLinkCreate", { defaultValue: "Create link" }),
          onPress: () => void run(),
        },
      ]
    );
  };

  const revokePublicLink = (sessionId: string, take: SessionRecordingTake | null | undefined) => {
    const takeId = take?._id ? String(take._id) : "";
    if (!sessionId || !takeId) return;
    Alert.alert(
      t("sessionRecordings.publicLinkRevokeTitle", { defaultValue: "Turn off public link?" }),
      t("sessionRecordings.publicLinkRevokeBody", {
        defaultValue: "Anyone who has the link will no longer be able to watch.",
      }),
      [
        { text: t("common.cancel", { defaultValue: "Cancel" }), style: "cancel" },
        {
          text: t("sessionRecordings.publicLinkRevoke", { defaultValue: "Turn off" }),
          style: "destructive",
          onPress: () => {
            void revokeSessionRecordingPublicLink({ sessions: sessionId, takeId })
              .then(() => reportsQ.refetch())
              .catch((e: unknown) =>
                Alert.alert("", e instanceof Error ? e.message : "Could not turn off link.")
              );
          },
        },
      ]
    );
  };

  const submitPasswordFlow = async (rawPassword: string) => {
    if (!passwordFlow) return;
    const password = rawPassword.trim();
    setPasswordBusy(true);
    setPasswordError(null);
    try {
      if (passwordFlow.mode === "open") {
        setOpeningMedia("recording");
        await openRecordingWithPassword(
          passwordFlow.sessionId,
          passwordFlow.item,
          passwordFlow.title,
          password,
          passwordFlow.take
        );
        setPasswordFlow(null);
      } else {
        await shareSessionRecordingWithPartner(passwordFlow.sessionId, {
          ...(password ? { sharePassword: password } : {}),
          ...(passwordFlow.take?._id
            ? { takeId: String(passwordFlow.take._id) }
            : {}),
        });
        setPasswordFlow(null);
        void reportsQ.refetch();
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Request failed.";
      if (passwordFlow.mode === "open") {
        setPasswordError(msg);
      } else {
        Alert.alert("Share failed", msg);
        setPasswordFlow(null);
      }
    } finally {
      setPasswordBusy(false);
      setOpeningMedia(null);
    }
  };

  const onRefresh = useCallback(() => { void reportsQ.refetch(); }, [reportsQ]);

  const planKind = (item: Record<string, unknown>): KindType => {
    if (mode === "recordings") {
      return recordingCardKind(visibleTake(item, myId));
    }
    const reportData = (item.reportData as { imageUrl?: string }[] | undefined)?.[0];
    const session = item.session as { report?: string; sessionRecordingUrl?: string } | undefined;
    if (session?.report) return "pdf";
    if (reportData?.imageUrl) return "image";
    // Game Plans ignore private session recordings (dedicated Session recordings page).
    return "none";
  };

  const totalPlans = paginationTotal || reportSections.reduce((n, s) => n + s.data.length, 0);

  const flatPlans = useMemo(() => {
    const rows = reportSections.flatMap((section) =>
      section.data.flatMap((item) => {
        if (mode !== "recordings") {
          return [{ item, sectionDate: section.date, take: null as SessionRecordingTake | null }];
        }
        const takes = visibleTakes(item, myId);
        if (!takes.length) {
          return [
            {
              item,
              sectionDate: section.date,
              take: visibleTake(item, myId),
            },
          ];
        }
        return takes.map((take) => ({
          item,
          sectionDate: section.date,
          take,
        }));
      })
    );
    // Dedupe pagination / date-group overlaps so React keys stay unique.
    const seen = new Set<string>();
    return rows.filter(({ item, take }) => {
      const key = `${String(item._id ?? "")}:${String(take?._id ?? take?.take_index ?? "none")}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [reportSections, mode, myId]);

  const filteredPlans = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return flatPlans.filter(({ item }) => {
      const reportData = (item.reportData as { title?: string }[] | undefined)?.[0];
      const title = String(reportData?.title ?? item.title ?? "");
      const traineeLabel = String(
        (item.trainee as { fullname?: string; fullName?: string })?.fullname ??
          (item.trainee as { fullName?: string })?.fullName ??
          ""
      );
      const trainerLabel = String(
        (item.trainer as { fullname?: string; fullName?: string })?.fullname ??
          (item.trainer as { fullName?: string })?.fullName ??
          ""
      );
      if (
        q &&
        !title.toLowerCase().includes(q) &&
        !traineeLabel.toLowerCase().includes(q) &&
        !trainerLabel.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (mode === "recordings" || !isTrainer || planFilter === "all") return true;
      const session = item.session as SessionPlanMeta | undefined;
      if (planFilter === "draft") return item.publish_status === "draft";
      if (planFilter === "published") return item.publish_status !== "draft";
      if (planFilter === "pending") return session?.game_plan_pdf_status === "pending";
      return true;
    });
  }, [flatPlans, debouncedSearch, isTrainer, planFilter, mode]);

  const filterCounts = useMemo(() => {
    let published = 0;
    let draft = 0;
    let pending = 0;
    for (const { item } of flatPlans) {
      const session = item.session as SessionPlanMeta | undefined;
      if (item.publish_status === "draft") draft += 1;
      else published += 1;
      if (session?.game_plan_pdf_status === "pending") pending += 1;
    }
    return {
      all: flatPlans.length,
      published,
      draft,
      pending,
    };
  }, [flatPlans]);

  const sortOptions: SortKey[] =
    mode === "recordings"
      ? ["newest", "oldest", "longest", "partner"]
      : ["newest", "oldest", "name", "partner"];
  const sortLabel = (k: SortKey) =>
    ({
      newest: t("gamePlans.sortNewest", { defaultValue: "Newest first" }),
      oldest: t("gamePlans.sortOldest", { defaultValue: "Oldest first" }),
      name: t("gamePlans.sortName", { defaultValue: "Title A–Z" }),
      longest: t("gamePlans.sortLongest", { defaultValue: "Longest first" }),
      partner: t("gamePlans.sortPartner", { defaultValue: "Name A–Z" }),
    })[k];
  /** Date sorts keep the day headings; every other sort is one flat list. */
  const dateSort = sortKey === "newest" || sortKey === "oldest";

  const sortedPlans = useMemo(() => {
    const when = (item: Record<string, unknown>) => {
      const raw = (item.session as SessionPlanMeta | undefined)?.start_time ?? item.updatedAt;
      const ms = raw ? new Date(String(raw)).getTime() : 0;
      return Number.isFinite(ms) ? ms : 0;
    };
    const partner = (item: Record<string, unknown>) => {
      const person = (isTrainer ? item.trainee : item.trainer) as
        | { fullname?: string; fullName?: string }
        | undefined;
      return String(person?.fullname ?? person?.fullName ?? "").toLowerCase();
    };
    const secs = (item: Record<string, unknown>, take: SessionRecordingTake | null) => {
      const s2 = item.session as SessionPlanMeta | undefined;
      const fromTake = Number(take?.duration_seconds ?? 0);
      if (fromTake > 0) return fromTake;
      return (Number(s2?.duration_minutes ?? 0) + Number(s2?.total_extended_minutes ?? 0)) * 60;
    };
    const titleOf = (item: Record<string, unknown>) =>
      String(
        (item.reportData as { title?: string }[] | undefined)?.[0]?.title ?? item.title ?? ""
      ).toLowerCase();
    const list = [...filteredPlans];
    switch (sortKey) {
      case "oldest":
        return list.sort((a, b) => when(a.item) - when(b.item));
      case "name":
        return list.sort(
          (a, b) => titleOf(a.item).localeCompare(titleOf(b.item)) || when(b.item) - when(a.item)
        );
      case "partner":
        return list.sort(
          (a, b) => partner(a.item).localeCompare(partner(b.item)) || when(b.item) - when(a.item)
        );
      case "longest":
        return list.sort((a, b) => secs(b.item, b.take) - secs(a.item, a.take));
      default:
        return list;
    }
  }, [filteredPlans, sortKey, isTrainer]);

  const groupedPlans = useMemo(() => {
    const groups: { date: string; items: typeof filteredPlans }[] = [];
    if (!dateSort) {
      return sortedPlans.length ? [{ date: sortLabel(sortKey), items: sortedPlans }] : groups;
    }
    for (const row of sortedPlans) {
      const last = groups[groups.length - 1];
      if (last && last.date === row.sectionDate) last.items.push(row);
      else groups.push({ date: row.sectionDate, items: [row] });
    }
    return groups;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sortLabel only reads t
  }, [sortedPlans, dateSort, sortKey]);

  const isFiltering =
    debouncedSearch.trim().length > 0 || (isTrainer && planFilter !== "all");

  const filterChips: { id: PlanFilter; label: string; count: number }[] =
    isTrainer && mode !== "recordings"
    ? [
        { id: "all", label: t("gamePlans.filterAll", { defaultValue: "All" }), count: filterCounts.all },
        {
          id: "published",
          label: t("gamePlans.filterPublished", { defaultValue: "Published" }),
          count: filterCounts.published,
        },
        { id: "draft", label: t("gamePlans.filterDraft", { defaultValue: "Drafts" }), count: filterCounts.draft },
        {
          id: "pending",
          label: t("gamePlans.filterPending", { defaultValue: "Generating" }),
          count: filterCounts.pending,
        },
      ]
    : [];

  return (
    <>
      <LockerListShell
        loading={reportsQ.isLoading}
        isError={reportsQ.isError}
        error={reportsQ.error}
        onRetry={() => void reportsQ.refetch()}
        refreshing={reportsQ.isRefetching}
        onRefresh={onRefresh}
        applyTopSafeArea={false}
        renderSkeletonRow={() => <GamePlanCardSkeleton />}
        listFooter={
          <View>
            {reportsQ.hasNextPage ? (
              <Pressable
                onPress={() => void reportsQ.fetchNextPage()}
                disabled={reportsQ.isFetchingNextPage}
                style={{
                  marginHorizontal: space.md,
                  marginBottom: space.md,
                  paddingVertical: 12,
                  borderRadius: radii.md,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: c.border,
                  alignItems: "center",
                  backgroundColor: c.surfaceElevated,
                }}
              >
                {reportsQ.isFetchingNextPage ? (
                  <ActivityIndicator color={c.brandNavy} />
                ) : (
                  <Text style={[typography.label, { color: c.brandNavy }]}>
                    {t("common.loadMore", { defaultValue: "Load more" })}
                  </Text>
                )}
              </Pressable>
            ) : null}
            <LockerBrandFooter />
          </View>
        }
      >
        {reportSections.length === 0 ? (
          <EmptyState
            icon={mode === "recordings" ? "videocam-outline" : "document-text-outline"}
            title={
              mode === "recordings"
                ? t("sessionRecordings.emptyTitle", {
                    defaultValue: "No session recordings yet",
                  })
                : t("gamePlans.emptyTitle")
            }
            description={
              mode === "recordings"
                ? t("sessionRecordings.emptyDescription", {
                    defaultValue:
                      "Record from a live lesson. Only you can see it unless you share.",
                  })
                : t("gamePlans.emptyDescription")
            }
          />
        ) : (
          <>
            <View style={styles.listHeader}>
              <Icon name="folder-open-outline" size={18} color={c.brandNavy} />
              <Text style={[styles.listHeaderText, { flex: 1 }]} numberOfLines={1}>
                {isFiltering && filteredPlans.length !== totalPlans
                  ? mode === "recordings"
                    ? t("sessionRecordings.totalFiltered", {
                        defaultValue: "{{filtered}} of {{total}} recordings",
                        filtered: filteredPlans.length,
                        total: totalPlans,
                      })
                    : t("gamePlans.totalPlansFiltered", {
                      defaultValue: "{{filtered}} of {{total}} game plans",
                      filtered: filteredPlans.length,
                      total: totalPlans,
                    })
                  : mode === "recordings"
                    ? t("sessionRecordings.total", {
                        defaultValue: "{{count}} recordings",
                        count: filteredPlans.length,
                      })
                    : t("gamePlans.totalPlans", {
                      defaultValue: "{{count}} game plans",
                      count: filteredPlans.length,
                    })}
              </Text>
              <Pressable
                onPress={() => setSortOpen(true)}
                style={({ pressed }) => [
                  styles.sortPill,
                  { borderColor: c.border, backgroundColor: c.surfaceElevated },
                  pressed && { opacity: 0.85 },
                ]}
                accessibilityRole="button"
                accessibilityLabel={t("gamePlans.sortA11y", {
                  defaultValue: "Sort by, currently {{label}}",
                  label: sortLabel(sortKey),
                })}
              >
                <Icon name="filter-outline" size={16} color={c.brandNavy} />
                <Text style={[styles.sortPillText, { color: c.brandNavy }]} numberOfLines={1}>
                  {sortLabel(sortKey)}
                </Text>
              </Pressable>
            </View>

            <View
              style={[
                styles.searchBar,
                searchQuery.length > 0 && styles.searchBarActive,
                { borderColor: c.border, backgroundColor: c.surfaceElevated },
              ]}
            >
              <Icon name="search-outline" size={18} color={c.textMuted} />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder={t("gamePlans.searchPlaceholder", {
                  defaultValue: "Search by title…",
                })}
                placeholderTextColor={c.textMuted}
                style={[styles.searchInput, { color: c.text }]}
                autoCorrect={false}
                autoCapitalize="none"
                clearButtonMode="while-editing"
                returnKeyType="search"
                accessibilityLabel={t("gamePlans.searchPlaceholder", {
                  defaultValue: "Search by title…",
                })}
              />
              {searchQuery.length > 0 ? (
                <Pressable
                  onPress={() => setSearchQuery("")}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t("gamePlans.clearSearchA11y", { defaultValue: "Clear search" })}
                >
                  <Icon name="close-circle" size={18} color={c.textMuted} />
                </Pressable>
              ) : null}
            </View>

            {isTrainer && filterChips.length > 0 ? (
              <View style={styles.filterRow}>
                {filterChips.map((chip) => {
                  const active = planFilter === chip.id;
                  return (
                    <Pressable
                      key={chip.id}
                      onPress={() => setPlanFilter(chip.id)}
                      style={({ pressed }) => [
                        styles.filterChip,
                        active && styles.filterChipOn,
                        {
                          borderColor: active ? c.brandNavy : c.border,
                          backgroundColor: active ? c.brandAccentSubtle : c.surfaceElevated,
                        },
                        pressed && { opacity: 0.88 },
                      ]}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          { color: active ? c.brandNavy : c.textMuted },
                        ]}
                      >
                        {chip.count > 0 ? `${chip.label} (${chip.count})` : chip.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            {filteredPlans.length === 0 ? (
              <View style={styles.emptyFilterBox}>
                <Icon name="search-outline" size={22} color={c.textMuted} />
                <Text style={styles.emptyFilter}>
                  {t("gamePlans.noSearchResults", {
                    defaultValue: "No game plans match your search.",
                  })}
                </Text>
              </View>
            ) : (
              <View style={styles.planList}>
                {groupedPlans.map((group, groupIndex) => (
                  <View key={`${group.date}-${groupIndex}`} style={styles.planGroup}>
                    <LockerRegionLabel
                      variant="part"
                      label={group.date}
                      count={group.items.length}
                    />
                    {group.items.map(({ item, sectionDate, take: rowTake }, index) => {
                  const reportData = (item.reportData as { imageUrl?: string; title?: string }[] | undefined)?.[0];
                  const session = item.session as SessionPlanMeta | undefined;
                  const take = mode === "recordings" ? rowTake ?? visibleTake(item, myId) : visibleTake(item, myId);
                  const durationLabel = recordingDurationLabel(session, take);
                  const takeTag = mode === "recordings" && take ? recordingTakeLabel(take) : null;
                  const title =
                    mode === "recordings"
                      ? recordingTitleFor(item, take)
                      : reportData?.title ?? String(item.title ?? t("gamePlans.planDefault", { defaultValue: "Game Plan" }));
                  const pdfPending = session?.game_plan_pdf_status === "pending";
                  const isDraft = item.publish_status === "draft";
                  const lessonDate = formatLessonDate(session?.start_time ?? item.updatedAt);
                  const updatedLabel = formatRelativeUpdated(item.updatedAt, t);
                  const traineeLabel = String(
                    (item.trainee as { fullname?: string; fullName?: string })?.fullname ??
                      (item.trainee as { fullName?: string })?.fullName ?? ""
                  );
                  const trainerLabel = String(
                    (item.trainer as { fullname?: string; fullName?: string })?.fullname ??
                      (item.trainer as { fullName?: string })?.fullName ?? ""
                  );
                  const previewShot = (
                    (item.reportData as { imageUrl?: string }[] | undefined) ?? []
                  ).find((row) => !!row?.imageUrl?.trim());
                  const screenshotUri =
                    mode === "recordings" || !previewShot?.imageUrl
                      ? ""
                      : getS3ImageUrl(previewShot.imageUrl);
                  const screenshotFallbackUri =
                    mode === "recordings" || !previewShot?.imageUrl
                      ? undefined
                      : reportScreenshotPreviewUrls(previewShot.imageUrl).fallback;
                  const pdfKey =
                    mode === "recordings" || !session?.report
                      ? ""
                      : String(session.report).trim();
                  const kind =
                    mode === "recordings"
                      ? recordingCardKind(take)
                      : planKind(item);
                  const km =
                    mode === "recordings"
                      ? {
                          ...getKindMeta(
                            recordingCardKind(take) === "video" ? "video" : "none",
                            c,
                            t
                          ),
                          label: takeTag
                            ? `${takeTag} · ${recordingStatusLabel(take)}`
                            : recordingStatusLabel(take),
                        }
                      : getKindMeta(kind, c, t);
                  const sessionId = String(
                    item.sessions ?? (item.session as { _id?: string } | undefined)?._id ?? ""
                  );
                  const pdfVersion =
                    session?.game_plan_pdf_version ?? item.updatedAt ?? undefined;
                  const hasPdfPlan =
                    mode !== "recordings" &&
                    !!sessionId &&
                    (!!pdfKey || session?.game_plan_pdf_status === "ready");
                  const takeStatus = String(take?.status ?? "");
                  const isRecordingProcessing =
                    mode === "recordings" &&
                    (takeStatus === "processing" || takeStatus === "uploading");
                  const showRecordingThumb =
                    mode === "recordings" && takeStatus === "ready" && !!sessionId;
                  const trainerId = String((item.trainer as { _id?: string })?._id ?? item.trainer ?? "");
                  const traineeId = String((item.trainee as { _id?: string })?._id ?? item.trainee ?? "");
                  const canEdit =
                    mode !== "recordings" &&
                    isTrainer &&
                    !!sessionId &&
                    !!trainerId &&
                    !!traineeId;
                  const showUpdated = !isTrainer && !isDraft && isRecentlyUpdated(item.updatedAt);

                  const showOwnerShareActions =
                    mode === "recordings" &&
                    takeStatus === "ready" &&
                    (take?.is_owner === true || String(take?.owner_id || "") === myId);
                  const showPreviewAffordance = kind === "image";
                  const previewIcon: IconName =
                    kind === "pdf" ? "document-text-outline" : "expand-outline";

                  return (
                    <View
                      key={`plan-${String(item._id ?? "row")}-${String(take?._id ?? take?.take_index ?? "none")}-${groupIndex}-${index}`}
                      style={[styles.planCard, { width: cardWidth }]}
                    >
                      <Pressable
                        style={({ pressed }) => [
                          styles.planCardMain,
                          pressed && styles.planCardPressed,
                        ]}
                        onPress={() => void openPlan(item, take)}
                        accessibilityRole="button"
                        accessibilityLabel={t("gamePlans.openPlanA11y", {
                          title,
                          defaultValue: "Open {{title}}",
                        })}
                        accessibilityHint={t("gamePlans.tapToPreview")}
                      >
                      <View style={styles.planHero}>
                        {(() => {
                          const placeholder = (
                            <View style={[styles.planHeroPlaceholder, { backgroundColor: km.bg }]}>
                              <Icon name={km.icon} size={44} color={km.color} />
                            </View>
                          );
                          const shot = screenshotUri ? (
                            <ImageWithSkeleton
                              uri={screenshotUri}
                              fallbackUri={screenshotFallbackUri}
                              width={heroWidth}
                              height={PLAN_HERO_HEIGHT}
                              borderRadius={0}
                              resizeMode="cover"
                            />
                          ) : (
                            placeholder
                          );
                          if (hasPdfPlan) {
                            return (
                              <PdfFirstPageThumb
                                pdfSource={pdfKey || undefined}
                                sessionId={sessionId}
                                version={
                                  pdfVersion != null ? String(pdfVersion) : undefined
                                }
                                width={heroWidth}
                                height={PLAN_HERO_HEIGHT}
                                fallback={shot}
                              />
                            );
                          }
                          if (showRecordingThumb) {
                            return (
                              <SessionRecordingThumb
                                sessionId={sessionId}
                                takeId={take?._id ? String(take._id) : null}
                                width={heroWidth}
                                height={PLAN_HERO_HEIGHT}
                                fallback={placeholder}
                              />
                            );
                          }
                          if (isRecordingProcessing) {
                            return (
                              <View style={{ width: heroWidth, height: PLAN_HERO_HEIGHT }}>
                                {placeholder}
                                <View style={styles.heroProcessingOverlay} pointerEvents="none">
                                  <ActivityIndicator size="small" color={c.brandTextOn} />
                                  <Text style={styles.heroProcessingText}>
                                    {t("sessionRecordings.processing", {
                                      defaultValue: "Processing: ready later today",
                                    })}
                                  </Text>
                                </View>
                              </View>
                            );
                          }
                          return shot;
                        })()}
                        <View style={styles.heroBadgeRow}>
                          {isTrainer && isDraft ? (
                            <View style={styles.badgeDraft}>
                              <Text style={styles.badgeDraftText}>
                                {t("gamePlans.badgeDraft", { defaultValue: "Draft" })}
                              </Text>
                            </View>
                          ) : null}
                          {showUpdated ? (
                            <View style={styles.badgeUpdated}>
                              <Text style={styles.badgeUpdatedText}>
                                {t("gamePlans.badgeUpdated", { defaultValue: "Updated" })}
                              </Text>
                            </View>
                          ) : null}
                          {pdfPending ? (
                            <View style={styles.badgePending}>
                              <Icon name="hourglass-outline" size={11} color={c.brandNavy} />
                              <Text style={styles.badgePendingText}>
                                {t("gamePlans.badgeGenerating", { defaultValue: "Generating PDF…" })}
                              </Text>
                            </View>
                          ) : (
                            <View style={[styles.badgeKind, { backgroundColor: c.surfaceOnMedia }]}>
                              <Icon name={km.icon} size={12} color={km.color} />
                              <Text style={[styles.badgeKindText, { color: km.color }]}>
                                {km.label}
                              </Text>
                            </View>
                          )}
                        </View>
                        {canEdit ? (
                          <Pressable
                            style={({ pressed }) => [
                              styles.editFab,
                              pressed && { opacity: 0.88, transform: [{ scale: 0.96 }] },
                            ]}
                            onPress={(e) => {
                              e.stopPropagation?.();
                              setEditPlan({
                                sessionId,
                                trainerId,
                                traineeId,
                                traineeName: traineeLabel || undefined,
                              });
                            }}
                            hitSlop={10}
                            accessibilityRole="button"
                            accessibilityLabel={t("gamePlans.editPlan", { defaultValue: "Edit game plan" })}
                          >
                            <Icon name="create-outline" size={18} color={c.brandNavy} />
                          </Pressable>
                        ) : null}
                        {showPreviewAffordance ? (
                          <View style={styles.playOverlay} pointerEvents="none">
                            <View style={styles.previewCircle}>
                              <Icon name={previewIcon} size={22} color={c.brandTextOn} />
                            </View>
                          </View>
                        ) : null}
                      </View>
                      <View style={styles.planBody}>
                        <View style={styles.planTitleRow}>
                          <Text style={styles.planTitle} numberOfLines={2}>
                            {title}
                          </Text>
                          <Icon name="chevron-forward" size={18} color={c.textMuted} />
                        </View>

                        <View style={styles.peopleRow}>
                          <Avatar
                            name={isTrainer ? traineeLabel : trainerLabel}
                            size="xs"
                          />
                          <View style={styles.peopleMeta}>
                            {mode === "recordings" ? (
                              <Text style={styles.peopleText} numberOfLines={1}>
                                {lessonDate ?? sectionDate}
                              </Text>
                            ) : isTrainer ? (
                              traineeLabel ? (
                                <Text style={styles.peopleText} numberOfLines={1}>
                                  {t("gamePlans.withTrainee", {
                                    defaultValue: "With {{name}}",
                                    name: traineeLabel,
                                  })}
                                </Text>
                              ) : null
                            ) : trainerLabel ? (
                              <Text style={styles.peopleText} numberOfLines={1}>
                                {t("gamePlans.fromCoach", {
                                  defaultValue: "Expert {{name}}",
                                  name: trainerLabel,
                                })}
                              </Text>
                            ) : null}
                            {mode !== "recordings" && (lessonDate || sectionDate) ? (
                              <Text style={styles.peopleDate} numberOfLines={1}>
                                {lessonDate ?? sectionDate}
                              </Text>
                            ) : null}
                          </View>
                        </View>

                        {mode === "recordings" ? (
                          (() => {
                            const isFailed = takeStatus === "failed";
                            const lessonKindLabel = session?.is_instant
                              ? t("gamePlans.instantLesson", { defaultValue: "Instant lesson" })
                              : t("gamePlans.scheduledLesson", { defaultValue: "Scheduled lesson" });
                            return (
                              <View
                                style={[
                                  styles.chipRow,
                                  showOwnerShareActions && {
                                    paddingRight: take?.public_share_url ? 136 : 88,
                                  },
                                ]}
                              >
                                {isRecordingProcessing ? (
                                  <Pill
                                    label={t("sessionRecordings.processingShort", {
                                      defaultValue: "Processing",
                                    })}
                                    tone="warning"
                                    icon="hourglass-outline"
                                  />
                                ) : isFailed ? (
                                  <Pill
                                    label={t("sessionRecordings.failed", { defaultValue: "Couldn't save" })}
                                    tone="danger"
                                    icon="alert-circle-outline"
                                  />
                                ) : (
                                  <Pill label={lessonKindLabel} tone="neutral" />
                                )}
                                {durationLabel ? (
                                  <Pill label={durationLabel} tone="info" icon="time-outline" />
                                ) : null}
                                {take?.share_password_required && takeStatus === "ready" ? (
                                  <Pill
                                    label={t("sessionRecordings.passwordProtected", {
                                      defaultValue: "Password",
                                    })}
                                    tone="brand"
                                    icon="lock-closed-outline"
                                  />
                                ) : null}
                              </View>
                            );
                          })()
                        ) : (
                          <View style={styles.chipRow}>
                            {isDraft ? (
                              <Pill
                                label={t("gamePlans.badgeDraft", { defaultValue: "Draft" })}
                                tone="warning"
                              />
                            ) : (
                              <Pill
                                label={t("gamePlans.badgePublished", { defaultValue: "Published" })}
                                tone="success"
                                icon="checkmark-circle"
                              />
                            )}
                            {!isTrainer && updatedLabel ? (
                              <Pill label={updatedLabel} tone="brand" />
                            ) : null}
                          </View>
                        )}
                      </View>
                      </Pressable>
                      {showOwnerShareActions ? (
                        <View style={styles.shareCorner} pointerEvents="box-none">
                          <Pressable
                            onPress={() => shareRecording(item, take)}
                            hitSlop={6}
                            style={({ pressed }) => [styles.shareIconBtn, pressed && { opacity: 0.8 }]}
                            accessibilityRole="button"
                            accessibilityLabel={t("sessionRecordings.shareWithPartner", {
                              defaultValue: "Share with lesson partner",
                            })}
                          >
                            <Icon name="people-outline" size={20} color={c.brand} />
                          </Pressable>
                          <Pressable
                            onPress={() => sharePublicLink(sessionId, take)}
                            hitSlop={6}
                            style={({ pressed }) => [styles.shareIconBtn, pressed && { opacity: 0.8 }]}
                            accessibilityRole="button"
                            accessibilityLabel={t("sessionRecordings.publicLinkA11y", {
                              defaultValue: "Share a public link anyone can watch",
                            })}
                          >
                            <Icon name="link-outline" size={20} color={c.brand} />
                          </Pressable>
                          {take?.public_share_url ? (
                            <Pressable
                              onPress={() => revokePublicLink(sessionId, take)}
                              hitSlop={6}
                              style={({ pressed }) => [
                                styles.shareIconBtn,
                                styles.shareIconBtnOn,
                                pressed && { opacity: 0.8 },
                              ]}
                              accessibilityRole="button"
                              accessibilityLabel={t("sessionRecordings.publicLinkRevokeTitle", {
                                defaultValue: "Turn off public link?",
                              })}
                            >
                              <Icon name="close-circle-outline" size={20} color={c.danger} />
                            </Pressable>
                          ) : null}
                        </View>
                      ) : null}
                    </View>
                  );
                    })}
                  </View>
                ))}
              </View>
            )}
          </>
        )}
      </LockerListShell>

      <Sheet
        visible={sortOpen}
        onClose={() => setSortOpen(false)}
        title={t("gamePlans.sortTitle", { defaultValue: "Sort by" })}
      >
        {sortOptions.map((k) => (
          <ListRow
            key={k}
            title={sortLabel(k)}
            hideChevron
            rightAdornment={
              sortKey === k ? <Icon name="checkmark" size={20} color={c.brandNavy} /> : undefined
            }
            onPress={() => {
              setSortKey(k);
              setSortOpen(false);
            }}
          />
        ))}
      </Sheet>

      {editPlan ? (
        <SessionGamePlanModal
          visible
          sessionId={editPlan.sessionId}
          trainerId={editPlan.trainerId}
          traineeId={editPlan.traineeId}
          traineeName={editPlan.traineeName}
          lockerEdit
          onClose={() => setEditPlan(null)}
          onSaved={() => {
            setEditPlan(null);
            void reportsQ.refetch();
          }}
        />
      ) : null}

      <LockerViewerModal
        visible={!!viewer}
        onClose={() => setViewer(null)}
        uri={viewer?.uri ?? ""}
        title={viewer?.title}
        mode={viewer?.mode ?? "pdf"}
        planId={viewer?.planId}
        recordingSessionId={viewer?.recordingSessionId}
        recordingRenditions={viewer?.recordingRenditions}
        recordingQuality={viewer?.recordingQuality}
        recordingTakeId={viewer?.recordingTakeId}
        recordingSharePassword={viewer?.recordingSharePassword}
        recordingFraming={viewer?.recordingFraming}
        onShareExternal={
          viewer?.recordingSessionId &&
          viewer.recordingTake?.status === "ready" &&
          (viewer.recordingTake.is_owner === true ||
            String(viewer.recordingTake.owner_id || "") === myId)
            ? () => sharePublicLink(viewer.recordingSessionId!, viewer.recordingTake)
            : undefined
        }
        shareAccessibilityLabel={t("sessionRecordings.publicLinkA11y", {
          defaultValue: "Share a public link anyone can watch",
        })}
      />
      <SessionRecordingPasswordSheet
        visible={!!passwordFlow}
        mode={passwordFlow?.mode ?? "open"}
        busy={passwordBusy}
        error={passwordError}
        onClose={() => {
          if (passwordBusy) return;
          setPasswordFlow(null);
          setPasswordError(null);
        }}
        onSubmit={(pw) => void submitPasswordFlow(pw)}
      />
      {openingMedia ? (
        <MediaLoadingOverlay
          blocking
          message={t("sessionRecordings.opening", {
            defaultValue: "Opening your session recording…",
          })}
        />
      ) : null}
    </>
  );
}
