import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, typography, useThemedStyles } from "../../theme";
import { StarRatingDisplay } from "./StarRatingDisplay";
import { initialsOf, relativeDate } from "./ratingUtils";

type Props = {
  name: string;
  rating: number;
  title?: string;
  remarks?: string;
  updatedAt?: string;
  /** Reply thread / actions rendered under the review text. */
  children?: React.ReactNode;
};

/** One review: initials avatar, name + date, stars, title and body. */
export function ReviewCard({ name, rating, title, remarks, updatedAt, children }: Props) {
  const { t } = useAppTranslation();
  const styles = useStyles();
  const when = relativeDate(updatedAt);
  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initialsOf(name)}</Text>
        </View>
        <View style={styles.who}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          {when ? <Text style={styles.when}>{when}</Text> : null}
        </View>
        <View style={styles.ratingCol}>
          <StarRatingDisplay value={rating} size={13} />
        </View>
      </View>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      {remarks ? <Text style={styles.body}>{remarks}</Text> : null}
      {!title && !remarks ? (
        <Text style={styles.muted}>
          {t("trainerDashboard.reviewStarsOnly", { defaultValue: "Rated the session — no written comment." })}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

function useStyles() {
  return useThemedStyles((p) =>
    StyleSheet.create({
      card: {
        padding: space.md,
        borderRadius: radii.lg,
        backgroundColor: p.surfaceElevated,
        borderWidth: 1,
        borderColor: p.borderSubtle,
        gap: space.xs,
      },
      top: { flexDirection: "row", alignItems: "center", gap: space.sm },
      avatar: {
        width: 38,
        height: 38,
        borderRadius: 19,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: p.brandSubtle,
      },
      avatarText: { fontSize: 14, fontWeight: "800", color: p.brandNavy },
      who: { flex: 1 },
      name: { ...typography.label, color: p.text, fontWeight: "700" },
      when: { ...typography.caption, color: p.textMuted },
      ratingCol: { alignItems: "flex-end" },
      title: { ...typography.label, color: p.text, fontWeight: "700", marginTop: space.xs },
      body: { ...typography.bodySm, color: p.textSecondary, lineHeight: 21 },
      muted: { ...typography.caption, color: p.textMuted, fontStyle: "italic" },
    })
  );
}
