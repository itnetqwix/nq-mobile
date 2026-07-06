import React from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Avatar, OnlinePulseBorder } from "../../../../components/ui";
import { getS3ImageUrl } from "../../../../lib/imageUtils";
import { radii, space, typography, useThemedStyles } from "../../../../theme";
import { useAppTranslation } from "../../../../i18n/useAppTranslation";
import { HomeUserAvatar } from "../home/HomeUserAvatar";

export const PERSON_TILE_WIDTH = 108;
export const PERSON_TILE_AVATAR = 44;

type Props = {
  name: string;
  avatar?: string;
  onPress: () => void;
  badge?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  useHomeAvatar?: boolean;
  onlineStatus?: "online" | "offline";
  /** When true and online, shows a pulsing green ring + "Live" pill. */
  showLiveIllumination?: boolean;
};

/** Compact white person tile — shared by favorite coaches & friends strips. */
export function DashboardPersonTile({
  name,
  avatar,
  onPress,
  badge,
  style,
  useHomeAvatar = false,
  onlineStatus,
  showLiveIllumination = false,
}: Props) {
  const { t } = useAppTranslation();
  const styles = useStyles();
  const avatarUri = avatar ? getS3ImageUrl(avatar) : undefined;
  const isLive = onlineStatus === "online";
  const showOnlineRing = isLive;
  const pulseLive = showLiveIllumination && isLive;

  const avatarBlock = (
    <View style={[styles.avatarWrap, showOnlineRing && !pulseLive && styles.avatarWrapOnline]}>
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
      {showOnlineRing && !useHomeAvatar ? <View style={styles.onlineDot} /> : null}
    </View>
  );

  const tileContent = (
    <View style={styles.content}>
      {avatarBlock}
      <Text style={styles.name} numberOfLines={2}>
        {name}
      </Text>
      <View style={[styles.livePill, !isLive && { backgroundColor: "transparent" }]}>
        <View style={[styles.liveDot, !isLive && { backgroundColor: "transparent" }]} />
        <Text style={[styles.liveText, !isLive && { color: "transparent" }]}>{t("traineeDiscover.liveNow")}</Text>
      </View>
    </View>
  );

  const mainTile = (
    <View
      style={[
        styles.tile,
        isLive && { backgroundColor: "transparent", borderWidth: 0, shadowOpacity: 0, elevation: 0, height: "100%" },
        style,
      ]}
    >
      {tileContent}
    </View>
  );

  return (
    <Pressable
      style={({ pressed }) => [
        pressed && styles.tilePressed,
      ]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={isLive ? `${name}, ${t("traineeDiscover.liveNow")}` : name}
    >
      {isLive ? (
        <OnlinePulseBorder active borderRadius={radii.lg} style={{ height: 140 }}>
          {mainTile}
        </OnlinePulseBorder>
      ) : (
        mainTile
      )}
    </Pressable>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      tile: {
        width: PERSON_TILE_WIDTH,
        height: 140,
        alignItems: "center",
        paddingHorizontal: space.sm,
        paddingTop: 12,
        paddingBottom: 12,
        borderRadius: radii.lg,
        backgroundColor: palette.surfaceElevated,
        borderWidth: 1,
        borderColor: palette.border,
        shadowColor: "#111827",
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
        elevation: 2,
      },
      content: {
        alignItems: "center",
        gap: 8,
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
        padding: 2,
      },
      avatarWrapOnline: {
        borderColor: "#4CAF50",
      },
      onlineDot: {
        position: "absolute",
        right: 0,
        bottom: 0,
        width: 10,
        height: 10,
        borderRadius: 5,
        backgroundColor: "#4CAF50",
        borderWidth: 1.5,
        borderColor: palette.surfaceElevated,
      },
      tileLive: {
        borderColor: "#86efac",
        backgroundColor: palette.surfaceElevated,
      },
      name: {
        ...typography.caption,
        color: palette.text,
        fontWeight: "700",
        textAlign: "center",
        minHeight: 28,
        lineHeight: 15,
        paddingHorizontal: 2,
      },
      livePill: {
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: radii.pill,
        backgroundColor: "#DCFCE7",
      },
      liveDot: {
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: "#16A34A",
      },
      liveText: {
        fontSize: 10,
        fontWeight: "800",
        color: "#15803D",
        letterSpacing: 0.2,
      },
    })
  );
}
