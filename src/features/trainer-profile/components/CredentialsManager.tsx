/**
 * One page for certificates, work experience and education. Every add, edit and
 * delete is saved straight away, so leaving the page never loses work.
 */

import React, { useState } from "react";
import { Alert, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import {
  Button,
  FormField,
  Icon,
  ScreenContainer,
  type IconName,
} from "@/components/ui";
import { KeyboardFormModal } from "@/components/ui/KeyboardFormModal";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { haptics } from "../../../lib/haptics";
import { getApiErrorMessage } from "../../../lib/http/getApiErrorMessage";
import { radii, space, typography, useThemeColors } from "../../../theme";
import { useAuth } from "../../auth/context/AuthContext";
import {
  cleanCredential,
  CREDENTIAL_FIELDS,
  maskMonth,
  maskYear,
  summarizeCredential,
  validateCredential,
  type CredentialKind,
  type CredentialValues,
} from "../lib/credentialForms";
import { getTrainerExtra, saveTrainerCredentials } from "../lib/trainerProfileSetup";
import { newCredentialId } from "../types/trainerCredentials";

const SECTIONS: { kind: CredentialKind; icon: IconName; title: string; hint: string; add: string }[] = [
  { kind: "certificates", icon: "ribbon-outline", title: "certificatesTitle", hint: "certificatesHint", add: "addCertificate" },
  { kind: "work_experience", icon: "briefcase-outline", title: "workTitle", hint: "workHint", add: "addWork" },
  { kind: "degrees", icon: "school-outline", title: "degreesTitle", hint: "degreesHint", add: "addDegree" },
];

type Editing = { kind: CredentialKind; original: CredentialValues; values: CredentialValues; isNew: boolean };

type Props = {
  /** Signup setup has no navigation header and needs its own heading and actions. */
  heading?: boolean;
  footer?: (hasEntries: boolean) => React.ReactNode;
};

export function CredentialsManager({ heading, footer }: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const { user, patchUser, refreshUser } = useAuth();
  const extra = getTrainerExtra(user);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);

  const rowsFor = (kind: CredentialKind) => (extra[kind] ?? []) as CredentialValues[];
  const filled = SECTIONS.filter((s) => rowsFor(s.kind).length > 0).length;
  const errors = editing ? validateCredential(editing.kind, editing.values) : {};

  const open = (kind: CredentialKind, row?: CredentialValues) => {
    haptics.tap();
    const values = row ? { ...row } : { id: newCredentialId() };
    setShowErrors(false);
    setEditing({ kind, original: values, values, isNew: !row });
  };

  const persist = async (kind: CredentialKind, rows: CredentialValues[]) => {
    setSaving(true);
    try {
      const patch = { [kind]: rows };
      await saveTrainerCredentials(user, patch);
      patchUser({ extraInfo: { ...extra, ...patch } });
      haptics.success();
      setEditing(null);
      void refreshUser();
    } catch (e) {
      Alert.alert(t("trainerProfile.saveFailed"), getApiErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const save = () => {
    if (!editing || saving) return;
    if (Object.keys(errors).length) {
      setShowErrors(true);
      haptics.warning();
      return;
    }
    const row = cleanCredential(editing.values);
    const rows = rowsFor(editing.kind);
    void persist(editing.kind, editing.isNew ? [...rows, row] : rows.map((r) => (r.id === row.id ? row : r)));
  };

  const remove = () => {
    if (!editing) return;
    Alert.alert(t("trainerProfile.deleteTitle"), t("trainerProfile.deleteBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () =>
          void persist(editing.kind, rowsFor(editing.kind).filter((r) => r.id !== editing.original.id)),
      },
    ]);
  };

  const close = () => {
    if (saving) return;
    if (!editing || JSON.stringify(editing.values) === JSON.stringify(editing.original)) {
      setEditing(null);
      return;
    }
    Alert.alert(t("trainerProfile.discardTitle"), undefined, [
      { text: t("trainerProfile.keepEditing"), style: "cancel" },
      { text: t("trainerProfile.discard"), style: "destructive", onPress: () => setEditing(null) },
    ]);
  };

  const set = (name: string, value: unknown) =>
    setEditing((e) => (e ? { ...e, values: { ...e.values, [name]: value } } : e));

  const section = editing ? SECTIONS.find((s) => s.kind === editing.kind) : null;

  return (
    <ScreenContainer
      scroll
      padding="md"
      background={c.surface}
      applyTopInset={heading}
      clearFloatingTabBar={!footer}
    >
      <View style={styles.page}>
        {heading ? (
          <Text style={[typography.titleLg, { color: c.text }]} accessibilityRole="header">
            {t("trainerProfile.setupTitle")}
          </Text>
        ) : null}
        <Text style={[typography.body, { color: c.textSecondary }]}>{t("trainerProfile.intro")}</Text>

        <View style={styles.progressBlock}>
          <Text style={[typography.captionStrong, { color: c.textMuted }]}>
            {t("trainerProfile.progress", { done: filled, total: SECTIONS.length })}
          </Text>
          <View style={[styles.track, { backgroundColor: c.borderSubtle }]}>
            <View style={[styles.fill, { backgroundColor: c.brand, width: `${(filled / SECTIONS.length) * 100}%` }]} />
          </View>
        </View>

        {SECTIONS.map((s) => {
          const rows = rowsFor(s.kind);
          return (
            <View
              key={s.kind}
              style={[styles.card, { backgroundColor: c.surfaceElevated, borderColor: c.borderSubtle }]}
            >
              <View style={styles.cardHead}>
                <View style={[styles.iconWrap, { backgroundColor: c.brandSubtle }]}>
                  <Icon name={s.icon} size={20} color={c.brand} />
                </View>
                <View style={styles.flex}>
                  <Text style={[typography.subtitle, { color: c.text }]} accessibilityRole="header">
                    {t(`trainerProfile.${s.title}`)}
                  </Text>
                  {rows.length === 0 ? (
                    <Text style={[typography.caption, { color: c.textMuted }]}>
                      {t(`trainerProfile.${s.hint}`)}
                    </Text>
                  ) : null}
                </View>
              </View>

              {rows.map((row, i) => {
                const summary = summarizeCredential(s.kind, row, t("trainerProfile.present"));
                return (
                  <Pressable
                    key={String(row.id ?? i)}
                    onPress={() => open(s.kind, row)}
                    accessibilityRole="button"
                    accessibilityLabel={`${t("trainerProfile.edit")}: ${summary.title ?? ""}`}
                    style={({ pressed }) => [
                      styles.row,
                      { borderTopColor: c.borderSubtle, opacity: pressed ? 0.6 : 1 },
                    ]}
                  >
                    <View style={styles.flex}>
                      <Text style={[typography.labelStrong, { color: c.text }]}>{summary.title}</Text>
                      {summary.subtitle ? (
                        <Text style={[typography.bodySm, { color: c.textSecondary }]}>{summary.subtitle}</Text>
                      ) : null}
                      {summary.meta ? (
                        <Text style={[typography.caption, { color: c.textMuted }]}>{summary.meta}</Text>
                      ) : null}
                    </View>
                    <Icon name="chevron-forward" size={18} color={c.textMuted} />
                  </Pressable>
                );
              })}

              <Button
                label={t(`trainerProfile.${s.add}`)}
                variant="secondary"
                leftIcon="add"
                onPress={() => open(s.kind)}
              />
            </View>
          );
        })}

        {footer ? <View style={styles.footer}>{footer(filled > 0)}</View> : null}
      </View>

      <KeyboardFormModal
        visible={!!editing}
        onClose={close}
        footer={
          <View style={styles.footer}>
            <Button label={t("common.save")} size="lg" loading={saving} onPress={save} />
            <Button label={t("common.cancel")} variant="ghost" disabled={saving} onPress={close} />
          </View>
        }
        style={{ backgroundColor: c.background }}
      >
        {editing && section ? (
          <View style={styles.form}>
            <Text style={[typography.titleLg, { color: c.text }]} accessibilityRole="header">
              {t(`trainerProfile.${editing.isNew ? section.add : section.title}`)}
            </Text>
            {CREDENTIAL_FIELDS[editing.kind].map((f) => {
              if (f.type === "toggle") {
                return (
                  <View key={f.name} style={styles.toggleRow}>
                    <Text style={[typography.label, styles.flex, { color: c.text }]}>{t(f.labelKey)}</Text>
                    <Switch
                      value={!!editing.values[f.name]}
                      onValueChange={(v) => set(f.name, v)}
                      accessibilityLabel={t(f.labelKey)}
                    />
                  </View>
                );
              }
              if (f.name === "end_date" && editing.values.is_current) return null;
              const isDate = f.type === "month" || f.type === "year";
              return (
                <FormField
                  key={f.name}
                  label={t(f.labelKey)}
                  required={f.required}
                  value={String(editing.values[f.name] ?? "")}
                  onChangeText={(v) =>
                    set(f.name, f.type === "month" ? maskMonth(v) : f.type === "year" ? maskYear(v) : v)
                  }
                  placeholder={f.type === "month" ? "YYYY-MM" : f.type === "year" ? "YYYY" : undefined}
                  keyboardType={isDate ? "number-pad" : "default"}
                  autoCapitalize={isDate ? "none" : "sentences"}
                  multiline={f.type === "multiline"}
                  maxLength={f.type === "multiline" ? 500 : 120}
                  error={showErrors && errors[f.name] ? t(errors[f.name]!) : undefined}
                />
              );
            })}
            {!editing.isNew ? (
              <Button label={t("common.delete")} variant="link" disabled={saving} onPress={remove} />
            ) : null}
          </View>
        ) : null}
      </KeyboardFormModal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { gap: space.md },
  progressBlock: { gap: 6 },
  track: { height: 6, borderRadius: 3, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 3 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radii.lg, padding: space.md, gap: space.sm },
  cardHead: { flexDirection: "row", alignItems: "center", gap: space.sm },
  iconWrap: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingTop: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footer: { gap: space.xs },
  form: { gap: space.md },
  toggleRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
});
