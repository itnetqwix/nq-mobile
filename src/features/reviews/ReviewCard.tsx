import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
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
  /** Small status chip shown beside the date (e.g. “Needs reply”). */
  badge?: React.ReactNode;
  /** Reply thread / actions rendered under the review text. */
  children?: React.ReactNode;
  /** Shows a "Report" link (App Store 1.2: users can report objectionable content). */
  onReport?: () => void;
};

/** One review: initials avatar, name + date, stars, title and body. */
export function ReviewCard({ name, rating, title, remarks, updatedAt, badge, children, onReport }: Props) {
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
          <View style={styles.whenRow}>
            {when ? <Text style={styles.when}>{when}</Text> : null}
            {badge}
          </View>
        </View>
        <View style={styles.ratingCol}>
          <StarRatingDisplay value={rating} size={13} />
        </View>
      </View>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      {remarks ? <Text style={styles.body}>{remarks}</Text> : null}
      {!title && !remarks ? (
        <Text style={styles.muted}>
          {t("trainerDashboard.reviewStarsOnly", { defaultValue: "Rated the session: no written comment." })}
        </Text>
      ) : null}
      {children}
      {onReport ? (
        <Pressable
          onPress={onReport}
          accessibilityRole="button"
          accessibilityLabel={t("safety.reportReview", { defaultValue: "Report this review" })}
          hitSlop={10}
          style={styles.reportLink}
        >
          <Text style={styles.reportText}>{t("safety.report", { defaultValue: "Report" })}</Text>
        </Pressable>
      ) : null}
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
        width: space.xl + space.sm,
        height: space.xl + space.sm,
        borderRadius: radii.pill,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: p.brandSubtle,
      },
      avatarText: { ...typography.labelStrong, color: p.brandNavy },
      who: { flex: 1, gap: space.xxs },
      whenRow: { flexDirection: "row", alignItems: "center", gap: space.xs, flexWrap: "wrap" },
      name: { ...typography.labelStrong, color: p.text },
      when: { ...typography.caption, color: p.textMuted },
      ratingCol: { alignItems: "flex-end" },
      title: { ...typography.labelStrong, color: p.text, marginTop: space.xs },
      body: { ...typography.bodyMd, color: p.textSecondary },
      muted: { ...typography.caption, color: p.textMuted, fontStyle: "italic" },
      reportLink: { alignSelf: "flex-end", paddingVertical: space.xxs },
      reportText: { ...typography.caption, color: p.textMuted, textDecorationLine: "underline" },
    })
  );
}
