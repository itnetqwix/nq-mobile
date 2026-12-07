/**
 * Shared building blocks for the pause and delete screens, so both read the
 * same way: hero → what happens → choices → one pinned action.
 */

import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { AppText, Button, Card, FormField, Icon, IconTile, type IconName } from "../../../components/ui";
import { haptics } from "../../../lib/haptics";
import { layout, radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";

export type LifecycleChannel = "email" | "sms";

type Tone = "blue" | "red";

export function LifecycleHero({
  icon,
  tone = "blue",
  title,
  body,
}: {
  icon: IconName;
  tone?: Tone;
  title: string;
  body: string;
}) {
  const c = useThemeColors();

  return (
    <View style={heroStyles.wrap}>
      <IconTile
        name={icon}
        size="xl"
        fg={tone === "red" ? c.danger : c.brandAccent}
        bg={tone === "red" ? c.dangerSubtle : c.brandAccentSubtle}
      />
      <AppText variant="titleLg" accessibilityRole="header" style={heroStyles.center}>
        {title}
      </AppText>
      <AppText variant="bodyMd" tone="muted" style={heroStyles.center}>
        {body}
      </AppText>
    </View>
  );
}

const heroStyles = StyleSheet.create({
  wrap: { alignItems: "center", gap: space.sm, paddingVertical: space.sm },
  center: { textAlign: "center" },
});

export function LifecycleSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      <AppText variant="titleSm" accessibilityRole="header">
        {title}
      </AppText>
      {children}
    </View>
  );
}

export type LifecycleFact = { icon: IconName; title: string; body: string };

/** Plain list of consequences: icon, headline, one line of detail. */
export function FactList({ facts }: { facts: LifecycleFact[] }) {
  return (
    <Card variant="outlined" style={{ gap: space.md }}>
      {facts.map((fact) => (
        <View key={fact.title} style={factStyles.row}>
          <IconTile name={fact.icon} size="row" />
          <View style={factStyles.text}>
            <AppText variant="bodyMdStrong">{fact.title}</AppText>
            <AppText variant="bodySm" tone="muted">
              {fact.body}
            </AppText>
          </View>
        </View>
      ))}
    </Card>
  );
}

const factStyles = StyleSheet.create({
  row: { flexDirection: "row", gap: space.smd },
  text: { flex: 1, minWidth: 0, gap: 2 },
});

/** Dated steps joined by a rail. The last step is the irreversible one. */
export function Timeline({ steps }: { steps: { when: string; body: string }[] }) {
  const c = useThemeColors();
  const styles = useThemedStyles((p) =>
    StyleSheet.create({
      row: { flexDirection: "row", gap: space.smd },
      rail: { width: 12, alignItems: "center" },
      dot: {
        width: 12,
        height: 12,
        borderRadius: radii.pill,
        borderWidth: 2,
        borderColor: p.danger,
        marginTop: 4,
      },
      line: { flex: 1, width: 2, backgroundColor: p.border, marginVertical: 2 },
      text: { flex: 1, minWidth: 0, gap: 2, paddingBottom: space.md },
    })
  );

  return (
    <Card variant="outlined" style={{ paddingBottom: 0 }}>
      {steps.map((step, i) => {
        const last = i === steps.length - 1;

        return (
          <View key={step.when} style={styles.row}>
            <View style={styles.rail}>
              <View style={[styles.dot, last && { backgroundColor: c.danger }]} />
              {last ? null : <View style={styles.line} />}
            </View>
            <View style={styles.text}>
              <AppText variant="bodyMdStrong">{step.when}</AppText>
              <AppText variant="bodySm" tone="muted">
                {step.body}
              </AppText>
            </View>
          </View>
        );
      })}
    </Card>
  );
}

/** Email / SMS radio rows showing where the code will go. */
export function ChannelPicker({
  value,
  onChange,
  email,
  phone,
}: {
  value: LifecycleChannel;
  onChange: (channel: LifecycleChannel) => void;
  email?: string;
  phone?: string;
}) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useThemedStyles((p) =>
    StyleSheet.create({
      row: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.smd,
        minHeight: layout.minTapTarget,
        padding: space.smd,
        borderRadius: radii.md,
        borderWidth: 1,
        borderColor: p.border,
        backgroundColor: p.surfaceElevated,
      },
      active: { borderColor: p.brandAccent, backgroundColor: p.brandAccentSubtle },
      text: { flex: 1, minWidth: 0 },
    })
  );
  const options = [
    { id: "email" as const, label: t("accountLifecycle.email"), target: email, icon: "mail-outline" as const },
    { id: "sms" as const, label: t("accountLifecycle.sms"), target: phone, icon: "chatbubble-outline" as const },
  ];

  return (
    <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
      {options.map((option) => {
        const active = value === option.id;
        // SMS needs a phone on file; the server rejects it otherwise.
        const disabled = option.id === "sms" && !phone;

        return (
          <Pressable
            key={option.id}
            style={[styles.row, active && styles.active, disabled && { opacity: 0.5 }]}
            disabled={disabled}
            onPress={() => {
              haptics.select();
              onChange(option.id);
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: active, disabled }}
          >
            <Icon name={option.icon} size={20} color={active ? c.brandAccent : c.textMuted} />
            <View style={styles.text}>
              <AppText variant="bodyMdStrong">{option.label}</AppText>
              <AppText variant="caption" tone="muted" numberOfLines={1}>
                {disabled ? t("accountLifecycle.noPhone") : option.target}
              </AppText>
            </View>
            <Icon
              name={active ? "radio-button-on" : "ellipse-outline"}
              size={20}
              color={active ? c.brandAccent : c.textMuted}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

export function CodeField({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (code: string) => void;
  error?: string;
}) {
  const { t } = useAppTranslation();

  return (
    <FormField
      label={t("accountLifecycle.codeLabel")}
      keyboardType="number-pad"
      textContentType="oneTimeCode"
      autoComplete="sms-otp"
      autoFocus
      maxLength={6}
      value={value}
      onChangeText={(v) => onChange(v.replace(/\D/g, ""))}
      error={error}
      inputStyle={{ fontSize: typography.titleLg.fontSize, letterSpacing: 8, textAlign: "center" }}
    />
  );
}

/** "Send again" and "Change method" under the code field. */
export function CodeActions({
  onResend,
  resending,
  onBack,
}: {
  onResend: () => void;
  resending: boolean;
  onBack: () => void;
}) {
  const { t } = useAppTranslation();

  return (
    <View style={{ flexDirection: "row", justifyContent: "center", gap: space.lg }}>
      <Button variant="link" fullWidth={false} loading={resending} onPress={onResend} label={t("accountLifecycle.resend")} />
      <Button variant="link" fullWidth={false} onPress={onBack} label={t("accountLifecycle.changeMethod")} />
    </View>
  );
}
