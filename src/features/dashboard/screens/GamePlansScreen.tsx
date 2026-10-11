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
import { Avatar, EmptyState, GamePlanCardSkeleton, ImageWithSkeleton, Pill } from "../../../components/ui";
import { MediaLoadingOverlay } from "../../../components/media";
import { radii, shadows, space, typography, useThemeColors, useThemedStyles, type AppColors } from "../../../theme";
import { getS3ImageUrl } from "../../../lib/imageUtils";
import { isLikelyPdf } from "../../../lib/clipMediaUrl";
import { postReportsGetAll, fetchStorageInfo } from "../../home/api/homeApi";
import { LockerListShell } from "../components/locker/LockerListShell";
import { LockerBrandFooter } from "../components/locker/LockerBrandFooter";
import { LockerViewerModal, type LockerViewerMode } from "../components/locker/LockerViewerModal";
import { PdfFirstPageThumb, SessionRecordingThumb } from "../components/locker/ListingHeroPreview";
import { SessionRecordingPasswordSheet } from "../components/locker/SessionRecordingPasswordSheet";
import { SessionGamePlanModal } from "../../calling/components/SessionGamePlanModal";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { useAuth } from "../../auth/context/AuthContext";
import { AccountType } from "../../../constants/accountType";
import { queryKeys } from "../../../lib/queryKeys";
import { useDebouncedValue, SEARCH_LOCAL_DEBOUNCE_MS } from "../../../lib/timing";
import {
  createSessionRecordingPublicLink,
  resolveSessionRecordingPlaybackUrl,
  revokeSessionRecordingPublicLink,
  shareSessionRecordingWithPartner,
  type RecordingQuality,
  type RecordingRendition,
} from "../../calling/sessionRecordingApi";
import { Icon, type IconName } from "@/components/ui";
import { reportScreenshotPreviewUrls } from "../../calling/reportDataUtils";
import {
  listViewerRecordingTakes,
  pickViewerRecordingTake,
  recordingCardKind,
  recordingStatusLabel,
  recordingTakeLabel,
  type ViewerRecordingTake,
} from "../lib/sessionRecordingTake";
import { useSocket } from "../../socket/SocketContext";
import {
  GAME_PLAN_SOCKET_EVENTS,
  SESSION_RECORDING_SOCKET_EVENTS,
} from "../../../lib/sessions/sessionContract";

const PLAN_HERO_HEIGHT = 152;
type PlanFilter = "all" | "draft" | "published" | "pending";

type SessionRecordingTake = ViewerRecordingTake;

function formatReportDate(
  id: { month?: number; day?: number; year?: number } | null | undefined,
  reportsFallback: string
): string {
  if (!id?.year) return reportsFallback;
  const m = id.month ?? 1;
  const d = id.day ?? 1;
  const y = id.year;
  try {
    return new Date(y, m - 1, d).toLocaleDateString(undefined, {
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return `${m}/${d}/${y}`;
  }
}

type KindType = "image" | "pdf" | "video" | "audio" | "none";

type KindMeta = {
  icon: IconName;
  label: string;
  color: string;
  bg: string;
};

function getKindMeta(
  kind: KindType,
  palette: AppColors,
  t: (key: string, opts?: Record<string, unknown>) => string
): KindMeta {
  switch (kind) {
    case "image":
      return {
        icon: "image-outline",
        label: t("gamePlans.badgeImage"),
        color: palette.success,
        bg: palette.successSubtle,
      };
    case "pdf":
      return {
        icon: "document-text-outline",
        label: t("gamePlans.badgePdf"),
        color: palette.warning,
        bg: palette.warningSubtle,
      };
    case "video":
      return {
        icon: "videocam-outline",
        label: t("gamePlans.badgeRecording"),
        color: palette.info,
        bg: palette.infoSubtle,
      };
    case "audio":
      return {
        icon: "musical-notes-outline",
        label: t("gamePlans.badgeAudio"),
        color: palette.accentPurple,
        bg: palette.accentPurpleSubtle,
      };
    default:
      return {
        icon: "document-outline",
        label: t("gamePlans.badgePlan"),
        color: palette.textMuted,
        bg: palette.surfaceMuted,
      };
  }
}

function formatLessonDate(raw: unknown): string | null {
  if (!raw) return null;
  try {
    const d = new Date(String(raw));
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return null;
  }
}

function formatRelativeUpdated(
  raw: unknown,
  t: (key: string, opts?: Record<string, unknown>) => string
): string | null {
  if (!raw) return null;
  try {
    const d = new Date(String(raw));
    if (Number.isNaN(d.getTime())) return null;
    const diffMs = Date.now() - d.getTime();
    const mins = Math.floor(diffMs / 60_000);
    if (mins < 1) return t("gamePlans.updatedJustNow", { defaultValue: "Updated just now" });
    if (mins < 60) {
      return t("gamePlans.updatedMinutesAgo", {
        count: mins,
        defaultValue: "Updated {{count}}m ago",
      });
    }
    const hrs = Math.floor(mins / 60);
    if (hrs < 48) {
      return t("gamePlans.updatedHoursAgo", {
        count: hrs,
        defaultValue: "Updated {{count}}h ago",
      });
    }
    return t("gamePlans.updatedOn", {
      date: d.toLocaleDateString(),
      defaultValue: "Updated {{date}}",
    });
  } catch {
    return null;
  }
}

function isRecentlyUpdated(raw: unknown): boolean {
  if (!raw) return false;
  try {
    const d = new Date(String(raw));
    if (Number.isNaN(d.getTime())) return false;
    const hrs = (Date.now() - d.getTime()) / (60 * 60 * 1000);
    return hrs < 48;
  } catch {
    return false;
  }
}

type SessionPlanMeta = {
  _id?: string;
  report?: string;
  sessionRecordingUrl?: string;
  start_time?: string;
  duration_minutes?: number;
  total_extended_minutes?: number;
  is_instant?: boolean;
  game_plan_pdf_status?: "idle" | "pending" | "ready" | "failed";
  game_plan_pdf_version?: number;
};

function visibleTake(
  item: Record<string, unknown>,
  viewerId?: string | null
): SessionRecordingTake | null {
  const takes = item.session_recordings as SessionRecordingTake[] | undefined;
  return pickViewerRecordingTake(takes, viewerId);
}

function visibleTakes(
  item: Record<string, unknown>,
  viewerId?: string | null
): SessionRecordingTake[] {
  const takes = item.session_recordings as SessionRecordingTake[] | undefined;
  return listViewerRecordingTakes(takes, viewerId);
}

function hasSessionRecording(
  item: Record<string, unknown>,
  viewerId?: string | null
): boolean {
  if (visibleTake(item, viewerId)) return true;
  // Legacy shared URL only counts on recordings page when no takes array yet.
  const session = item.session as SessionPlanMeta | undefined;
  const rec = session?.sessionRecordingUrl ?? item.sessionRecordingUrl;
  return typeof rec === "string" && rec.length > 0;
}

function isPdfPlanItem(item: Record<string, unknown>): boolean {
  const session = item.session as SessionPlanMeta | undefined;
  if (session?.report) return true;
  const pdfStatus = String(session?.game_plan_pdf_status ?? "");
  return pdfStatus === "pending" || pdfStatus === "ready" || pdfStatus === "failed";
}

function recordingDurationLabel(
  session: SessionPlanMeta | undefined,
  take?: SessionRecordingTake | null
): string | null {
  const takeSecs = Number(take?.duration_seconds ?? 0);
  if (takeSecs > 0) {
    const mins = Math.max(1, Math.round(takeSecs / 60));
    return `${mins} min`;
  }
  const mins =
    Number(session?.duration_minutes ?? 0) + Number(session?.total_extended_minutes ?? 0);
  if (mins > 0) return `${mins} min`;
  return null;
}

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
  const heroWidth = Math.min(148, Math.max(120, Math.round(windowWidth * 0.32)));
  const isTrainer = accountType !== AccountType.TRAINEE;
  const { socket } = useSocket();

  const styles = useStyles();

  const [searchQuery, setSearchQuery] = useState("");
  const [planFilter, setPlanFilter] = useState<PlanFilter>("all");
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
        limit: 20,
        recordings_only: mode === "recordings" ? true : undefined,
      }),
    getNextPageParam: (last) =>
      last.pagination.hasMore ? last.pagination.page + 1 : undefined,
    staleTime: 30_000,
    // Backup only — primary refresh is SESSION_RECORDING_READY / PDF_READY sockets.
    refetchInterval: (query) => {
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

  useEffect(() => {
    if (!socket) return;
    const onReady = () => {
      void reportsQ.refetch();
    };
    socket.on(SESSION_RECORDING_SOCKET_EVENTS.READY, onReady);
    socket.on(GAME_PLAN_SOCKET_EVENTS.PDF_READY, onReady);
    socket.on(GAME_PLAN_SOCKET_EVENTS.SHARED, onReady);
    return () => {
      socket.off(SESSION_RECORDING_SOCKET_EVENTS.READY, onReady);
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
    const takeTag = take ? recordingTakeLabel(take) : null;
    setViewer({
      uri: playback.url,
      title: takeTag ? `${title} · ${takeTag}` : title,
      mode: "video",
      planId: String(item._id ?? "").trim() || undefined,
      recordingSessionId: sessionId,
      recordingRenditions: playback.renditions,
      recordingQuality: playback.quality,
      recordingTakeId: takeId,
      recordingTake: take ?? null,
    });
  };

  const openPlan = async (
    item: Record<string, unknown>,
    takeOverride?: SessionRecordingTake | null
  ) => {
    const reportData = (item.reportData as { imageUrl?: string; title?: string }[] | undefined)?.[0];
    const img = reportData?.imageUrl;
    const title =
      mode === "recordings"
        ? t("sessionRecordings.cardTitle", { defaultValue: "Session recording" })
        : reportData?.title ??
          String(item.title ?? t("gamePlans.planDefault", { defaultValue: "Game Plan" }));
    const session = item.session as SessionPlanMeta | undefined;
    const pdfName = session?.report;
    const sessionId = String(session?._id ?? item.sessions ?? item.session_id ?? "").trim();
    const take = takeOverride ?? visibleTake(item, myId);

    if (mode === "recordings") {
      if (take && take.status !== "ready") {
        Alert.alert(
          t("sessionRecordings.cardTitle", { defaultValue: "Session recording" }),
          take.status === "failed"
            ? "Recording failed to process."
            : "Recording is still processing — check back later today."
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

  const flatPlans = useMemo(
    () =>
      reportSections.flatMap((section) =>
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
      ),
    [reportSections, mode, myId]
  );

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
                  <Text style={{ color: c.brandNavy, fontWeight: "600", fontSize: 13 }}>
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
              <Text style={styles.listHeaderText}>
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
                {filteredPlans.map(({ item, sectionDate, take: rowTake }, index) => {
                  const reportData = (item.reportData as { imageUrl?: string; title?: string }[] | undefined)?.[0];
                  const session = item.session as SessionPlanMeta | undefined;
                  const take = mode === "recordings" ? rowTake ?? visibleTake(item, myId) : visibleTake(item, myId);
                  const durationLabel = recordingDurationLabel(session, take);
                  const takeTag = mode === "recordings" && take ? recordingTakeLabel(take) : null;
                  const title =
                    mode === "recordings"
                      ? `${t("sessionRecordings.cardTitle", { defaultValue: "Session recording" })}${takeTag ? ` · ${takeTag}` : ""}`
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
                            recordingStatusLabel(take) === "Video" ? "video" : "none",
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
                  const recordingReady =
                    mode === "recordings" &&
                    take?.status === "ready" &&
                    !!sessionId &&
                    !(take?.share_password_required && take?.is_owner !== true);
                  const trainerId = String((item.trainer as { _id?: string })?._id ?? item.trainer ?? "");
                  const traineeId = String((item.trainee as { _id?: string })?._id ?? item.trainee ?? "");
                  const canEdit =
                    mode !== "recordings" &&
                    isTrainer &&
                    !!sessionId &&
                    !!trainerId &&
                    !!traineeId;
                  const showUpdated = !isTrainer && !isDraft && isRecentlyUpdated(item.updatedAt);

                  const showPlayAffordance =
                    kind === "video" || kind === "audio" || recordingReady;
                  const showPreviewAffordance = kind === "image";
                  const previewIcon: IconName =
                    kind === "pdf" ? "document-text-outline" : "expand-outline";

                  return (
                    <Pressable
                      key={`plan-${String(item._id ?? "row")}-${take?._id || take?.take_index || index}`}
                      style={({ pressed }) => [
                        styles.planCard,
                        { width: cardWidth },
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
                      <View style={[styles.planHero, { width: heroWidth }]}>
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
                          if (pdfKey) {
                            return (
                              <PdfFirstPageThumb
                                pdfSource={pdfKey}
                                version={item.updatedAt ? String(item.updatedAt) : undefined}
                                width={heroWidth}
                                height={PLAN_HERO_HEIGHT}
                                fallback={shot}
                              />
                            );
                          }
                          if (recordingReady) {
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
                            onPress={() =>
                              setEditPlan({
                                sessionId,
                                trainerId,
                                traineeId,
                                traineeName: traineeLabel || undefined,
                              })
                            }
                            hitSlop={10}
                            accessibilityRole="button"
                            accessibilityLabel={t("gamePlans.editPlan", { defaultValue: "Edit game plan" })}
                          >
                            <Icon name="create-outline" size={18} color={c.brandNavy} />
                          </Pressable>
                        ) : null}
                        {showPlayAffordance ? (
                          <View style={styles.playOverlay} pointerEvents="none">
                            <View style={styles.playCircle}>
                              <Icon name="play" size={22} color={c.brandTextOn} />
                            </View>
                          </View>
                        ) : showPreviewAffordance ? (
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
                          <Text style={styles.peopleText} numberOfLines={1}>
                            {isTrainer
                              ? traineeLabel
                                ? t("gamePlans.withTrainee", {
                                    defaultValue: "With {{name}}",
                                    name: traineeLabel,
                                  })
                                : lessonDate ?? sectionDate
                              : trainerLabel
                                ? t("gamePlans.fromCoach", {
                                    defaultValue: "Expert {{name}}",
                                    name: trainerLabel,
                                  })
                                : lessonDate ?? sectionDate}
                          </Text>
                          <Text style={styles.peopleDate} numberOfLines={1}>
                            {lessonDate ?? sectionDate}
                          </Text>
                        </View>

                        {mode === "recordings" ? (
                          (() => {
                            const st = String(visibleTake(item, myId)?.status || "");
                            const isProcessing = st === "processing" || st === "uploading";
                            const isFailed = st === "failed";
                            const lessonKindLabel = session?.is_instant
                              ? t("gamePlans.instantLesson", { defaultValue: "Instant lesson" })
                              : t("gamePlans.scheduledLesson", { defaultValue: "Scheduled lesson" });
                            return (
                              <>
                                <View style={styles.chipRow}>
                                  {isProcessing ? (
                                    <View style={[styles.processingChip, { backgroundColor: c.warningSubtle }]}>
                                      <ActivityIndicator size="small" color={c.warningText} />
                                      <Text style={[styles.processingChipText, { color: c.warningText }]}>
                                        {t("sessionRecordings.processing", {
                                          defaultValue: "Processing — ready later today",
                                        })}
                                      </Text>
                                    </View>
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
                                </View>
                                {take?.status === "ready" &&
                                (take?.is_owner === true ||
                                  String(take?.owner_id || "") === myId) ? (
                                  <View style={styles.shareRow}>
                                    <Pressable
                                      onPress={() => shareRecording(item, take)}
                                      hitSlop={8}
                                      style={styles.shareLink}
                                      accessibilityRole="button"
                                      accessibilityLabel="Share with lesson partner"
                                    >
                                      <Icon name="people-outline" size={13} color={c.brand} />
                                      <Text style={styles.shareLinkText}>
                                        {t("sessionRecordings.shareWithPartner", {
                                          defaultValue: "Share with lesson partner",
                                        })}
                                      </Text>
                                    </Pressable>
                                    <Pressable
                                      onPress={() => sharePublicLink(sessionId, take)}
                                      hitSlop={8}
                                      style={styles.shareLink}
                                      accessibilityRole="button"
                                      accessibilityLabel={t("sessionRecordings.publicLinkA11y", {
                                        defaultValue: "Share a public link anyone can watch",
                                      })}
                                    >
                                      <Icon name="link-outline" size={13} color={c.brand} />
                                      <Text style={styles.shareLinkText}>
                                        {t("sessionRecordings.shareLink", { defaultValue: "Share link" })}
                                      </Text>
                                    </Pressable>
                                    {take.public_share_url ? (
                                      <Pressable
                                        onPress={() => revokePublicLink(sessionId, take)}
                                        hitSlop={8}
                                        style={styles.shareLink}
                                        accessibilityRole="button"
                                        accessibilityLabel={t("sessionRecordings.publicLinkRevokeTitle", {
                                          defaultValue: "Turn off public link?",
                                        })}
                                      >
                                        <Icon name="close-circle-outline" size={13} color={c.textMuted} />
                                        <Text style={[styles.shareLinkText, { color: c.textMuted }]}>
                                          {t("sessionRecordings.linkOn", { defaultValue: "Link on · Turn off" })}
                                        </Text>
                                      </Pressable>
                                    ) : null}
                                  </View>
                                ) : null}
                              </>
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
                  );
                })}
              </View>
            )}
          </>
        )}
      </LockerListShell>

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

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      listHeader: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.xs,
        marginBottom: space.sm,
        paddingHorizontal: 2,
      },
      listHeaderText: {
        ...typography.titleMd,
        color: palette.text,
        fontWeight: "700",
      },
      searchBar: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.xs,
        borderWidth: 1,
        borderRadius: radii.md,
        paddingHorizontal: space.sm,
        paddingVertical: 8,
        marginBottom: space.xs,
        minHeight: 40,
      },
      searchBarActive: {
        borderColor: palette.brandNavy,
        backgroundColor: palette.brandSubtle,
      },
      searchInput: {
        flex: 1,
        ...typography.bodyMd,
        paddingVertical: 0,
      },
      filterRow: {
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 6,
        marginBottom: space.xs,
      },
      filterChip: {
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: radii.pill,
        borderWidth: 1,
        minHeight: 32,
        justifyContent: "center",
      },
      filterChipOn: {
        shadowColor: palette.text,
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.06,
        shadowRadius: 2,
        elevation: 1,
      },
      filterChipText: {
        ...typography.bodySm,
        fontWeight: "700",
      },
      emptyFilterBox: {
        alignItems: "center",
        gap: space.sm,
        paddingVertical: space.lg,
        paddingHorizontal: space.md,
        borderRadius: radii.md,
        backgroundColor: palette.surfaceMuted,
        borderWidth: 1,
        borderColor: palette.border,
      },
      emptyFilter: {
        ...typography.bodySm,
        color: palette.textMuted,
        textAlign: "center",
      },
      planList: {
        gap: space.sm,
      },
      planCard: {
        flexDirection: "row",
        minHeight: PLAN_HERO_HEIGHT,
        borderRadius: radii.lg,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.surfaceElevated,
        overflow: "hidden",
        ...shadows.sm,
      },
      planCardPressed: {
        opacity: 0.94,
        transform: [{ scale: 0.995 }],
        backgroundColor: palette.surfaceMuted,
      },
      planHero: {
        width: 148,
        height: PLAN_HERO_HEIGHT,
        flexShrink: 0,
        position: "relative",
        backgroundColor: palette.surfaceMuted,
      },
      planHeroPlaceholder: {
        flex: 1,
        height: PLAN_HERO_HEIGHT,
        alignItems: "center",
        justifyContent: "center",
      },
      heroBadgeRow: {
        position: "absolute",
        left: space.sm,
        bottom: space.sm,
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 6,
        maxWidth: "70%",
      },
      playOverlay: {
        ...StyleSheet.absoluteFillObject,
        alignItems: "center",
        justifyContent: "center",
      },
      playCircle: {
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: palette.mediaScrim,
        alignItems: "center",
        justifyContent: "center",
        paddingLeft: 3,
      },
      previewCircle: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: palette.mediaScrimLight,
        alignItems: "center",
        justifyContent: "center",
      },
      editFab: {
        position: "absolute",
        top: space.sm,
        right: space.sm,
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.surfaceOnMediaStrong,
        borderWidth: 1,
        borderColor: palette.borderSubtle,
      },
      planBody: {
        flex: 1,
        minWidth: 0,
        padding: space.md,
        gap: 4,
      },
      planTitleRow: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space.xs,
      },
      badgeDraft: {
        backgroundColor: palette.warningSubtle,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: radii.pill,
      },
      badgeDraftText: {
        ...typography.caption,
        fontWeight: "700",
        color: palette.warningText,
      },
      badgeUpdated: {
        backgroundColor: palette.brandSubtle,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: radii.pill,
      },
      badgeUpdatedText: {
        ...typography.caption,
        fontWeight: "700",
        color: palette.brandNavy,
      },
      badgePending: {
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        backgroundColor: palette.surfaceMuted,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: radii.pill,
      },
      badgePendingText: {
        ...typography.caption,
        fontWeight: "700",
        color: palette.brandNavy,
      },
      badgeKind: {
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: radii.pill,
      },
      badgeKindText: {
        ...typography.caption,
        fontWeight: "700",
      },
      metaText: {
        ...typography.bodySm,
        color: palette.textMuted,
      },
      planTitle: {
        ...typography.titleSm,
        fontWeight: "700",
        color: palette.text,
        lineHeight: 22,
        flex: 1,
      },
      updatedHint: {
        ...typography.caption,
        color: palette.brandNavy,
        fontWeight: "600",
        marginTop: 4,
      },
      peopleRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        marginTop: 2,
      },
      peopleText: {
        ...typography.bodySm,
        color: palette.text,
        fontWeight: "600",
        flexShrink: 1,
      },
      peopleDate: {
        ...typography.caption,
        color: palette.textMuted,
        marginLeft: "auto",
        flexShrink: 0,
      },
      chipRow: {
        flexDirection: "row",
        alignItems: "center",
        flexWrap: "wrap",
        gap: 6,
        marginTop: 8,
      },
      processingChip: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: radii.pill,
      },
      processingChipText: {
        ...typography.label,
        fontSize: 12,
        fontWeight: "700",
      },
      shareRow: {
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: space.md,
        marginTop: 8,
      },
      shareLink: {
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        minHeight: 32,
      },
      shareLinkText: {
        ...typography.bodySm,
        color: palette.brand,
        fontWeight: "700",
      },
    })
  );
}
