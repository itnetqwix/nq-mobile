import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import * as VideoThumbnails from "expo-video-thumbnails";
import React, { useCallback, useMemo, useState } from "react";
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { apiClient } from "../../../../api/client";
import { Button, Card, FormField } from "../../../../components/ui";
import { API_ROUTES } from "../../../../config/apiRoutes";
import { getApiErrorMessage } from "../../../../lib/http/getApiErrorMessage";
import { getS3ImageUrl } from "../../../../lib/imageUtils";
import { brandImages } from "@/constants/images";
import { putFileToPresignedUrl } from "../../../../lib/presignedPut";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { fetchStorageInfo, putProfile } from "../../../home/api/homeApi";

export type FeaturedMediaItem = {
  title: string;
  description: string;
  type: string;
  url: string;
  thumbnail: string;
};

type Props = {
  user: Record<string, unknown> | null | undefined;
  onUpdated: () => Promise<void>;
};

function fileKeyFromPresignedUrl(url: string): string {
  return url.split("?")[0].split("/").pop() || "";
}

export function FeaturedMediaSection({ user, onUpdated }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const extra = (user?.extraInfo as Record<string, unknown> | undefined) ?? {};
  const initialMedia = useMemo(
    () => (Array.isArray(extra.media) ? (extra.media as FeaturedMediaItem[]) : []),
    [extra.media]
  );

  const [mediaList, setMediaList] = useState<FeaturedMediaItem[]>(initialMedia);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [mediaType, setMediaType] = useState<"image" | "video">("image");
  const [localUri, setLocalUri] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState("image/jpeg");
  const [fileName, setFileName] = useState("");
  const [uploading, setUploading] = useState(false);
  const [removingIndex, setRemovingIndex] = useState<number | null>(null);

  React.useEffect(() => {
    setMediaList(initialMedia);
  }, [initialMedia]);

  const persistMedia = useCallback(
    async (nextList: FeaturedMediaItem[]) => {
      const existingExtra = (user?.extraInfo as Record<string, unknown>) ?? {};
      await putProfile("Trainer", {
        extraInfo: {
          ...existingExtra,
          media: nextList,
        },
      });
      setMediaList(nextList);
      await onUpdated();
    },
    [onUpdated, user?.extraInfo]
  );

  const pickMedia = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      Alert.alert(
        t("profile.permissionTitle"),
        t("profile.permissionLibrary")
      );
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: mediaType === "video" ? ["videos"] : ["images"],
      quality: 0.85,
    });
    if (result.canceled || !result.assets?.[0]?.uri) return;
    const asset = result.assets[0];
    setLocalUri(asset.uri);
    setMimeType(asset.mimeType ?? (mediaType === "video" ? "video/mp4" : "image/jpeg"));
    setFileName(asset.fileName ?? `${mediaType}-${Date.now()}`);
  };

  const uploadMedia = async () => {
    if (!title.trim() || !description.trim() || !localUri) {
      Alert.alert(
        t("profile.featuredMediaMissingTitle", { defaultValue: "Missing details" }),
        t("profile.featuredMediaMissingBody", {
          defaultValue: "Enter a title, description, and select a file.",
        })
      );
      return;
    }

    setUploading(true);
    try {
      try {
        const storage = await fetchStorageInfo();
        const max = Number(
          storage?.entitlements?.maxPortfolioMedia ??
            (storage as { maxPortfolioMedia?: number })?.maxPortfolioMedia ??
            3
        );
        if (Number.isFinite(max) && mediaList.length >= max) {
          Alert.alert(
            t("profile.featuredMediaLimitTitle", {
              defaultValue: "Plan limit reached",
            }),
            t("profile.featuredMediaLimitBody", {
              defaultValue: `Your locker plan allows up to ${max} portfolio items. Upgrade to add more.`,
              count: max,
            })
          );
          return;
        }
      } catch {
        /* server still enforces */
      }
      const signRes = await apiClient.post(API_ROUTES.common.featuredContentUploadUrl, {
        filename: fileName,
        fileType: mimeType,
        thumbnail: mediaType === "video" ? "image/jpeg" : mimeType,
        title: title.trim(),
      });
      const uploadInfo = signRes.data?.data ?? signRes.data;
      const presignedUrl: string | undefined = uploadInfo?.url;
      if (!presignedUrl) throw new Error("Server did not return an upload URL.");

      await putFileToPresignedUrl(presignedUrl, localUri, mimeType);

      const fileKey = fileKeyFromPresignedUrl(presignedUrl);
      let thumbKey = fileKey;

      if (mediaType === "video" && uploadInfo?.thumbnailURL) {
        try {
          const thumb = await VideoThumbnails.getThumbnailAsync(localUri, { time: 1000 });
          await putFileToPresignedUrl(
            uploadInfo.thumbnailURL,
            thumb.uri,
            "image/jpeg"
          );
          thumbKey = fileKeyFromPresignedUrl(uploadInfo.thumbnailURL);
        } catch {
          /* ponytail: skip thumbnail if generation fails — video still uploads */
        }
      }

      const newItem: FeaturedMediaItem = {
        title: title.trim(),
        description: description.trim(),
        type: mediaType,
        url: fileKey,
        thumbnail: thumbKey,
      };

      await persistMedia([...mediaList, newItem]);
      setTitle("");
      setDescription("");
      setLocalUri(null);
      setFileName("");
      Alert.alert(
        t("profile.featuredMediaUploadedTitle", { defaultValue: "Uploaded" }),
        t("profile.featuredMediaUploadedBody", {
          defaultValue: "Featured content was added to your profile.",
        })
      );
    } catch (e) {
      Alert.alert(t("common.error"), getApiErrorMessage(e, t("profile.uploadFailedBody")));
    } finally {
      setUploading(false);
    }
  };

  const removeMedia = async (index: number) => {
    Alert.alert(
      t("profile.featuredMediaRemoveTitle", { defaultValue: "Remove media?" }),
      t("profile.featuredMediaRemoveBody", {
        defaultValue: "This will remove the item from your public profile.",
      }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.remove", { defaultValue: "Remove" }),
          style: "destructive",
          onPress: () => {
            void (async () => {
              setRemovingIndex(index);
              try {
                await persistMedia(mediaList.filter((_, i) => i !== index));
              } catch (e) {
                Alert.alert(t("common.error"), getApiErrorMessage(e));
              } finally {
                setRemovingIndex(null);
              }
            })();
          },
        },
      ]
    );
  };

  return (
    <>
      <Card variant="outlined" padding="md" style={styles.card}>
        <Text style={[styles.hint, { color: c.textMuted }]}>
          {t("profile.featuredMediaHint", {
            defaultValue:
              "These videos and images appear on your public Expert profile for Enthusiasts to view before booking.",
          })}
        </Text>
        {mediaList.length === 0 ? (
          <View style={[styles.empty, { borderColor: c.border }]}>
            <Text style={[styles.emptyText, { color: c.textMuted }]}>
              {t("profile.featuredMediaEmpty", {
                defaultValue: "No featured media uploaded yet.",
              })}
            </Text>
          </View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.gallery}>
            {mediaList.map((item, idx) => {
              const thumbUri = getS3ImageUrl(
                item.type === "video" ? item.thumbnail : item.url
              );
              const isVideo = item.type === "video";
              return (
                <View key={`${item.url}-${idx}`} style={[styles.tile, { borderColor: c.border }]}>
                  {thumbUri ? (
                    <Image source={{ uri: thumbUri }} style={styles.tileImage} />
                  ) : isVideo ? (
                    <Image source={brandImages.defaultVideoThumb} style={styles.tileImage} />
                  ) : (
                    <View style={[styles.tileImage, styles.tilePlaceholder, { backgroundColor: c.surfaceMuted }]}>
                      <Ionicons name="image-outline" size={28} color={c.textMuted} />
                    </View>
                  )}
                  <View style={styles.tileMeta}>
                    <Text style={[styles.tileTitle, { color: c.text }]} numberOfLines={1}>
                      {item.title}
                    </Text>
                    <Text style={[styles.tileDesc, { color: c.textMuted }]} numberOfLines={2}>
                      {item.description}
                    </Text>
                  </View>
                  <Pressable
                    style={styles.removeBtn}
                    onPress={() => void removeMedia(idx)}
                    disabled={removingIndex === idx}
                    accessibilityRole="button"
                    accessibilityLabel={t("common.remove", { defaultValue: "Remove" })}
                  >
                    <Ionicons name="trash-outline" size={16} color="#fff" />
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        )}
      </Card>

      <Card variant="outlined" padding="md" style={styles.card}>
        <Text style={[styles.uploadTitle, { color: c.text }]}>
          {t("profile.featuredMediaUploadTitle", { defaultValue: "Upload featured content" })}
        </Text>
        <View style={styles.typeRow}>
          {(["image", "video"] as const).map((kind) => {
            const selected = mediaType === kind;
            return (
              <Pressable
                key={kind}
                onPress={() => {
                  setMediaType(kind);
                  setLocalUri(null);
                }}
                style={[
                  styles.typeChip,
                  {
                    borderColor: selected ? c.brandAccent : c.border,
                    backgroundColor: selected ? c.brandAccentSubtle : c.surface,
                  },
                ]}
              >
                <Text
                  style={{
                    ...typography.label,
                    color: selected ? c.brandAccent : c.textSecondary,
                  }}
                >
                  {kind === "image"
                    ? t("profile.featuredMediaTypeImage", { defaultValue: "Image" })
                    : t("profile.featuredMediaTypeVideo", { defaultValue: "Video" })}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <FormField
          label={t("profile.featuredMediaTitleLabel", { defaultValue: "Title" })}
          value={title}
          onChangeText={setTitle}
          placeholder={t("profile.featuredMediaTitlePlaceholder", {
            defaultValue: "e.g. Putting tips",
          })}
        />
        <FormField
          label={t("profile.featuredMediaDescLabel", { defaultValue: "Description" })}
          value={description}
          onChangeText={setDescription}
          placeholder={t("profile.featuredMediaDescPlaceholder", {
            defaultValue: "Brief context for this clip or image",
          })}
          multiline
        />
        <Button
          label={
            localUri
              ? t("profile.featuredMediaFileSelected", { defaultValue: "Change file" })
              : t("profile.featuredMediaPickFile", { defaultValue: "Select file" })
          }
          variant="secondary"
          leftIcon="cloud-upload-outline"
          onPress={() => void pickMedia()}
          style={{ marginTop: space.sm }}
        />
        {localUri ? (
          <Text style={[styles.fileHint, { color: c.textMuted }]} numberOfLines={1}>
            {fileName}
          </Text>
        ) : null}
        <Button
          label={t("profile.featuredMediaUploadCta", { defaultValue: "Add to gallery" })}
          loading={uploading}
          disabled={uploading || !localUri}
          onPress={() => void uploadMedia()}
          style={{ marginTop: space.md }}
        />
      </Card>
    </>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      card: { marginBottom: space.sm },
      hint: { ...typography.bodySm, lineHeight: 20, marginBottom: space.sm },
      empty: {
        borderWidth: 1,
        borderStyle: "dashed",
        borderRadius: radii.md,
        padding: space.lg,
        alignItems: "center",
      },
      emptyText: { ...typography.bodySm, fontStyle: "italic" },
      gallery: { gap: space.sm, paddingVertical: space.xs },
      tile: {
        width: 160,
        borderRadius: radii.md,
        borderWidth: 1,
        overflow: "hidden",
        backgroundColor: palette.surfaceElevated,
      },
      tileImage: { width: "100%", height: 110 },
      tilePlaceholder: { alignItems: "center", justifyContent: "center" },
      tileMeta: { padding: space.sm },
      tileTitle: { ...typography.label, fontWeight: "700" },
      tileDesc: { ...typography.caption, marginTop: 2 },
      removeBtn: {
        position: "absolute",
        top: 8,
        right: 8,
        width: 30,
        height: 30,
        borderRadius: 15,
        backgroundColor: palette.danger,
        alignItems: "center",
        justifyContent: "center",
      },
      uploadTitle: { ...typography.subtitle, fontWeight: "700", marginBottom: space.sm },
      typeRow: { flexDirection: "row", gap: space.sm, marginBottom: space.sm },
      typeChip: {
        paddingVertical: 8,
        paddingHorizontal: 14,
        borderRadius: radii.pill,
        borderWidth: 1,
      },
      fileHint: { ...typography.caption, marginTop: space.xs },
    })
  );
}
