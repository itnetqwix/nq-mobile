import React from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Avatar, OnlinePulseBorder } from "../../../../components/ui";
import { getS3ImageUrl } from "../../../../lib/imageUtils";
import { radii, typography, useTheme, useThemeColors, themedShadow, useThemedStyles } from "../../../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { HomeUserAvatar } from "../home/HomeUserAvatar";
import { Icon } from "@/components/ui";

export const PERSON_TILE_WIDTH = 84;
export const PERSON_TILE_AVATAR = 36;
export const PERSON_TILE_HEIGHT = 118;

type Props = {
  name: string;
  avatar?: string;
  onPress: () => void;
  badge?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  useHomeAvatar?: boolean;
  onlineStatus?: "online" | "offline";
  /** @deprecated Kept for call-site compat; online chrome is always thicker border only. */
  showLiveIllumination?: boolean;
  /** Average rating (stars). Shown under the name when set. */
  rating?: number | null;
  reviewCount?: number;
  /** Top most-liked (avg + review volume) — shows a compact badge. */
  mostLiked?: boolean;
};

/** Compact person tile — shared by expert / friend strips. */
export function DashboardPersonTile({
  name,
  avatar,
  onPress,
  badge,
  style,
  useHomeAvatar = false,
  onlineStatus,
  rating,
  reviewCount,
  mostLiked = false,
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();
  const avatarUri = avatar ? getS3ImageUrl(avatar) : undefined;
  const isLive = onlineStatus === "online";
  const showRating = rating != null && Number.isFinite(rating) && rating > 0;

  const avatarBlock = (
    <View style={[styles.avatarWrap, isLive && !useHomeAvatar && styles.avatarWrapOnline]}>
      {useHomeAvatar ? (
        <HomeUserAvatar
          uri={avatar}
          name={name}
          size={PERSON_TILE_AVATAR}
          onlineStatus={onlineStatus}
        />
      ) : (
        <Avatar uri={avatarUri} name={name} size="sm" />
      )}
      {badge}
      {isLive && !useHomeAvatar ? <View style={styles.onlineDot} /> : null}
    </View>
  );

  const tileContent = (
    <View style={styles.content}>
      {avatarBlock}
      <View style={{ height: 4 }} />
      <Text style={styles.name} numberOfLines={2}>
        {name}
      </Text>
      {showRating ? (
        <View style={styles.ratingRow}>
          <Icon name="star" size={11} color={c.warning} />
          <Text style={styles.ratingText}>{rating!.toFixed(1)}</Text>
          {reviewCount != null && reviewCount > 0 ? (
            <Text style={styles.reviewText}>({reviewCount})</Text>
          ) : null}
        </View>
      ) : null}
      {mostLiked ? (
        <View style={styles.mostLikedRow}>
          <Icon name="heart" size={10} color={c.danger} />
          <Text style={styles.mostLikedText}>{t("traineeDiscover.mostLiked")}</Text>
        </View>
      ) : null}
    </View>
  );

  const mainTile = (
    <View style={[styles.tile, isLive && styles.tileLive, style]}>
      {tileContent}
    </View>
  );

  return (
    <Pressable
      style={({ pressed }) => [pressed && styles.tilePressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={
        isLive
          ? `${name}, ${t("traineeDiscover.liveNow")}${showRating ? `, ${rating!.toFixed(1)}` : ""}`
          : showRating
            ? `${name}, ${rating!.toFixed(1)}`
            : name
      }
    >
      {isLive ? (
        <OnlinePulseBorder
          active
          borderRadius={radii.lg}
          style={{ height: PERSON_TILE_HEIGHT }}
          innerStyle={{ height: "100%" }}
        >
          {mainTile}
        </OnlinePulseBorder>
      ) : (
        mainTile
      )}
    </Pressable>
  );
}

function useStyles() {
  const { scheme } = useTheme();
  const isDark = scheme === "dark";
  return useThemedStyles((palette) =>
    StyleSheet.create({
      tile: {
        width: PERSON_TILE_WIDTH,
        height: PERSON_TILE_HEIGHT,
        alignItems: "center",
        paddingHorizontal: 6,
        paddingTop: 6,
        paddingBottom: 6,
        borderRadius: 12,
        backgroundColor: palette.surfaceElevated,
        borderWidth: 1,
        borderColor: palette.borderSubtle,
        ...themedShadow("sm", isDark),
      },
      tileLive: {
        borderWidth: 0,
        // Keep surface — outer OnlinePulseBorder is the green chrome only.
        backgroundColor: palette.surfaceElevated,
        height: "100%",
      },
      content: {
        alignItems: "center",
        justifyContent: "center",
        flex: 1,
        width: "100%",
      },
      tilePressed: {
        opacity: 0.88,
        transform: [{ scale: 0.97 }],
      },
      avatarWrap: {
        position: "relative",
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 2,
        borderColor: "transparent",
        borderRadius: PERSON_TILE_AVATAR / 2 + 4,
        padding: 1,
      },
      avatarWrapOnline: {
        borderColor: palette.success,
      },
      onlineDot: {
        position: "absolute",
        right: 0,
        bottom: 0,
        width: 9,
        height: 9,
        borderRadius: 5,
        backgroundColor: palette.success,
        borderWidth: 1.5,
        borderColor: palette.surfaceElevated,
      },
      name: {
        ...typography.caption,
        color: palette.text,
        fontWeight: "700",
        textAlign: "center",
        minHeight: 24,
        fontSize: 11,
        lineHeight: 13,
        paddingHorizontal: 1,
      },
      ratingRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 3,
        marginTop: 2,
      },
      ratingText: {
        ...typography.caption,
        color: palette.text,
        fontWeight: "700",
        fontSize: 11,
      },
      reviewText: {
        ...typography.caption,
        color: palette.textMuted,
        fontSize: 10,
        fontWeight: "600",
      },
      mostLikedRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 3,
        marginTop: 3,
      },
      mostLikedText: {
        fontSize: 10,
        fontWeight: "700",
        color: palette.danger,
      },
    })
  );
}
