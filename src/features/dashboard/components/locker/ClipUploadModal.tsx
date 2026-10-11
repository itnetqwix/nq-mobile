import * as FileSystem from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";
import * as VideoThumbnails from "expo-video-thumbnails";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AccountType, canReceiveClipUploads } from "../../../../constants/accountType";
import { fetchClipTaxonomy } from "../../../clips/api/clipsApi";
import { useAuth } from "../../../auth/context/AuthContext";
import { fetchFriends, fetchStorageInfo, notifyClipShareEmails, uploadLockerClip } from "../../../home/api/homeApi";
import { lockerMutated } from "../../../../store/actions/cacheInvalidation";
import { useAppDispatch } from "../../../../store/hooks";
import { MAX_CLIP_FILE_BYTES, formatStorageGb, formatStorageMb } from "../../../../lib/storageLimits";
import { queryKeys } from "../../../../lib/queryKeys";
import { getApiErrorMessage } from "../../../../lib/http/getApiErrorMessage";
import {
  enqueueCaptureClipUpload,
  isNetworkRequestError,
} from "../../../capture/captureUploadQueue";
import { apiClient } from "../../../../api/client";
import { API_ROUTES } from "../../../../config/apiRoutes";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../../theme";
import { Button } from "../../../../components/ui";
import { FLOATING_TAB_BAR_HEIGHT } from "../../../../navigation/FloatingTabBar";
import { keyboardAvoidingBehavior } from "../../../../lib/keyboard";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { haptics } from "../../../../lib/haptics";
import { notify } from "../../../../lib/ui/notify";
import { pageSheetPaddingTop } from "../../../../lib/ui/useOverlaySheetStyles";
import { AnimatedProgressBar } from "../../../../lib/motion/AnimatedProgressBar";
import { useKeyboardSheetInsets } from "../../../../lib/keyboard/useKeyboardSheetInsets";
import {
  SHARE_BACKEND_NEW_USERS,
  SHARE_EMAIL,
  SHARE_FRIENDS,
  SHARE_MY_CLIPS,
  shareTargetTitleKey,
  shareTargetSubtitleKey,
  type ClipShareTargetWire,
} from "../../../capture/clipUploadShareTarget";
import {
  buildShareOptionsForUpload,
  shouldNotifyClipShareEmails,
  shouldRefreshUploaderLocker,
  shouldTagClipAfterUpload,
} from "../../../capture/clipUploadRouting";
import {
  uploadCapturedClipsBatch,
  parseShareEmails,
  normalizeCaptureVideoMime,
  resolveVideoSizeBytes,
  describeRejectedCaptureVideo,
  summarizeClipIssues,
  type BatchUploadProgress,
} from "../../../capture/uploadCapturedClipsBatch";
import { deleteCapturedClip } from "../../../capture/capturedClipsStorage";
import {
  assertFriendUploadFitsStorage,
  fetchFriendUploadStorage,
  friendStorageUsagePercent,
} from "../../../friends/friendUploadStorage";
import {
  assertEmailShareFitsStorage,
  fetchEmailSharePreview,
} from "../../../capture/emailShareStorage";
import { Icon, type IconName } from "@/components/ui";
import {
  ClipUploadPrepareModal,
  type PreparedClipUpload,
} from "./ClipUploadPrepareModal";

async function generateVideoThumbUri(
  videoUri: string,
  durationSecs?: number | null
): Promise<string | null> {
  try {
    const durationSec = durationSecs ?? 2;
    const timeMs = Math.min(60_000, Math.max(250, Math.floor((durationSec / 2) * 1000)));
    const { uri } = await VideoThumbnails.getThumbnailAsync(videoUri, {
      time: timeMs,
      quality: 0.85,
    });
    return uri;
  } catch {
    return null;
  }
}

async function ensureThumbForAsset(
  asset: ImagePicker.ImagePickerAsset,
  existing?: string | null
): Promise<string | null> {
  if (existing) return existing;
  return generateVideoThumbUri(asset.uri, asset.duration ?? undefined);
}

function partitionPickerAssets(
  assets: ImagePicker.ImagePickerAsset[],
  maxBytes: number = MAX_CLIP_FILE_BYTES
) {
  const accepted: ImagePicker.ImagePickerAsset[] = [];
  const issues: Array<{ name: string; message: string }> = [];
  for (const asset of assets) {
    const name = asset.fileName || asset.uri.split("/").pop() || "Video";
    const reason = describeRejectedCaptureVideo({
      mimeType: asset.mimeType,
      fileName: asset.fileName ?? name,
      fileSizeBytes: asset.fileSize,
      maxBytes,
    });
    if (reason) issues.push({ name, message: reason });
    else accepted.push(asset);
  }
  return { accepted, issues };
}

type ShareTarget = ClipShareTargetWire;

export type ClipUploadInitialVideo = {
  uri: string;
  durationSecs?: number;
  fileName?: string;
  fileSizeBytes?: number;
  mimeType?: string;
  title?: string;
  captureClipId?: string;
  thumbUri?: string;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  onUploaded: () => void;
  initialVideo?: ClipUploadInitialVideo | null;
  /** Batch upload from captured library multi-select. */
  initialVideos?: ClipUploadInitialVideo[];
  defaultShareTarget?: ShareTarget;
  /** When uploading from Capture library, delete local draft after success. */
  captureClipId?: string | null;
  /** Pre-select friends when share target is Friends. */
  initialSelectedFriendIds?: string[];
  /** Full-screen page (navigator) instead of modal sheet. */
  renderAsScreen?: boolean;
  onBack?: () => void;
  /** Open trim/thumbnail prepare step before details. */
  showPrepareStep?: boolean;
  uploadForFriend?: { id: string; name: string };
};

export function ClipUploadModal({
  visible,
  onClose,
  onUploaded,
  initialVideo = null,
  initialVideos = [],
  defaultShareTarget = SHARE_MY_CLIPS,
  captureClipId = null,
  initialSelectedFriendIds,
  renderAsScreen = false,
  onBack,
  showPrepareStep = false,
  uploadForFriend,
}: Props) {
  const { t } = useAppTranslation();
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  const styles = useStyles();
  const dispatch = useAppDispatch();
  const { user, accountType } = useAuth();
  const isTrainer = accountType === AccountType.TRAINER;
  const [maxClipBytes, setMaxClipBytes] = useState(MAX_CLIP_FILE_BYTES);

  useEffect(() => {
    if (!visible) return;
    void fetchStorageInfo()
      .then((info) => {
        const n = Number(info?.maxClipFileBytes);
        if (Number.isFinite(n) && n > 0) setMaxClipBytes(n);
      })
      .catch(() => {
        /* keep default */
      });
  }, [visible]);

  const profileCategory = useMemo(() => {
    const c = user?.category ?? (user as any)?.Category;
    return typeof c === "string" ? c.trim() : "";
  }, [user]);

  const [videoAsset, setVideoAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [thumbUri, setThumbUri] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [subcategoryId, setSubcategoryId] = useState("");
  const [thumbBusy, setThumbBusy] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [thumbProgress, setThumbProgress] = useState(0);
  const [uploadPhase, setUploadPhase] = useState<"idle" | "video" | "thumb" | "finalize">("idle");
  const [shareTarget, setShareTarget] = useState<ShareTarget>(defaultShareTarget);
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([]);
  const [shareEmail, setShareEmail] = useState("");
  const [initializingVideo, setInitializingVideo] = useState(false);
  const [activeBatchIndex, setActiveBatchIndex] = useState(0);
  const [batchTitles, setBatchTitles] = useState<Record<string, string>>({});
  const [batchThumbs, setBatchThumbs] = useState<Record<string, string>>({});
  const [prepareOpen, setPrepareOpen] = useState(false);
  const [batchProgress, setBatchProgress] = useState<BatchUploadProgress | null>(null);
  const [batchCats, setBatchCats] = useState<
    Record<string, { categoryId: string; subcategoryId: string }>
  >({});
  const [batchItemPct, setBatchItemPct] = useState<Record<string, number>>({});
  const [categoryAccordionOpen, setCategoryAccordionOpen] = useState(true);
  const [subcategoryAccordionOpen, setSubcategoryAccordionOpen] = useState(false);
  const { keyboardOpen, keyboardHeight } = useKeyboardSheetInsets();
  const scrollRef = useRef<ScrollView>(null);
  const [emailPanelY, setEmailPanelY] = useState(0);

  /** Editable session list so multi-select clips can be removed one-by-one. */
  const [workingVideos, setWorkingVideos] = useState<ClipUploadInitialVideo[]>([]);

  const batchVideos = workingVideos;
  const isBatch = batchVideos.length > 1;
  const activeBatchVideo = batchVideos[activeBatchIndex] ?? null;
  const lockedFromProps = initialVideos.length > 0 || !!initialVideo?.uri;

  const toPickerAsset = useCallback((v: ClipUploadInitialVideo): ImagePicker.ImagePickerAsset => {
    return {
      uri: v.uri,
      width: 0,
      height: 0,
      duration: v.durationSecs,
      fileName: v.fileName ?? `clip_${Date.now()}.mp4`,
      mimeType: v.mimeType ?? "video/mp4",
      fileSize: v.fileSizeBytes,
      assetId: null,
      type: "video",
    };
  }, []);

  const shareTargetKey = useMemo(() => {
    if (shareTarget === SHARE_FRIENDS) return "friends" as const;
    if (shareTarget === SHARE_EMAIL) return "email" as const;
    return "my-clips" as const;
  }, [shareTarget]);

  const headerTitle = uploadForFriend
    ? t("friends.uploadForFriend.title", {
        name: uploadForFriend.name,
        defaultValue: `Upload to ${uploadForFriend.name}`,
      })
    : shareTarget === SHARE_FRIENDS
      ? "Share with Friends"
      : shareTarget === SHARE_EMAIL
        ? "Share to New User Email"
        : "Upload Video";

  const friendStorageQ = useQuery({
    queryKey: queryKeys.friends.uploadStorage(uploadForFriend?.id ?? ""),
    queryFn: () => fetchFriendUploadStorage(uploadForFriend!.id),
    enabled: !!uploadForFriend?.id && visible,
    staleTime: 30_000,
  });

  const friendStorageHint = useMemo(() => {
    const storage = friendStorageQ.data;
    if (!uploadForFriend || !storage) return null;
    return t("friends.uploadForFriend.storageHint", {
      name: uploadForFriend.name,
      used: formatStorageGb(storage.usedBytes),
      quota: formatStorageGb(storage.quotaBytes),
      defaultValue: "{{name}} has {{used}} of {{quota}} used.",
    });
  }, [friendStorageQ.data, t, uploadForFriend]);

  const friendStorageWarning = useMemo(() => {
    const storage = friendStorageQ.data;
    if (!uploadForFriend || !storage) return null;
    const pct = friendStorageUsagePercent(storage);
    if (storage.isFull) {
      return t("friends.uploadForFriend.storageFullInline", {
        name: uploadForFriend.name,
        used: formatStorageGb(storage.usedBytes),
        quota: formatStorageGb(storage.quotaBytes),
        defaultValue: "{{name}}'s locker is full ({{used}} of {{quota}}).",
      });
    }
    if (pct >= 90) {
      return t("friends.uploadForFriend.storageNearlyFull", {
        name: uploadForFriend.name,
        used: formatStorageGb(storage.usedBytes),
        quota: formatStorageGb(storage.quotaBytes),
        defaultValue: "{{name}}'s locker is almost full ({{used}} of {{quota}}).",
      });
    }
    return null;
  }, [friendStorageQ.data, t, uploadForFriend]);

  const headerSub = uploadForFriend
    ? friendStorageHint ??
      t("friends.uploadForFriend.subtitle", {
        name: uploadForFriend.name,
        defaultValue: "This clip will be saved in your friend's locker and count toward their storage.",
      })
    : t(shareTargetSubtitleKey(shareTargetKey), {
        defaultValue:
          shareTarget === SHARE_FRIENDS
            ? "Choose sport, subcategory, and friend for your clip(s)."
            : shareTarget === SHARE_EMAIL
              ? "Invite new user by email — enter a single address."
              : "Add title, sport, and subcategory to save in your locker.",
      });

  const { data: taxonomy, isLoading: catLoading } = useQuery({
    queryKey: queryKeys.clips.taxonomy,
    queryFn: fetchClipTaxonomy,
    enabled: visible,
    staleTime: 300_000,
  });

  const categories = taxonomy?.categories ?? [];
  const selectedCategory = categories.find((c) => c.id === categoryId);
  const subcategories = selectedCategory?.subcategories ?? [];

  /** Coaches upload under their profile sport; they only choose a subcategory per clip. */
  const trainerCategory = useMemo(
    () =>
      isTrainer && profileCategory
        ? categories.find((c) => c.name.toLowerCase() === profileCategory.toLowerCase())
        : undefined,
    [categories, isTrainer, profileCategory]
  );

  const batchCatFor = useCallback(
    (uri: string) =>
      batchCats[uri] ?? {
        categoryId: trainerCategory?.id ?? "",
        subcategoryId: trainerCategory?.subcategories?.[0]?.id ?? "",
      },
    [batchCats, trainerCategory]
  );

  const setBatchCat = (
    uri: string,
    patch: Partial<{ categoryId: string; subcategoryId: string }>
  ) => {
    haptics.select();
    setBatchCats((prev) => {
      const base = prev[uri] ?? batchCatFor(uri);
      const next = { ...base, ...patch };
      if (patch.categoryId != null && patch.categoryId !== base.categoryId) {
        next.subcategoryId = "";
      }
      return { ...prev, [uri]: next };
    });
  };

  const batchItemComplete = (uri: string) => {
    const sel = batchCatFor(uri);
    const cat = categories.find((c) => c.id === sel.categoryId);
    return !!cat && (!(cat.subcategories?.length) || !!sel.subcategoryId);
  };

  const { data: allFriends = [] } = useQuery<any[]>({
    queryKey: queryKeys.friends.forClipShare,
    queryFn: fetchFriends,
    enabled: visible && shareTarget === SHARE_FRIENDS,
    staleTime: 60_000,
  });
  const friendsList = useMemo(
    () =>
      allFriends.filter((f: any) =>
        canReceiveClipUploads(f?.account_type ?? f?.accountType)
      ),
    [allFriends]
  );

  useEffect(() => {
    if (!visible) {
      setVideoAsset(null);
      setThumbUri(null);
      setTitle("");
      setCategoryId("");
      setSubcategoryId("");
      setThumbBusy(false);
      setUploadBusy(false);
      setVideoProgress(0);
      setThumbProgress(0);
      setUploadPhase("idle");
      setShareTarget(defaultShareTarget);
      setSelectedFriendIds([]);
      setShareEmail("");
      setInitializingVideo(false);
      setActiveBatchIndex(0);
      setBatchTitles({});
      setBatchThumbs({});
      setWorkingVideos([]);
      setPrepareOpen(false);
      setBatchProgress(null);
      setBatchCats({});
      setBatchItemPct({});
      setCategoryAccordionOpen(true);
      setSubcategoryAccordionOpen(false);
    }
  }, [visible, defaultShareTarget]);

  const initialSeedKey =
    initialVideos.length > 0
      ? initialVideos.map((v) => v.uri).join("|")
      : initialVideo?.uri ?? "";

  useEffect(() => {
    if (!visible || !initialSeedKey) return;
    if (initialVideos.length > 0) {
      setWorkingVideos(initialVideos);
    } else if (initialVideo?.uri) {
      setWorkingVideos([initialVideo]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seed once per uri set when opened
  }, [visible, initialSeedKey]);

  useEffect(() => {
    if (!visible) return;
    if (shareTarget !== SHARE_FRIENDS) return;
    if (!initialSelectedFriendIds?.length) return;
    setSelectedFriendIds(initialSelectedFriendIds);
  }, [visible, shareTarget, initialSelectedFriendIds]);

  // Seed titles (empty) + thumbs whenever the working clip list changes.
  useEffect(() => {
    if (!visible || workingVideos.length === 0) return;
    let cancelled = false;

    const loadPreviews = async () => {
      setInitializingVideo(true);
      const titles: Record<string, string> = {};
      const thumbs: Record<string, string> = {};

      for (const v of workingVideos) {
        titles[v.uri] = "";
        if (v.thumbUri) {
          thumbs[v.uri] = v.thumbUri;
          continue;
        }
        try {
          const durationSec = v.durationSecs ?? 2;
          const timeMs = Math.min(60_000, Math.max(250, Math.floor((durationSec / 2) * 1000)));
          const { uri } = await VideoThumbnails.getThumbnailAsync(v.uri, {
            time: timeMs,
            quality: 0.85,
          });
          thumbs[v.uri] = uri;
        } catch {
          /* thumb optional per clip */
        }
      }

      if (cancelled) return;
      setBatchTitles((prev) => {
        const next = { ...titles };
        for (const v of workingVideos) {
          if (prev[v.uri] != null && prev[v.uri] !== "") next[v.uri] = prev[v.uri]!;
        }
        return next;
      });
      setBatchThumbs((prev) => {
        const next = { ...prev };
        for (const [uri, thumb] of Object.entries(thumbs)) {
          if (!next[uri]) next[uri] = thumb;
        }
        for (const uri of Object.keys(next)) {
          if (!workingVideos.some((v) => v.uri === uri)) delete next[uri];
        }
        return next;
      });
      setActiveBatchIndex((idx) => Math.min(idx, Math.max(0, workingVideos.length - 1)));
      const first = workingVideos[0]!;
      setVideoAsset(toPickerAsset(first));
      // Single-clip form uses `title`; keep any preserved draft from batchTitles.
      setTitle((prev) => {
        if (workingVideos.length === 1) {
          return prev || "";
        }
        return "";
      });
      setThumbUri(thumbs[first.uri] ?? first.thumbUri ?? null);
      setInitializingVideo(false);
      if (workingVideos.length === 1 && showPrepareStep && lockedFromProps) {
        setPrepareOpen(true);
      }
    };

    void loadPreviews();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, workingVideos.map((v) => v.uri).join("|"), showPrepareStep, lockedFromProps, toPickerAsset]);

  const scrollEmailIntoView = useCallback(() => {
    requestAnimationFrame(() => {
      setTimeout(() => {
        if (emailPanelY > 0) {
          // Pull the email field well above the keyboard + footer.
          scrollRef.current?.scrollTo({
            y: Math.max(0, emailPanelY - 24),
            animated: true,
          });
        } else {
          scrollRef.current?.scrollToEnd({ animated: true });
        }
      }, Platform.OS === "ios" ? 80 : 120);
    });
  }, [emailPanelY]);

  useEffect(() => {
    if (!keyboardOpen || shareTarget !== SHARE_EMAIL) return;
    scrollEmailIntoView();
    const t = setTimeout(scrollEmailIntoView, Platform.OS === "android" ? 220 : 160);
    return () => clearTimeout(t);
  }, [keyboardOpen, shareTarget, keyboardHeight, scrollEmailIntoView]);

  useEffect(() => {
    if (!visible || !isTrainer || !profileCategory || !taxonomy) return;
    const match = taxonomy.categories.find(
      (c) => c.name.toLowerCase() === profileCategory.toLowerCase()
    );
    if (match) setCategoryId(match.id);
  }, [visible, isTrainer, profileCategory, taxonomy]);

  useEffect(() => {
    if (!visible || !categoryId || subcategoryId) return;
    const subs = selectedCategory?.subcategories ?? [];
    if (subs.length > 0 && isTrainer && profileCategory) {
      setSubcategoryId(subs[0].id);
    }
  }, [visible, categoryId, subcategoryId, selectedCategory, isTrainer, profileCategory]);

  const videoMime = normalizeCaptureVideoMime(videoAsset?.mimeType);

  const pickVideo = async (append = false) => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(t("locker.permissionTitle"), t("locker.permissionLibrary"));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["videos"],
      allowsMultipleSelection: true,
      allowsEditing: false,
      videoMaxDuration: 300,
      quality: 1,
    });
    if (result.canceled || !result.assets?.length) return;
    const remainingSlots = Math.max(0, 5 - (append ? workingVideos.length : 0));
    if (append && remainingSlots === 0) {
      Alert.alert(
        t("locker.uploadFailedTitle"),
        t("capture.maxBatchVideos", {
          defaultValue: "You can upload up to 5 videos at a time.",
        })
      );
      return;
    }
    const { accepted, issues } = partitionPickerAssets(
      result.assets.slice(0, append ? remainingSlots : 5),
      maxClipBytes
    );
    if (issues.length) {
      Alert.alert(t("locker.uploadFailedTitle"), summarizeClipIssues(issues));
    }
    if (!accepted.length) return;
    const next: ClipUploadInitialVideo[] = accepted.map((asset) => ({
      uri: asset.uri,
      durationSecs: asset.duration ?? undefined,
      fileName: asset.fileName ?? undefined,
      fileSizeBytes: asset.fileSize ?? undefined,
      mimeType: normalizeCaptureVideoMime(asset.mimeType, asset.fileName),
    }));
    setWorkingVideos((previous) => (append ? [...previous, ...next] : next));
    if (!append) {
      setBatchTitles({});
      setBatchThumbs({});
      setBatchCats({});
      setTitle("");
      setActiveBatchIndex(0);
    } else {
      setActiveBatchIndex(workingVideos.length);
    }
  };

  const removeBatchClip = useCallback(
    (uri: string) => {
      if (uploadBusy) return;
      haptics.select();
      setWorkingVideos((prev) => {
        const next = prev.filter((v) => v.uri !== uri);
        if (next.length === 1) {
          const only = next[0]!;
          setTitle(batchTitles[only.uri]?.trim() || "");
          setThumbUri(batchThumbs[only.uri] ?? only.thumbUri ?? null);
          setVideoAsset(toPickerAsset(only));
          const sel = batchCatFor(only.uri);
          if (sel.categoryId) {
            setCategoryId(sel.categoryId);
            setSubcategoryId(sel.subcategoryId);
          }
        } else if (next.length === 0) {
          setVideoAsset(null);
          setThumbUri(null);
          setTitle("");
        }
        return next;
      });
      setBatchTitles((prev) => {
        const copy = { ...prev };
        delete copy[uri];
        return copy;
      });
      setBatchThumbs((prev) => {
        const copy = { ...prev };
        delete copy[uri];
        return copy;
      });
      setBatchCats((prev) => {
        const copy = { ...prev };
        delete copy[uri];
        return copy;
      });
      setActiveBatchIndex(0);
    },
    [uploadBusy, batchTitles, batchThumbs, toPickerAsset, batchCatFor]
  );

  const openPrepareForBatchIndex = useCallback(
    (idx: number) => {
      const v = workingVideos[idx];
      if (!v || uploadBusy) return;
      haptics.select();
      setActiveBatchIndex(idx);
      setVideoAsset(toPickerAsset(v));
      setThumbUri(batchThumbs[v.uri] ?? v.thumbUri ?? null);
      setPrepareOpen(true);
    },
    [workingVideos, uploadBusy, batchThumbs, toPickerAsset]
  );

  // Multi-friend selection (parity with web Friends target — more than one enthusiast)
  const toggleFriend = (friendId: string) => {
    haptics.select();
    setSelectedFriendIds((prev) =>
      prev.includes(friendId) ? prev.filter((id) => id !== friendId) : [...prev, friendId]
    );
  };

  const parsedEmails = useMemo(() => {
    const trimmed = shareEmail.trim();
    if (!trimmed) return [];
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (emailRegex.test(trimmed)) {
      return [trimmed];
    }
    return [];
  }, [shareEmail]);
  const emailValid = parsedEmails.length === 1;

  const emailSharePreviewQ = useQuery({
    queryKey: queryKeys.locker.emailSharePreview(parsedEmails[0] ?? ""),
    queryFn: () => fetchEmailSharePreview(parsedEmails[0]!),
    enabled:
      visible &&
      !uploadForFriend &&
      shareTarget === SHARE_EMAIL &&
      emailValid,
    staleTime: 30_000,
  });

  const emailSharePreview = emailSharePreviewQ.data;
  const emailStoragePct = emailSharePreview?.storage
    ? friendStorageUsagePercent(emailSharePreview.storage)
    : 0;

  const batchReady =
    !isBatch ||
    batchVideos.every(
      (v) => (batchTitles[v.uri]?.trim().length ?? 0) > 0 && batchItemComplete(v.uri)
    );

  const hasVideoSource = isBatch ? batchVideos.length > 0 : !!videoAsset;

  const emailShareBlocked =
    shareTarget === SHARE_EMAIL &&
    emailValid &&
    !!emailSharePreview &&
    !emailSharePreview.canAcceptUpload;

  const canSubmit =
    hasVideoSource &&
    (isBatch ? batchReady : title.trim().length > 0) &&
    !thumbBusy &&
    !uploadBusy &&
    !initializingVideo &&
    !emailShareBlocked &&
    (!!uploadForFriend ||
      shareTarget === SHARE_MY_CLIPS ||
      (shareTarget === SHARE_FRIENDS && selectedFriendIds.length > 0) ||
      (shareTarget === SHARE_EMAIL && emailValid));

  const submitAction = useMemo(() => {
    if (uploadForFriend) {
      return {
        label: t("friends.uploadForFriend.submit", { name: uploadForFriend.name }),
        icon: "cloud-upload-outline" as const,
        hint: t("friends.uploadForFriend.hint"),
      };
    }
    if (shareTarget === SHARE_FRIENDS) {
      return {
        label: t("locker.uploadShareFriends"),
        icon: "people" as const,
        hint: t("locker.uploadSharedHint"),
      };
    }
    if (shareTarget === SHARE_EMAIL) {
      return {
        label: t("locker.uploadShareEmail"),
        icon: "mail" as const,
        hint: t("locker.shareEmailHint"),
      };
    }
    return {
      label: t("locker.uploadToLocker"),
      icon: "cloud-upload-outline" as const,
      hint: t("locker.uploadLead"),
    };
  }, [shareTarget, t, uploadForFriend]);

  const submit = async () => {
    if (!canSubmit) return;
    haptics.tap();

    if (!isBatch && (!categoryId || (subcategories.length > 0 && !subcategoryId))) {
      Alert.alert(t("locker.uploadFailedTitle"), t("locker.selectCategoryFirst"));
      return;
    }

    const shareOptions = buildShareOptionsForUpload({
      uploadForFriend: !!uploadForFriend,
      shareTarget,
      friendIds: selectedFriendIds,
      emails: parsedEmails,
    });
    const refreshUploaderLocker = shouldRefreshUploaderLocker({
      uploadForFriend: !!uploadForFriend,
      shareTarget,
    });
    const runClipTagging = shouldTagClipAfterUpload({
      uploadForFriend: !!uploadForFriend,
      shareTarget,
    });

    if (isBatch) {
      setUploadBusy(true);
      setBatchProgress(null);
      setBatchItemPct({});
      type PreparedBatchItem = {
        clip: {
          id: string;
          uri: string;
          createdAt: string;
          label?: string;
          durationSecs?: number;
          fileSizeBytes?: number;
          mimeType?: string;
        };
        videoUri: string;
        thumbUri: string;
        title: string;
        captureClipId?: string;
        category?: string;
        category_id: string;
        subcategory_id: string;
      };
      let preparedItems: PreparedBatchItem[] | null = null;
      try {
        let totalBytes = 0;
        for (const v of batchVideos) {
          totalBytes += await resolveVideoSizeBytes(v.uri, v.fileSizeBytes);
        }
        if (shareTarget === SHARE_MY_CLIPS && !uploadForFriend && totalBytes > 0) {
          try {
            const storage = await fetchStorageInfo();
            if (storage.usedBytes + totalBytes > storage.quotaBytes) {
              Alert.alert(
                t("locker.storageFullTitle"),
                t("locker.storageFullBody"),
                [{ text: t("common.ok") }]
              );
              setUploadBusy(false);
              return;
            }
          } catch {
            /* proceed */
          }
        }
        if (uploadForFriend && totalBytes > 0) {
          const fits = await assertFriendUploadFitsStorage({
            friendId: uploadForFriend.id,
            friendName: uploadForFriend.name,
            additionalBytes: totalBytes,
            t,
          });
          if (!fits) {
            setUploadBusy(false);
            return;
          }
        }
        if (shareTarget === SHARE_EMAIL && parsedEmails[0] && totalBytes > 0) {
          const fits = await assertEmailShareFitsStorage({
            email: parsedEmails[0],
            additionalBytes: totalBytes,
            t,
          });
          if (!fits) {
            setUploadBusy(false);
            return;
          }
        }

        const items = await Promise.all(
          batchVideos.map(async (v) => {
            const fileBytes = await resolveVideoSizeBytes(v.uri, v.fileSizeBytes);
            if (fileBytes > maxClipBytes) {
              throw new Error(
                t("locker.clipTooLargeBody", { max: formatStorageMb(maxClipBytes) })
              );
            }
            const thumb =
              batchThumbs[v.uri] ??
              (await generateVideoThumbUri(v.uri, v.durationSecs));
            if (!thumb) {
              throw new Error(
                t("capture.thumbRequired", {
                  defaultValue: "Could not generate a preview for one of the videos.",
                })
              );
            }
            const sel = batchCatFor(v.uri);
            return {
              category:
                categories.find((cat) => cat.id === sel.categoryId)?.name ?? profileCategory,
              category_id: sel.categoryId,
              subcategory_id: sel.subcategoryId,
              clip: {
                id: v.captureClipId ?? v.uri,
                uri: v.uri,
                createdAt: new Date().toISOString(),
                label: batchTitles[v.uri],
                durationSecs: v.durationSecs,
                fileSizeBytes: fileBytes > 0 ? fileBytes : v.fileSizeBytes,
                mimeType: v.mimeType,
              },
              videoUri: v.uri,
              thumbUri: thumb,
              title: batchTitles[v.uri] ?? t("locker.clipDefault"),
              captureClipId: v.captureClipId,
            };
          })
        );
        preparedItems = items;

        const { clipIds } = await uploadCapturedClipsBatch({
          items,
          videoMime,
          shareOptions,
          targetUserId: uploadForFriend?.id,
          keepCapturedClips: !!uploadForFriend,
          userId: user?._id != null ? String(user._id) : null,
          onProgress: (p) => {
            setBatchProgress(p);
            const uri = items[p.index - 1]?.videoUri;
            if (!uri) return;
            // Video bytes dominate; thumbnail is the last 5%.
            const pct =
              p.phase === "video"
                ? Math.round(p.videoPercent * 0.95)
                : p.phase === "thumb"
                  ? 95 + Math.round(p.videoPercent * 0.05)
                  : 100;
            setBatchItemPct((prev) => ({ ...prev, [uri]: Math.max(prev[uri] ?? 0, pct) }));
          },
        });

        if (
          clipIds.length &&
          shouldNotifyClipShareEmails({ uploadForFriend: !!uploadForFriend, shareTarget })
        ) {
          await notifyClipShareEmails(clipIds).catch(() => {});
        }

        for (const id of clipIds) {
          if (runClipTagging) {
            apiClient.post(API_ROUTES.ai.tagClip(String(id))).catch(() => {});
          }
        }

        notify.success(
          t("capture.batchUploadedBody", {
            defaultValue: "{{count}} clip(s) uploaded successfully.",
            count: batchVideos.length,
          })
        );
        if (refreshUploaderLocker) {
          dispatch(lockerMutated());
        }
        onUploaded();
        onClose();
      } catch (e) {
        haptics.error();
        if (isNetworkRequestError(e) && preparedItems?.length) {
          for (const item of preparedItems) {
            const fileBytes = item.clip.fileSizeBytes ?? 1;
            await enqueueCaptureClipUpload({
              videoUri: item.videoUri,
              videoMime,
              videoSizeBytes: fileBytes > 0 ? fileBytes : 1,
              thumbUri: item.thumbUri,
              title: item.title,
              category: item.category,
              category_id: item.category_id,
              subcategory_id: item.subcategory_id,
              shareOptions,
              targetUserId: uploadForFriend?.id,
              captureClipId: item.captureClipId,
              userId: user?._id != null ? String(user._id) : null,
            });
          }
          notify.info(
            t("capture.batchUploadQueuedBody", {
              defaultValue:
                "{{count}} clip(s) will upload when you're back online.",
              count: preparedItems.length,
            })
          );
          if (refreshUploaderLocker) {
            dispatch(lockerMutated());
          }
          onUploaded();
          onClose();
        } else {
          Alert.alert(t("locker.uploadFailedTitle"), getApiErrorMessage(e));
        }
      } finally {
        setUploadBusy(false);
        setBatchProgress(null);
      }
      return;
    }

    if (!videoAsset) return;
    let resolvedThumb = thumbUri;
    if (!resolvedThumb) {
      setThumbBusy(true);
      try {
        resolvedThumb = await ensureThumbForAsset(videoAsset);
        if (resolvedThumb) setThumbUri(resolvedThumb);
      } finally {
        setThumbBusy(false);
      }
    }
    if (!resolvedThumb) {
      Alert.alert(t("locker.uploadFailedTitle"), t("locker.previewError"));
      return;
    }
    let fileBytes = videoAsset.fileSize ?? 0;
    if (fileBytes <= 0) {
      try {
        const info = await FileSystem.getInfoAsync(videoAsset.uri, { size: true } as any);
        if (info.exists && "size" in info && typeof info.size === "number") {
          fileBytes = info.size;
        }
      } catch {
        /* size unknown */
      }
    }
    if (fileBytes <= 0) {
      Alert.alert(t("locker.uploadFailedTitle"), t("locker.clipSizeUnknown"));
      return;
    }
    if (fileBytes > maxClipBytes) {
      Alert.alert(
        t("locker.clipTooLargeTitle"),
        t("locker.clipTooLargeBody", { max: formatStorageMb(maxClipBytes) })
      );
      return;
    }

    try {
      if (uploadForFriend && fileBytes > 0) {
        const fits = await assertFriendUploadFitsStorage({
          friendId: uploadForFriend.id,
          friendName: uploadForFriend.name,
          additionalBytes: fileBytes,
          t,
        });
        if (!fits) return;
      }
      if (shareTarget === SHARE_EMAIL && parsedEmails[0] && fileBytes > 0) {
        const fits = await assertEmailShareFitsStorage({
          email: parsedEmails[0],
          additionalBytes: fileBytes,
          t,
        });
        if (!fits) return;
      }
      if (shareTarget === SHARE_MY_CLIPS && !uploadForFriend) {
        const storage = await fetchStorageInfo();
        if (storage.usedBytes + fileBytes > storage.quotaBytes) {
          Alert.alert(
            t("locker.storageFullTitle"),
            t("locker.storageFullBody"),
            [{ text: t("common.ok") }]
          );
          return;
        }
      }
    } catch {
      /* proceed if storage endpoint unavailable */
    }

    setUploadBusy(true);
    setVideoProgress(0);
    setThumbProgress(0);
    setUploadPhase("video");
    try {
      const { clipId } = await uploadLockerClip({
        videoUri: videoAsset.uri,
        videoMime,
        videoSizeBytes: fileBytes > 0 ? fileBytes : 1,
        thumbUri: resolvedThumb,
        title: title.trim(),
        category: selectedCategory?.name ?? profileCategory,
        category_id: categoryId,
        subcategory_id: subcategoryId,
        shareOptions,
        targetUserId: uploadForFriend?.id,
        onVideoProgress: (percent) => {
          setUploadPhase("video");
          setVideoProgress(percent);
        },
        onThumbProgress: (percent) => {
          setUploadPhase("thumb");
          setThumbProgress(percent);
        },
      });
      setUploadPhase("finalize");

      if (
        clipId &&
        shouldTagClipAfterUpload({
          uploadForFriend: !!uploadForFriend,
          shareTarget,
        })
      ) {
        apiClient.post(API_ROUTES.ai.tagClip(String(clipId))).catch(() => {});
      }

      if (
        clipId &&
        shouldNotifyClipShareEmails({ uploadForFriend: !!uploadForFriend, shareTarget })
      ) {
        await notifyClipShareEmails([clipId]).catch(() => {});
      }

      if (captureClipId && !uploadForFriend) {
        await deleteCapturedClip(
          user?._id != null ? String(user._id) : null,
          captureClipId
        ).catch(() => {});
      }
      notify.success(
        uploadForFriend
          ? t("friends.uploadForFriend.success", { name: uploadForFriend.name })
          : shareTarget === SHARE_FRIENDS
          ? t("locker.uploadSharedBody")
          : shareTarget === SHARE_EMAIL
            ? t("locker.uploadEmailBody")
            : t("locker.uploadedBody")
      );
      if (
        shouldRefreshUploaderLocker({
          uploadForFriend: !!uploadForFriend,
          shareTarget,
        })
      ) {
        dispatch(lockerMutated());
      }
      onUploaded();
      onClose();
    } catch (e) {
      if (isNetworkRequestError(e) && videoAsset && resolvedThumb) {
        const shareOptions =
          shareTarget === SHARE_FRIENDS
            ? { type: SHARE_FRIENDS, friends: selectedFriendIds }
            : shareTarget === SHARE_EMAIL
              ? {
                  type: SHARE_BACKEND_NEW_USERS,
                  emails: parsedEmails,
                }
              : { type: SHARE_MY_CLIPS };
        await enqueueCaptureClipUpload({
          videoUri: videoAsset.uri,
          videoMime,
          videoSizeBytes: fileBytes > 0 ? fileBytes : 1,
          thumbUri: resolvedThumb,
          title: title.trim(),
          category: selectedCategory?.name ?? profileCategory,
          category_id: categoryId,
          subcategory_id: subcategoryId,
          shareOptions,
          targetUserId: uploadForFriend?.id,
          captureClipId: captureClipId ?? undefined,
          userId: user?._id != null ? String(user._id) : null,
        });
        notify.info(
          t("capture.uploadQueuedBody", {
            defaultValue:
              "You're offline or the connection dropped. We'll upload this clip when you're back online.",
          })
        );
        onClose();
        onUploaded();
      } else {
        Alert.alert(t("locker.uploadFailedTitle"), getApiErrorMessage(e));
      }
    } finally {
      setUploadBusy(false);
      setUploadPhase("idle");
    }
  };

  const showCategoryPicker = !isBatch && (!isTrainer || !profileCategory || !categoryId);
  const overallBatchPct = batchVideos.length
    ? Math.round(
        batchVideos.reduce((sum, v) => sum + (batchItemPct[v.uri] ?? 0), 0) / batchVideos.length
      )
    : 0;

  const handleClose = () => {
    haptics.tap();
    if (onBack) onBack();
    else onClose();
  };

  const footerBottomPad = keyboardOpen
    ? Platform.OS === "android"
      ? keyboardHeight + Math.max(insets.bottom, space.xs)
      : Math.max(insets.bottom, space.xs)
    : renderAsScreen
      ? insets.bottom + FLOATING_TAB_BAR_HEIGHT
      : Math.max(insets.bottom, space.md);
  /**
   * Footer sits outside ScrollView. On Android Modals the window often does not
   * resize with the keyboard, so pad scroll + lift footer by keyboardHeight.
   * iOS uses KeyboardAvoidingView; keep a modest extra so the email field clears.
   */
  const FOOTER_SCROLL_CLEARANCE = 96;
  const keyboardScrollLift =
    keyboardOpen && shareTarget === SHARE_EMAIL
      ? Platform.OS === "android"
        ? keyboardHeight
        : Math.min(keyboardHeight * 0.35, 160)
      : keyboardOpen && Platform.OS === "android"
        ? keyboardHeight
        : 0;
  const scrollBottomPad = space.md + FOOTER_SCROLL_CLEARANCE + keyboardScrollLift;
  const keyboardVerticalOffset = renderAsScreen ? 0 : insets.top + 8;

  const shell = (
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={keyboardAvoidingBehavior()}
        keyboardVerticalOffset={keyboardVerticalOffset}
      >
        <View style={[styles.header, { paddingTop: pageSheetPaddingTop(insets, space.sm) }]}>
          {renderAsScreen ? (
            <Pressable onPress={handleClose} hitSlop={12} disabled={uploadBusy} style={styles.backIcon}>
              <Icon name="arrow-back" size={24} color={c.text} />
            </Pressable>
          ) : null}
          <View style={styles.headerText}>
            <Text style={styles.headerTitle}>{headerTitle}</Text>
            <Text style={styles.headerSub}>{headerSub}</Text>
            {friendStorageWarning ? (
              <Text style={styles.headerStorageWarning}>{friendStorageWarning}</Text>
            ) : null}
            {isBatch ? (
              <Text style={styles.headerBatch}>
                {t("capture.batchCount", {
                  defaultValue: "{{count}} clips",
                  count: batchVideos.length,
                })}
              </Text>
            ) : null}
          </View>
          <Pressable onPress={handleClose} hitSlop={12} disabled={uploadBusy}>
            <Icon name={renderAsScreen ? "close" : "close"} size={26} color={c.text} />
          </Pressable>
        </View>

        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          contentContainerStyle={[styles.body, { paddingBottom: scrollBottomPad }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
          showsVerticalScrollIndicator={false}
        >
          {!lockedFromProps && (
            <Pressable
              style={({ pressed }) => [styles.pickBtn, pressed && { opacity: 0.9 }]}
              onPress={() => {
                const current = workingVideos[activeBatchIndex];
                if (
                  current &&
                  ((batchTitles[current.uri]?.trim().length ?? 0) === 0 ||
                    !batchItemComplete(current.uri))
                ) {
                  Alert.alert(
                    t("locker.uploadFailedTitle"),
                    t("capture.completeCurrentVideo", {
                      defaultValue: "Complete the current video before adding another.",
                    })
                  );
                  return;
                }
                haptics.tap();
                void pickVideo(workingVideos.length > 0);
              }}
              disabled={thumbBusy || uploadBusy || initializingVideo}
            >
              <Icon name="folder-open-outline" size={22} color={c.brandNavy} />
              <Text style={styles.pickBtnText}>
                {workingVideos.length > 0
                  ? t("capture.addAnotherVideo", { defaultValue: "Add another video" })
                  : t("locker.chooseVideo")}
              </Text>
            </Pressable>
          )}

          {(lockedFromProps || workingVideos.length === 1) && !isBatch ? (
            <Pressable
              style={styles.editVideoBtn}
              onPress={() => {
                haptics.select();
                setPrepareOpen(true);
              }}
              disabled={uploadBusy || !videoAsset}
            >
              <Icon name="cut-outline" size={18} color={c.brandNavy} />
              <Text style={styles.editVideoBtnText}>
                {t("capture.editVideo", { defaultValue: "Edit video & thumbnail" })}
              </Text>
            </Pressable>
          ) : null}

          {(thumbBusy || initializingVideo) && (
            <View style={styles.rowCenter}>
              <ActivityIndicator color={c.brandNavy} />
              <Text style={styles.muted}>{t("locker.preparingPreview")}</Text>
            </View>
          )}

          {(!!thumbUri || !!videoAsset) && !isBatch && (
            <View style={styles.previewRow}>
              {thumbUri ? (
                <Image source={{ uri: thumbUri }} style={styles.previewThumb} resizeMode="cover" />
              ) : (
                <View style={[styles.previewThumb, styles.previewThumbPlaceholder]}>
                  <Icon name="videocam-outline" size={22} color={c.textMuted} />
                </View>
              )}
              <View style={styles.previewMeta}>
                <Text style={styles.fileMeta} numberOfLines={1}>
                  {videoAsset?.fileName ?? "Video"}
                </Text>
                <Text style={styles.muted} numberOfLines={1}>
                  {videoMime}
                </Text>
                <Pressable
                  style={styles.thumbPickBtn}
                  onPress={() => {
                    haptics.select();
                    setPrepareOpen(true);
                  }}
                  disabled={uploadBusy || !videoAsset}
                >
                  <Icon name="image-outline" size={14} color={c.brandNavy} />
                  <Text style={styles.thumbPickText}>
                    {t("capture.changeThumbnail", { defaultValue: "Change thumbnail" })}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}

          {isBatch ? (
            <View style={styles.batchList}>
              {batchVideos.map((v, idx) => {
                const thumb = batchThumbs[v.uri] ?? v.thumbUri ?? null;
                const mime = normalizeCaptureVideoMime(v.mimeType, v.fileName);
                const expanded = idx === activeBatchIndex;
                const sel = batchCatFor(v.uri);
                const itemCat = categories.find((cat) => cat.id === sel.categoryId);
                const itemSub = itemCat?.subcategories.find(
                  (sub) => sub.id === sel.subcategoryId
                );
                const pct = batchItemPct[v.uri];
                return (
                  <View key={v.uri} style={styles.batchCard}>
                    <Pressable
                      style={styles.batchHeader}
                      onPress={() => {
                        if (uploadBusy) return;
                        setActiveBatchIndex(idx);
                        setVideoAsset(toPickerAsset(v));
                        setThumbUri(thumb);
                      }}
                      disabled={uploadBusy}
                      accessibilityRole="button"
                      accessibilityState={{ expanded }}
                    >
                      {thumb ? (
                        <Image source={{ uri: thumb }} style={styles.previewThumb} resizeMode="cover" />
                      ) : (
                        <View style={[styles.previewThumb, styles.previewThumbPlaceholder]}>
                          <Icon name="videocam-outline" size={22} color={c.textMuted} />
                        </View>
                      )}
                      <View style={styles.previewMeta}>
                        <Text style={styles.fileMeta} numberOfLines={1}>
                          {v.fileName ?? `Clip ${idx + 1}`}
                        </Text>
                        <Text style={styles.muted} numberOfLines={1}>
                          {itemCat?.name ?? mime}
                          {itemSub?.name ? ` · ${itemSub.name}` : ""}
                        </Text>
                      </View>
                      <Icon
                        name={expanded ? "chevron-up" : "chevron-down"}
                        size={18}
                        color={c.textMuted}
                      />
                      <Pressable
                        onPress={(event) => {
                          event.stopPropagation();
                          removeBatchClip(v.uri);
                        }}
                        hitSlop={10}
                        disabled={uploadBusy}
                        accessibilityLabel={t("common.delete", { defaultValue: "Delete" })}
                        style={styles.batchDeleteBtn}
                      >
                        <Icon name="trash-outline" size={20} color={c.dangerText} />
                      </Pressable>
                    </Pressable>
                    {expanded ? (
                      <View style={styles.batchDetails}>
                        <Pressable
                          style={styles.thumbPickBtn}
                          onPress={() => openPrepareForBatchIndex(idx)}
                          disabled={uploadBusy}
                        >
                          <Icon name="image-outline" size={14} color={c.brandNavy} />
                          <Text style={styles.thumbPickText}>
                            {t("capture.changeThumbnail", {
                              defaultValue: "Change thumbnail",
                            })}
                          </Text>
                        </Pressable>
                        <Text style={styles.label}>
                          {t("locker.titleLabel")} ({idx + 1}/{batchVideos.length})
                        </Text>
                        <TextInput
                          style={styles.input}
                          value={batchTitles[v.uri] ?? ""}
                          onChangeText={(text) =>
                            setBatchTitles((prev) => ({ ...prev, [v.uri]: text }))
                          }
                          placeholder=""
                          placeholderTextColor={c.textMuted}
                          editable={!uploadBusy}
                        />
                          {trainerCategory ? (
                            <Text style={styles.muted}>
                              {t("locker.sportFromProfile")}: {trainerCategory.name}
                            </Text>
                          ) : (
                            <>
                              <Text style={styles.label}>{t("locker.sportCategory")}</Text>
                              {catLoading ? (
                                <ActivityIndicator color={c.brandNavy} />
                              ) : (
                                <View style={styles.chips}>
                                  {categories.map((cat) => {
                                    const on = sel.categoryId === cat.id;
                                    return (
                                      <Pressable
                                        key={cat.id}
                                        style={[styles.chip, on && styles.chipOn]}
                                        onPress={() => setBatchCat(v.uri, { categoryId: cat.id })}
                                        disabled={uploadBusy}
                                      >
                                        <Text
                                          style={[styles.chipText, on && styles.chipTextOn]}
                                          numberOfLines={1}
                                        >
                                          {cat.name}
                                        </Text>
                                      </Pressable>
                                    );
                                  })}
                                </View>
                              )}
                            </>
                          )}
                          {itemCat?.subcategories?.length ? (
                            <>
                              <Text style={styles.label}>{t("locker.subcategory")}</Text>
                              <View style={styles.chips}>
                                {itemCat.subcategories.map((s) => {
                                  const on = sel.subcategoryId === s.id;
                                  return (
                                    <Pressable
                                      key={s.id}
                                      style={[styles.chip, on && styles.chipOn]}
                                      onPress={() => setBatchCat(v.uri, { subcategoryId: s.id })}
                                      disabled={uploadBusy}
                                    >
                                      <Text
                                        style={[styles.chipText, on && styles.chipTextOn]}
                                        numberOfLines={1}
                                      >
                                        {s.name}
                                      </Text>
                                    </Pressable>
                                  );
                                })}
                              </View>
                            </>
                          ) : null}
                          {uploadBusy ? (
                            <View style={styles.batchProgress}>
                              <View style={styles.progressRow}>
                                <Text style={styles.progressLabel}>
                                  {pct == null
                                    ? t("locker.preparingUpload")
                                    : pct >= 100
                                      ? t("common.done", { defaultValue: "Done" })
                                      : t("locker.uploadingVideo")}
                                </Text>
                                <Text style={styles.progressPercent}>{pct ?? 0}%</Text>
                              </View>
                              <AnimatedProgressBar
                                percent={pct ?? 0}
                                trackStyle={styles.progressTrack}
                                fillStyle={styles.progressFill}
                              />
                            </View>
                          ) : null}
                      </View>
                    ) : pct != null ? (
                      <View style={styles.collapsedProgress}>
                        <AnimatedProgressBar
                          percent={pct}
                          trackStyle={styles.progressTrack}
                          fillStyle={styles.progressFill}
                        />
                        <Text style={styles.muted}>{pct}%</Text>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : null}

          <View style={styles.formCard}>
          {!isBatch ? (
            <>
          <Text style={styles.label}>{t("locker.titleLabel")}</Text>
          <TextInput
            style={styles.input}
            value={title}
            onChangeText={setTitle}
            placeholder=""
            placeholderTextColor={c.textMuted}
            editable={!uploadBusy}
          />
            </>
          ) : null}

          {!isBatch && isTrainer && !!profileCategory && categoryId && (
            <View style={styles.categoryReadonly}>
              <Text style={styles.label}>{t("locker.sportFromProfile")}</Text>
              <Text style={styles.profileCat}>{profileCategory}</Text>
            </View>
          )}

          {showCategoryPicker && (
            <>
              <Pressable
                style={styles.accordionHeader}
                onPress={() => setCategoryAccordionOpen((v) => !v)}
                disabled={uploadBusy}
              >
                <Text style={styles.label}>{t("locker.sportCategory")}</Text>
                <Icon
                  name={categoryAccordionOpen ? "chevron-up" : "chevron-down"}
                  size={18}
                  color={c.textMuted}
                />
              </Pressable>
              {categoryAccordionOpen ? (
                catLoading ? (
                  <ActivityIndicator color={c.brandNavy} style={{ marginVertical: space.sm }} />
                ) : (
                  <View style={styles.chips}>
                    {categories.map((cat) => {
                      const on = categoryId === cat.id;
                      return (
                        <Pressable
                          key={cat.id}
                          style={[styles.chip, on && styles.chipOn]}
                          onPress={() => {
                            setCategoryId(cat.id);
                            setSubcategoryId("");
                            setCategoryAccordionOpen(false);
                            setSubcategoryAccordionOpen(true);
                          }}
                          disabled={uploadBusy}
                        >
                          <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>
                            {cat.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )
              ) : selectedCategory ? (
                <Text style={styles.accordionValue}>{selectedCategory.name}</Text>
              ) : null}
            </>
          )}

          {!isBatch ? (
          <>
          <Pressable
            style={styles.accordionHeader}
            onPress={() => setSubcategoryAccordionOpen((v) => !v)}
            disabled={uploadBusy || subcategories.length === 0}
          >
            <Text style={styles.label}>{t("locker.subcategory")}</Text>
            <Icon
              name={subcategoryAccordionOpen ? "chevron-up" : "chevron-down"}
              size={18}
              color={c.textMuted}
            />
          </Pressable>
          {subcategoryAccordionOpen ? (
            catLoading ? (
              <ActivityIndicator color={c.brandNavy} style={{ marginVertical: space.sm }} />
            ) : subcategories.length === 0 ? (
              <Text style={styles.muted}>{t("locker.selectCategoryFirst")}</Text>
            ) : (
              <View style={styles.chips}>
                {subcategories.map((s) => {
                  const on = subcategoryId === s.id;
                  return (
                    <Pressable
                      key={s.id}
                      style={[styles.chip, on && styles.chipOn]}
                      onPress={() => {
                        setSubcategoryId(s.id);
                        setSubcategoryAccordionOpen(false);
                      }}
                      disabled={uploadBusy}
                    >
                      <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>
                        {s.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )
          ) : subcategoryId ? (
            <Text style={styles.accordionValue}>
              {subcategories.find((s) => s.id === subcategoryId)?.name ?? ""}
            </Text>
          ) : null}
          </>
          ) : null}

          {!uploadForFriend && (
            <>
              <Text style={styles.sectionHeading}>{t("locker.shareTo")}</Text>
              <View style={styles.shareSegment}>
                {[
                  { key: SHARE_MY_CLIPS, icon: "folder-outline" as IconName, label: t("locker.shareMyClips") },
                  { key: SHARE_FRIENDS, icon: "people-outline" as IconName, label: t("locker.shareFriends") },
                  { key: SHARE_EMAIL, icon: "mail-outline" as IconName, label: t("locker.shareEmail") },
                ].map((opt) => {
                  const on = shareTarget === opt.key;
                  return (
                    <Pressable
                      key={opt.key}
                      style={[styles.shareSegmentBtn, on && styles.shareSegmentBtnOn]}
                      onPress={() => setShareTarget(opt.key)}
                      disabled={uploadBusy}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                    >
                      <Icon name={opt.icon} size={18} color={on ? c.brandNavy : c.textMuted} />
                      <Text style={[styles.shareSegmentLabel, on && styles.shareSegmentLabelOn]} numberOfLines={2}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}

          {shareTarget === SHARE_FRIENDS && (
            <View style={styles.sharePanel}>
              <Text style={styles.label}>{t("locker.selectFriend", { defaultValue: "Select Friend" })}</Text>
              {friendsList.length === 0 ? (
                <Text style={styles.muted}>{t("locker.noFriendsForShare")}</Text>
              ) : (
                <View style={styles.friendChips}>
                  {friendsList.map((f: any) => {
                    const id = String(f?._id ?? f?.id ?? f?.user_id ?? "");
                    const name =
                      f?.fullname ?? f?.receiverId?.fullname ?? f?.fullName ?? f?.email ?? "";
                    if (!id) return null;
                    const on = selectedFriendIds.includes(id);
                    return (
                      <Pressable
                        key={id}
                        style={[styles.chip, on && styles.chipOn]}
                        onPress={() => toggleFriend(id)}
                        disabled={uploadBusy}
                      >
                        <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>{name}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
              {selectedFriendIds.length > 0 && (
                <>
                  <Text style={styles.muted}>
                    {t("locker.friendSelected", { count: selectedFriendIds.length, defaultValue: "Friend selected" })}
                  </Text>
                  <Text style={styles.muted}>{t("locker.uploadSharedHint")}</Text>
                </>
              )}
            </View>
          )}

          {shareTarget === SHARE_EMAIL && (
            <View
              style={styles.sharePanel}
              onLayout={(e) => setEmailPanelY(e.nativeEvent.layout.y)}
            >
              <Text style={styles.label}>{t("locker.shareEmailLabel")}</Text>
              <TextInput
                style={[styles.input, styles.emailInput]}
                value={shareEmail}
                onChangeText={setShareEmail}
                placeholder=""
                placeholderTextColor={c.textMuted}
                keyboardType="email-address"
                textContentType="emailAddress"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect={false}
                multiline
                textAlignVertical="top"
                onFocus={scrollEmailIntoView}
                editable={!uploadBusy}
              />
              {parsedEmails.length > 0 ? (
                <View style={styles.emailChips}>
                  {parsedEmails.map((email) => (
                    <View key={email} style={styles.emailChip}>
                      <Icon name="mail-outline" size={12} color={c.brandNavy} />
                      <Text style={styles.emailChipText} numberOfLines={1}>
                        {email}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
              {emailSharePreviewQ.isFetching ? (
                <View style={styles.emailPreviewRow}>
                  <ActivityIndicator size="small" color={c.brandNavy} />
                  <Text style={styles.muted}>
                    {t("locker.emailShareChecking", {
                      defaultValue: "Checking recipient…",
                    })}
                  </Text>
                </View>
              ) : null}
              {emailSharePreview ? (
                <View style={styles.emailPreviewBlock}>
                  <Text
                    style={[
                      styles.emailPreviewMessage,
                      !emailSharePreview.canAcceptUpload ? styles.emailPreviewError : null,
                    ]}
                  >
                    {emailSharePreview.message}
                  </Text>
                  {emailSharePreview.recipientType === "existing_user" &&
                  emailSharePreview.storage ? (
                    <>
                      <View style={styles.storageRow}>
                        <Text style={styles.storageLabel}>
                          {t("locker.emailShareStorageHint", {
                            name: emailSharePreview.recipientName || emailSharePreview.email,
                            used: formatStorageGb(emailSharePreview.storage.usedBytes),
                            quota: formatStorageGb(emailSharePreview.storage.quotaBytes),
                            defaultValue: "{{name}}: {{used}} of {{quota}} used",
                          })}
                        </Text>
                        <Text style={styles.storagePct}>{emailStoragePct}%</Text>
                      </View>
                      <View style={styles.storageTrack}>
                        <View
                          style={[
                            styles.storageFill,
                            {
                              width: `${emailStoragePct}%`,
                              backgroundColor:
                                emailSharePreview.storage.isFull || emailStoragePct >= 100
                                  ? c.danger
                                  : emailStoragePct >= 90
                                    ? c.warning
                                    : c.brandAccent,
                            },
                          ]}
                        />
                      </View>
                    </>
                  ) : null}
                </View>
              ) : null}
              <Text style={styles.muted}>
                {t("capture.shareEmailSingleHint", {
                  defaultValue:
                    "Enter a single valid email address to share with.",
                })}
              </Text>
            </View>
          )}

          {uploadBusy && batchProgress ? (
            <View style={styles.progressBlock}>
              <View style={styles.progressRow}>
                <Text style={[styles.progressLabel, { flex: 1 }]} numberOfLines={2}>
                  {t("capture.uploadingBatch", {
                    defaultValue: "Uploading {{index}} of {{total}}: {{title}}",
                    index: batchProgress.index,
                    total: batchProgress.total,
                    title: batchProgress.clipTitle,
                  })}
                </Text>
                <Text style={styles.progressPercent}>{overallBatchPct}%</Text>
              </View>
              <AnimatedProgressBar
                percent={overallBatchPct}
                trackStyle={styles.progressTrack}
                fillStyle={styles.progressFill}
              />
              <Text style={styles.progressHint}>{t("locker.keepAppOpen")}</Text>
            </View>
          ) : null}

          {uploadBusy && !batchProgress && (
            <View style={styles.progressBlock}>
              <View style={styles.progressRow}>
                <Text style={styles.progressLabel}>
                  {uploadPhase === "video"
                    ? t("locker.uploadingVideo")
                    : uploadPhase === "thumb"
                    ? t("locker.uploadingThumbnail")
                    : t("locker.preparingUpload")}
                </Text>
                <Text style={styles.progressPercent}>
                  {uploadPhase === "video"
                    ? `${videoProgress}%`
                    : uploadPhase === "thumb"
                    ? `${thumbProgress}%`
                    : ""}
                </Text>
              </View>
              <AnimatedProgressBar
                percent={
                  uploadPhase === "video"
                    ? videoProgress
                    : uploadPhase === "thumb"
                      ? thumbProgress
                      : 4
                }
                trackStyle={styles.progressTrack}
                fillStyle={styles.progressFill}
              />
              <Text style={styles.progressHint}>{t("locker.keepAppOpen")}</Text>
            </View>
          )}
          </View>
        </ScrollView>

        <View
          style={[
            styles.footer,
            { paddingBottom: footerBottomPad },
          ]}
        >
          <Text style={styles.footerHint} numberOfLines={2}>
            {!canSubmit && hasVideoSource && !(isBatch || title.trim().length > 0)
              ? t("locker.titleLabel")
              : submitAction.hint}
          </Text>
          <Button
            label={submitAction.label}
            leftIcon={submitAction.icon}
            size="lg"
            loading={uploadBusy}
            disabled={!canSubmit}
            onPress={() => void submit()}
          />
        </View>
      </KeyboardAvoidingView>
  );

  return (
    <>
      {renderAsScreen ? (
        visible ? <View style={styles.flex}>{shell}</View> : null
      ) : (
        <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={handleClose}>
          {shell}
        </Modal>
      )}

      <ClipUploadPrepareModal
        visible={prepareOpen && !!videoAsset}
        video={videoAsset}
        thumbUri={thumbUri}
        thumbBusy={thumbBusy}
        onClose={() => setPrepareOpen(false)}
        onReplaceVideo={async () => {
          const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (!perm.granted) return;
          const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ["videos"],
            allowsEditing: Platform.OS === "ios",
            videoMaxDuration: 300,
            quality: 1,
          });
          if (result.canceled || !result.assets?.[0]) return;
          const { accepted, issues } = partitionPickerAssets(result.assets, maxClipBytes);
          if (issues.length) {
            Alert.alert(t("locker.uploadFailedTitle"), summarizeClipIssues(issues));
          }
          if (!accepted[0]) return;
          const asset = accepted[0];
          setVideoAsset(asset);
          setThumbUri(null);
          setThumbBusy(true);
          try {
            const durationSec = asset.duration ?? 2;
            const timeMs = Math.min(60_000, Math.max(250, Math.floor((durationSec / 2) * 1000)));
            const { uri } = await VideoThumbnails.getThumbnailAsync(asset.uri, {
              time: timeMs,
              quality: 0.85,
            });
            setThumbUri(uri);
          } finally {
            setThumbBusy(false);
          }
        }}
        onThumbChange={setThumbUri}
        onConfirm={({ video, thumbUri: nextThumb }: PreparedClipUpload) => {
          setVideoAsset(video);
          setThumbUri(nextThumb);
          if (isBatch && activeBatchVideo) {
            const prevUri = activeBatchVideo.uri;
            const nextUri = video.uri;
            setBatchThumbs((prev) => {
              const copy = { ...prev };
              if (nextThumb) copy[nextUri] = nextThumb;
              if (prevUri !== nextUri) delete copy[prevUri];
              return copy;
            });
            if (prevUri !== nextUri) {
              setWorkingVideos((prev) =>
                prev.map((v) =>
                  v.uri === prevUri
                    ? {
                        ...v,
                        uri: nextUri,
                        fileName: video.fileName ?? v.fileName,
                        durationSecs: video.duration ?? v.durationSecs,
                        fileSizeBytes: video.fileSize ?? v.fileSizeBytes,
                        mimeType: video.mimeType ?? v.mimeType,
                        thumbUri: nextThumb ?? v.thumbUri,
                      }
                    : v
                )
              );
              setBatchTitles((prev) => {
                const copy = { ...prev };
                copy[nextUri] = copy[prevUri] ?? "";
                delete copy[prevUri];
                return copy;
              });
              setBatchCats((prev) => {
                if (!prev[prevUri]) return prev;
                const copy = { ...prev, [nextUri]: prev[prevUri]! };
                delete copy[prevUri];
                return copy;
              });
            } else {
              setWorkingVideos((prev) =>
                prev.map((v) =>
                  v.uri === prevUri ? { ...v, thumbUri: nextThumb ?? v.thumbUri } : v
                )
              );
            }
          }
          setPrepareOpen(false);
          haptics.success();
        }}
      />
    </>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      flex: { flex: 1, backgroundColor: palette.background },
      header: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        paddingHorizontal: space.lg,
        paddingBottom: space.md,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: palette.border,
        backgroundColor: palette.surfaceElevated,
      },
      headerText: { flex: 1, minWidth: 0 },
      backIcon: { padding: 4 },
      headerTitle: { ...typography.titleSm, color: palette.text, fontWeight: "700" },
      headerSub: { ...typography.caption, color: palette.textMuted, marginTop: 2, lineHeight: 18 },
      headerStorageWarning: {
        ...typography.caption,
        color: palette.warningText,
        marginTop: 4,
        lineHeight: 18,
        fontWeight: "600",
      },
      headerBatch: { ...typography.caption, color: palette.brandNavy, marginTop: 4, fontWeight: "700" },
      body: { padding: space.lg, gap: space.md },
      formCard: {
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.lg,
        borderWidth: 1,
        borderColor: palette.border,
        padding: space.md,
        gap: space.sm,
      },
      pickBtn: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: space.sm,
        paddingVertical: 16,
        borderRadius: radii.lg,
        borderWidth: 1.5,
        borderStyle: "dashed",
        borderColor: palette.brandNavy,
        backgroundColor: palette.brandSubtle,
      },
      pickBtnText: { ...typography.bodyMd, fontWeight: "700", color: palette.brandNavy },
      rowCenter: { flexDirection: "row", alignItems: "center", gap: space.sm },
      muted: { ...typography.caption, color: palette.textMuted },
      previewBox: { alignItems: "center", gap: space.sm },
      previewRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        padding: space.sm,
        borderRadius: radii.md,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.surfaceMuted,
      },
      previewThumb: {
        width: 88,
        height: 56,
        borderRadius: radii.sm,
        backgroundColor: palette.surfaceElevated,
      },
      previewThumbPlaceholder: {
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: palette.surfaceMuted,
      },
      previewMeta: { flex: 1, gap: 2, minWidth: 0 },
      thumbPickBtn: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
      thumbPickText: { ...typography.caption, color: palette.brandNavy, fontWeight: "600" },
      accordionHeader: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingVertical: 4,
      },
      accordionValue: {
        ...typography.bodySm,
        color: palette.textSecondary,
        marginBottom: space.xs,
        fontWeight: "600",
      },
      previewImg: {
        width: "100%",
        height: 180,
        borderRadius: radii.md,
        backgroundColor: palette.surfaceMuted,
      },
      fileMeta: { ...typography.caption, color: palette.textMuted },
      label: { ...typography.caption, fontWeight: "700", color: palette.text },
      input: {
        borderWidth: 1,
        borderColor: palette.border,
        borderRadius: radii.md,
        paddingHorizontal: space.md,
        paddingVertical: 12,
        fontSize: 16,
        color: palette.text,
        backgroundColor: palette.background,
      },
      categoryReadonly: { gap: 4 },
      profileCat: { ...typography.bodyMd, fontWeight: "600", color: palette.text },
      chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
      chip: {
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        borderRadius: radii.pill,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.background,
        maxWidth: "100%",
      },
      chipOn: { borderColor: palette.brandNavy, backgroundColor: palette.brandSubtle },
      chipText: { ...typography.caption, fontWeight: "600", color: palette.text },
      chipTextOn: { color: palette.brandNavy },
      footer: {
        paddingHorizontal: space.lg,
        paddingTop: space.sm,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: palette.border,
        backgroundColor: palette.surfaceElevated,
        gap: space.sm,
        zIndex: 2,
        elevation: 4,
      },
      footerHint: { ...typography.caption, color: palette.textMuted, lineHeight: 18 },
      submit: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        backgroundColor: palette.brandNavy,
        paddingVertical: 14,
        borderRadius: radii.md,
      },
      submitDisabled: { opacity: 0.45 },
      submitText: { ...typography.bodyMd, fontWeight: "700", color: palette.brandTextOn },
      progressBlock: {
        backgroundColor: palette.surfaceMuted,
        borderRadius: radii.md,
        padding: space.md,
        gap: 8,
        borderWidth: 1,
        borderColor: palette.border,
      },
      progressRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
      progressLabel: { ...typography.caption, fontWeight: "600", color: palette.text },
      progressPercent: {
        ...typography.caption,
        fontWeight: "700",
        color: palette.brandNavy,
        minWidth: 44,
        textAlign: "right",
      },
      progressTrack: {
        width: "100%",
        height: 8,
        backgroundColor: palette.border,
        borderRadius: 4,
        overflow: "hidden",
      },
      progressFill: { height: "100%", backgroundColor: palette.brandNavy, borderRadius: 4 },
      progressHint: { ...typography.caption, color: palette.textMuted, fontStyle: "italic" },
      sectionHeading: {
        ...typography.label,
        color: palette.text,
        marginTop: space.xs,
      },
      shareSegment: {
        flexDirection: "row",
        gap: space.sm,
        marginBottom: space.xs,
      },
      shareSegmentBtn: {
        flex: 1,
        minHeight: 72,
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        paddingHorizontal: space.sm,
        paddingVertical: space.sm,
        borderRadius: radii.lg,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.background,
      },
      shareSegmentBtnOn: {
        borderColor: palette.brandNavy,
        backgroundColor: palette.brandSubtle,
      },
      shareSegmentLabel: {
        ...typography.caption,
        fontWeight: "600",
        color: palette.textMuted,
        textAlign: "center",
      },
      shareSegmentLabelOn: { color: palette.brandNavy, fontWeight: "700" },
      sharePanel: {
        gap: space.sm,
        padding: space.md,
        borderRadius: radii.lg,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.surfaceMuted,
      },
      friendChips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
      editVideoBtn: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        paddingVertical: 12,
        borderRadius: radii.md,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.surfaceElevated,
      },
      editVideoBtnText: { ...typography.bodySm, fontWeight: "700", color: palette.brandNavy },
      batchList: { gap: space.md },
      batchCard: {
        gap: space.sm,
        padding: space.sm,
        borderRadius: radii.md,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.surfaceElevated,
      },
      batchHeader: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        minHeight: 64,
      },
      batchDetails: {
        gap: space.sm,
        paddingTop: space.xs,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: palette.border,
      },
      collapsedProgress: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
      },
      batchProgress: { gap: 6, marginTop: space.xs },
      batchDeleteBtn: {
        padding: 8,
        borderRadius: radii.sm,
        alignSelf: "flex-start",
      },
      batchRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
      batchIndex: {
        width: 24,
        textAlign: "center",
        fontWeight: "700",
        color: palette.textMuted,
      },
      batchInput: { flex: 1 },
      emailInput: {
        paddingVertical: 12,
        minHeight: 88,
        lineHeight: 22,
      },
      emailChips: {
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 6,
        marginTop: 8,
      },
      emailChip: {
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: radii.pill,
        backgroundColor: palette.brandSubtle,
        maxWidth: "100%",
      },
      emailChipText: {
        ...typography.caption,
        color: palette.brandNavy,
        fontWeight: "700",
        flexShrink: 1,
      },
      emailPreviewRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        marginTop: space.xs,
      },
      emailPreviewBlock: { gap: space.xs, marginTop: space.xs },
      emailPreviewMessage: {
        ...typography.caption,
        color: palette.textSecondary,
        lineHeight: 18,
      },
      emailPreviewError: { color: palette.dangerText, fontWeight: "600" },
      storageRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: space.sm,
      },
      storageLabel: { ...typography.caption, color: palette.textMuted, flex: 1 },
      storagePct: { ...typography.caption, color: palette.brandNavy, fontWeight: "700" },
      storageTrack: {
        height: 8,
        borderRadius: radii.pill,
        backgroundColor: palette.border,
        overflow: "hidden",
      },
      storageFill: { height: "100%", borderRadius: radii.pill },
    })
  );
}
