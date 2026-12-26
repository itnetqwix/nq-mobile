import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { AppText, ErrorState, Icon, PressableScale, Skeleton, StaggerIn, type IconName } from "../../../components/ui";
import { useCountUp } from "../../../lib/motion/useCountUp";
import { radii, space, typography, useThemeColors } from "../../../theme";
import { WalletAmountEye } from "./WalletAmountEye";

export type WalletBalanceAction = {
  key: string;
  label: string;
  icon: IconName;
  onPress: () => void;
  /** Solid white button; use for the one main action. */
  primary?: boolean;
  testID?: string;
};

export type WalletBalanceRow = { label: string; value: string };

type Props = {
  /** Small caption above the amount, e.g. "Available balance". */
  label: string;
  amount: number;
  formatAmount: (value: number) => string;
  pinSet: boolean;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  /** Short pill under the amount, e.g. "$20.00 pending top-up". */
  footnote?: string;
  /** Label / value pairs under a divider (pending release, pending payout). */
  rows?: WalletBalanceRow[];
  actions?: WalletBalanceAction[];
  /** Stagger position when several cards animate in together. */
  enterIndex?: number;
};

/**
 * The balance card used on both the trainee wallet and the trainer earnings
 * panel: caption, amount (counts up, shrinks to fit, hide/show with PIN),
 * optional pending rows, and up to three quick actions.
 */
export function WalletBalanceCard({
  label,
  amount,
  formatAmount,
  pinSet,
  loading,
  error,
  onRetry,
  footnote,
  rows,
  actions,
  enterIndex = 0,
}: Props) {
  const c = useThemeColors();
  const shown = useCountUp(amount);

  if (error && !loading && amount === 0 && onRetry) {
    return (
      <StaggerIn index={enterIndex} style={[styles.card, styles.errorCard, { backgroundColor: c.surfaceElevated, borderColor: c.border }]}>
        <ErrorState onRetry={onRetry} />
      </StaggerIn>
    );
  }

  return (
    <StaggerIn index={enterIndex} style={[styles.card, { backgroundColor: c.brandHero }]}>
      <View style={[styles.glow, { backgroundColor: c.brandTextOn }]} pointerEvents="none" />

      <View style={styles.captionRow}>
        <Icon name="wallet-outline" size={16} color={c.brandTextOn} style={{ opacity: 0.75 }} />
        <Text style={[styles.caption, { color: c.brandTextOn }]} numberOfLines={1}>
          {label}
        </Text>
      </View>

      {loading ? (
        <Skeleton width={160} height={40} style={{ ...styles.skeleton, backgroundColor: c.brandTextOn }} />
      ) : (
        <WalletAmountEye
          pinSet={pinSet}
          amountText={formatAmount(shown)}
          amountStyle={[styles.amount, { color: c.brandTextOn }]}
          iconColor={c.brandTextOn}
        />
      )}

      {footnote ? (
        <View style={[styles.footnote, { backgroundColor: c.brandHeroTint }]}>
          <Icon name="time-outline" size={14} color={c.brandTextOn} />
          <Text style={[styles.footnoteText, { color: c.brandTextOn }]} numberOfLines={1}>
            {footnote}
          </Text>
        </View>
      ) : null}

      {rows && rows.length > 0 ? (
        <View style={styles.rows}>
          <View style={[styles.divider, { backgroundColor: c.brandTextOn }]} />
          {rows.map((row) => (
            <View key={row.label} style={styles.row}>
              <Text style={[styles.rowLabel, { color: c.brandTextOn }]} numberOfLines={1}>
                {row.label}
              </Text>
              <Text style={[styles.rowValue, { color: c.brandTextOn }]} numberOfLines={1}>
                {row.value}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {actions && actions.length > 0 ? (
        <View style={styles.actions}>
          {actions.map((action) => (
            <PressableScale
              key={action.key}
              onPress={action.onPress}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              testID={action.testID}
              style={[
                styles.action,
                { backgroundColor: action.primary ? c.brandTextOn : c.brandHeroTint },
              ]}
            >
              <Icon name={action.icon} size={20} color={action.primary ? c.brandNavy : c.brandTextOn} />
              <AppText
                variant="captionStrong"
                numberOfLines={2}
                style={{ color: action.primary ? c.brandNavy : c.brandTextOn, textAlign: "center" }}
              >
                {action.label}
              </AppText>
            </PressableScale>
          ))}
        </View>
      ) : null}
    </StaggerIn>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.xl,
    padding: space.lg,
    gap: space.sm,
    overflow: "hidden",
    marginBottom: space.lg,
  },
  errorCard: { borderWidth: StyleSheet.hairlineWidth },
  glow: {
    position: "absolute",
    top: -60,
    right: -40,
    width: 160,
    height: 160,
    borderRadius: 80,
    opacity: 0.08,
  },
  captionRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  caption: { ...typography.bodyMd, opacity: 0.8, flexShrink: 1 },
  amount: { ...typography.amountHero },
  skeleton: { opacity: 0.2, borderRadius: 8, marginTop: 4 },
  footnote: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    paddingHorizontal: space.smd,
    paddingVertical: 4,
    borderRadius: radii.pill,
    maxWidth: "100%",
  },
  footnoteText: { ...typography.captionStrong, flexShrink: 1 },
  rows: { gap: space.sm, marginTop: space.xs },
  divider: { height: StyleSheet.hairlineWidth, opacity: 0.25 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space.sm },
  rowLabel: { ...typography.bodySm, opacity: 0.85, flexShrink: 1 },
  rowValue: { ...typography.amountSm, flexShrink: 0 },
  actions: { flexDirection: "row", gap: space.sm, marginTop: space.md },
  action: {
    flex: 1,
    alignItems: "center",
    gap: 6,
    paddingVertical: space.smd,
    borderRadius: radii.lg,
  },
});
