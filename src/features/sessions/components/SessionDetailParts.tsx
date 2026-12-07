/**
 * Shared building blocks for the session sheet and the full booking details
 * page: who and when, label/value cards, and a list of secondary actions.
 */

import React from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { AppText, Avatar, Card, Divider, Icon, ListRow, type IconName } from "../../../components/ui";
import { space, useThemeColors } from "../../../theme";

/** The one thing people open this for: who it's with and when it is. */
export function SessionHero({
  name,
  role,
  photo,
  date,
  time,
  timezoneLine,
}: {
  name: string;
  role: string;
  photo?: string | null;
  date: string;
  /** Time, with duration when known. */
  time?: string;
  timezoneLine?: string | null;
}) {
  const c = useThemeColors();

  return (
    <Card variant="outlined" style={styles.hero}>
      <View style={styles.party}>
        <Avatar uri={photo} name={name} size="lg" />
        <View style={styles.fill}>
          <AppText variant="titleSm" numberOfLines={1}>
            {name}
          </AppText>
          <AppText variant="bodySm" tone="muted">
            {role}
          </AppText>
        </View>
      </View>
      <Divider />
      <View style={styles.when}>
        <Icon name="calendar-outline" size={22} color={c.brandAccent} />
        <View style={styles.fill}>
          <AppText variant="titleSm">{date}</AppText>
          {time ? <AppText variant="bodyMd">{time}</AppText> : null}
          {timezoneLine ? (
            <AppText variant="caption" tone="muted">
              {timezoneLine}
            </AppText>
          ) : null}
        </View>
      </View>
    </Card>
  );
}

export function DetailSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <AppText variant="titleSm" accessibilityRole="header">
        {title}
      </AppText>
      <Card variant="outlined" style={styles.card}>
        {children}
      </Card>
    </View>
  );
}

/** Label on the left, value on the right; long values wrap. */
export function DetailLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.line} accessible accessibilityLabel={`${label}: ${value}`}>
      <AppText variant="bodySm" tone="muted" style={styles.lineLabel}>
        {label}
      </AppText>
      <AppText variant="bodyMd" style={styles.lineValue}>
        {value}
      </AppText>
    </View>
  );
}

export type SessionAction = {
  key: string;
  icon: IconName;
  label: string;
  onPress: () => void;
  destructive?: boolean;
  busy?: boolean;
  disabled?: boolean;
};

/** Secondary actions as one grouped list, so only the main action is a button. */
export function ActionList({ actions }: { actions: SessionAction[] }) {
  const c = useThemeColors();
  if (!actions.length) return null;

  return (
    <Card variant="outlined" padding={0} style={styles.actionCard}>
      {actions.map((action, i) => (
        <View key={action.key} style={action.disabled ? styles.disabled : undefined}>
          {i > 0 ? <Divider /> : null}
          <ListRow
            density="compact"
            icon={action.icon}
            title={action.label}
            destructive={action.destructive}
            onPress={() => {
              if (!action.disabled && !action.busy) action.onPress();
            }}
            rightAdornment={action.busy ? <ActivityIndicator color={c.brandAccent} /> : undefined}
          />
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  hero: { marginHorizontal: space.lg, gap: space.smd },
  party: { flexDirection: "row", alignItems: "center", gap: space.smd },
  when: { flexDirection: "row", gap: space.smd },
  section: { marginHorizontal: space.lg, marginTop: space.lg, gap: space.sm },
  card: { gap: space.smd },
  line: { flexDirection: "row", alignItems: "flex-start", gap: space.smd },
  lineLabel: { flexShrink: 0, maxWidth: "45%" },
  lineValue: { flex: 1, textAlign: "right" },
  actionCard: { marginHorizontal: space.lg, marginTop: space.lg, overflow: "hidden" },
  disabled: { opacity: 0.5 },
});
