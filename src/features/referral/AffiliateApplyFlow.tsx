import React, { useCallback, useState } from "react";
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { Banner, Button, Skeleton } from "../../components/ui";
import { WEB_APP_ORIGIN } from "../../config/env";
import { queryKeys } from "../../lib/queryKeys";
import { radii, space, typography, useThemedStyles } from "../../theme";
import {
  applyAsPartner,
  fetchApplicationForm,
  partnerErrorCode,
  partnerErrorMessage,
  type AnswerValue,
  type ApplicationQuestion,
} from "./api/affiliateMemberApi";
import { policyBlocks } from "./lib/policyText";

type Step = "policy" | "questions" | "review";

/** Mirrors the server rules so problems show before sending; the server stays the authority. */
export function validateAnswer(q: ApplicationQuestion, v: AnswerValue | undefined): string | null {
  const empty = v === undefined || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && v.length === 0);
  if (empty) return q.required ? "This answer is required" : null;
  const max = q.max_length ?? 500;
  switch (q.type) {
    case "text":
    case "longtext":
      return String(v).trim().length > max ? `Please keep this under ${max} characters` : null;
    case "url":
      try {
        const u = new URL(String(v).trim());
        return u.protocol === "https:" || u.protocol === "http:" ? null : "Enter a web address starting with https://";
      } catch {
        return "Enter a web address starting with https://";
      }
    case "number": {
      const n = Number(String(v).trim());
      return Number.isFinite(n) && n >= 0 ? null : "Enter a number, 0 or more";
    }
    case "yesno":
      return v === "yes" || v === "no" ? null : "Choose yes or no";
    default:
      return null;
  }
}

const show = (v: AnswerValue | undefined) => {
  const t = Array.isArray(v) ? v.join(", ") : (v ?? "");
  return t === "yes" ? "Yes" : t === "no" ? "No" : t;
};

function Choice({ label, on, onPress, kind, styles }: { label: string; on: boolean; onPress: () => void; kind: "radio" | "check"; styles: ReturnType<typeof useStyles> }) {
  return (
    <Pressable onPress={onPress} accessibilityRole={kind === "radio" ? "radio" : "checkbox"} accessibilityState={{ checked: on, selected: on }} style={styles.choice}>
      <Text style={styles.body}>
        {kind === "radio" ? (on ? "\u25C9" : "\u25CB") : on ? "\u2611" : "\u2610"} {label}
      </Text>
    </Pressable>
  );
}

function Question({ q, value, error, onChange, styles }: { q: ApplicationQuestion; value: AnswerValue | undefined; error: string | null; onChange: (v: AnswerValue) => void; styles: ReturnType<typeof useStyles> }) {
  const str = typeof value === "string" ? value : "";
  return (
    <View style={{ gap: 4 }}>
      <Text style={styles.label}>
        {q.label}
        {q.required ? " *" : ""}
      </Text>
      {q.help ? <Text style={styles.muted}>{q.help}</Text> : null}
      {q.type === "yesno" ? (
        <View style={styles.row}>
          <Choice kind="radio" label="Yes" on={value === "yes"} onPress={() => onChange("yes")} styles={styles} />
          <Choice kind="radio" label="No" on={value === "no"} onPress={() => onChange("no")} styles={styles} />
        </View>
      ) : q.type === "select" ? (
        <View>
          {(q.options ?? []).map((o) => (
            <Choice key={o} kind="radio" label={o} on={value === o} onPress={() => onChange(o)} styles={styles} />
          ))}
        </View>
      ) : q.type === "multiselect" ? (
        <View>
          {(q.options ?? []).map((o) => {
            const cur = Array.isArray(value) ? value : [];
            return <Choice key={o} kind="check" label={o} on={cur.includes(o)} onPress={() => onChange(cur.includes(o) ? cur.filter((x) => x !== o) : [...cur, o])} styles={styles} />;
          })}
        </View>
      ) : (
        <TextInput
          style={[styles.input, q.type === "longtext" && { minHeight: 84, textAlignVertical: "top" }]}
          value={str}
          onChangeText={onChange}
          multiline={q.type === "longtext"}
          maxLength={q.type === "number" ? undefined : (q.max_length ?? 500)}
          keyboardType={q.type === "number" ? "number-pad" : q.type === "url" ? "url" : "default"}
          autoCapitalize={q.type === "url" ? "none" : "sentences"}
          accessibilityLabel={q.label}
        />
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

/** Read the terms to the end and agree, answer the questions, review, send. */
export function AffiliateApplyFlow({ onDone }: { onDone: () => void }) {
  const styles = useStyles();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: queryKeys.referral.partnerApplicationForm, queryFn: fetchApplicationForm });
  const [step, setStep] = useState<Step>("policy");
  const [readAll, setReadAll] = useState(false);
  const [progress, setProgress] = useState(0);
  const [agree, setAgree] = useState(false);
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [viewH, setViewH] = useState(0);

  const onScroll = useCallback((e: { nativeEvent: { contentOffset: { y: number }; contentSize: { height: number }; layoutMeasurement: { height: number } } }) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const max = contentSize.height - layoutMeasurement.height;
    const ratio = max <= 4 ? 1 : Math.min(1, contentOffset.y / max);
    setProgress(ratio);
    if (ratio >= 0.98) setReadAll(true);
  }, []);

  if (q.isError) {
    return (
      <View style={{ gap: space.sm }}>
        <Banner tone="danger" title="Could not load" description={partnerErrorMessage(q.error, "Could not load the application")} />
        <Button label="Try again" variant="secondary" onPress={() => q.refetch()} />
      </View>
    );
  }
  if (!q.data) return <Skeleton width="100%" height={200} radius={radii.md} />;

  const { policy, form } = q.data;
  const questions = form.questions;
  const blocks = policyBlocks(policy.body_html);

  const checkAll = () => {
    const next: Record<string, string | null> = {};
    for (const x of questions) next[x.key] = validateAnswer(x, answers[x.key]);
    setErrors(next);
    return Object.values(next).every((v) => !v);
  };

  const submit = async () => {
    setBusy(true);
    setErr("");
    try {
      await applyAsPartner({ policyVersion: policy.version, answers });
      onDone();
    } catch (e) {
      if (partnerErrorCode(e) === "POLICY_CHANGED") {
        Alert.alert("Terms updated", partnerErrorMessage(e, "The affiliate terms were updated. Please read the new version."));
        setReadAll(false);
        setAgree(false);
        setProgress(0);
        setStep("policy");
        await qc.invalidateQueries({ queryKey: queryKeys.referral.partnerApplicationForm });
      } else {
        setErr(partnerErrorMessage(e, "Could not send your application"));
      }
    } finally {
      setBusy(false);
    }
  };

  const stepNo = step === "policy" ? 1 : step === "questions" ? 2 : 3;
  return (
    <View style={{ gap: space.sm }}>
      <Text style={styles.muted}>
        Step {stepNo} of 3 · {step === "policy" ? "Read the terms" : step === "questions" ? "About you" : "Review and send"}
      </Text>

      {step === "policy" ? (
        <>
          <Text style={styles.title}>{policy.title}</Text>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            style={styles.policyBox}
            contentContainerStyle={styles.policyContent}
            nestedScrollEnabled
            onScroll={onScroll}
            // Android can drop the last throttled event; these re-read the final position.
            onScrollEndDrag={onScroll}
            onMomentumScrollEnd={onScroll}
            scrollEventThrottle={64}
            onLayout={(e) => setViewH(e.nativeEvent.layout.height)}
            onContentSizeChange={(_w, h) => {
              // A short policy that fits without scrolling counts as read.
              if (viewH > 0 && h <= viewH + 4) setReadAll(true);
            }}
            accessibilityLabel="Affiliate terms"
          >
            {blocks.map((b, i) => (
              <Text key={i} style={b.kind === "heading" ? styles.policyHeading : styles.policyText}>
                {b.kind === "bullet" ? "\u2022 " : ""}
                {b.text}
              </Text>
            ))}
          </ScrollView>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${Math.round(progress * 100)}%` }]} />
          </View>
          <Text style={styles.muted}>
            {readAll ? "You have reached the end. " : "Scroll to the end of the terms to continue. "}
            <Text style={styles.action} onPress={() => void Linking.openURL(`${WEB_APP_ORIGIN}/affiliate-terms`)}>
              Open in browser
            </Text>
          </Text>
          <Pressable
            disabled={!readAll}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: agree, disabled: !readAll }}
            onPress={() => setAgree((v) => !v)}
            style={[styles.choice, !readAll && { opacity: 0.5 }]}
          >
            <Text style={styles.body}>
              {agree ? "\u2611" : "\u2610"} I have read the Affiliate Member Terms and I agree to them, including that I must tell people I earn a reward when I share my link.
            </Text>
          </Pressable>
          <Button label="Continue" onPress={() => setStep("questions")} disabled={!readAll || !agree} />
        </>
      ) : null}

      {step === "questions" ? (
        <>
          <View style={{ gap: space.md }}>
            {questions.map((x) => (
              <Question
                key={x.key}
                q={x}
                value={answers[x.key]}
                error={errors[x.key] ?? null}
                styles={styles}
                onChange={(v) => {
                  setAnswers((a) => ({ ...a, [x.key]: v }));
                  setErrors((er) => ({ ...er, [x.key]: null }));
                }}
              />
            ))}
          </View>
          <View style={styles.row}>
            <Button style={styles.rowButton} label="Back" variant="secondary" onPress={() => setStep("policy")} />
            <Button style={styles.rowButton}
              label="Review"
              onPress={() => {
                if (checkAll()) setStep("review");
                else Alert.alert("Check your answers", "Please fix the highlighted answers.");
              }}
            />
          </View>
        </>
      ) : null}

      {step === "review" ? (
        <>
          <View style={styles.reviewBox}>
            {questions
              .filter((x) => show(answers[x.key]))
              .map((x) => (
                <View key={x.key}>
                  <Text style={styles.muted}>{x.label}</Text>
                  <Text style={styles.body}>{show(answers[x.key])}</Text>
                </View>
              ))}
          </View>
          <Text style={styles.muted}>You agreed to the Affiliate Member Terms{policy.version > 0 ? ` (version ${policy.version})` : ""}. Your application goes to the NetQwix team, who will approve or decline it.</Text>
          {err ? <Banner tone="danger" title="Error" description={err} /> : null}
          <View style={styles.row}>
            <Button style={styles.rowButton} label="Edit answers" variant="secondary" onPress={() => setStep("questions")} disabled={busy} />
            <Button style={styles.rowButton} label={busy ? "Sending\u2026" : "Send application"} onPress={submit} disabled={busy} />
          </View>
        </>
      ) : null}
    </View>
  );
}

function useStyles() {
  return useThemedStyles((p) =>
    StyleSheet.create({
      title: { ...typography.titleSm, color: p.text },
      body: { ...typography.body, color: p.text },
      label: { ...typography.label, color: p.text },
      muted: { ...typography.caption, color: p.textMuted },
      action: { ...typography.label, color: p.primary },
      error: { ...typography.caption, color: p.danger },
      input: { ...typography.body, color: p.text, borderWidth: 1, borderColor: p.borderSubtle, borderRadius: radii.sm, padding: space.sm },
      row: { flexDirection: "row", gap: space.sm, flexWrap: "wrap", alignItems: "center" },
      rowButton: { flex: 1 },
      choice: { paddingVertical: 6 },
      policyBox: { maxHeight: 320, borderWidth: 1, borderColor: p.borderSubtle, borderRadius: radii.sm },
      policyContent: { padding: space.sm },
      policyHeading: { ...typography.label, color: p.text, marginTop: space.sm, marginBottom: 4 },
      policyText: { ...typography.caption, color: p.textMuted, marginBottom: 6, lineHeight: 18 },
      track: { height: 4, borderRadius: 2, backgroundColor: p.borderSubtle, overflow: "hidden" },
      fill: { height: 4, backgroundColor: p.primary },
      reviewBox: { gap: space.sm, borderWidth: 1, borderColor: p.borderSubtle, borderRadius: radii.sm, padding: space.sm },
    })
  );
}
