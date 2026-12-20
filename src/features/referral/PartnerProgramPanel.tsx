import React, { useCallback, useState } from "react";
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { Banner, Button, Skeleton } from "../../components/ui";
import { radii, space, typography, useThemedStyles } from "../../theme";
import { queryKeys } from "../../lib/queryKeys";
import {
  applyAsPartner,
  createPartnerLink,
  fetchPartnerEarnings,
  fetchPartnerMe,
  fetchPartnerReferrals,
  fetchPartnerStats,
  partnerErrorMessage,
  setPartnerLinkStatus,
  type HowItWorks,
  type PartnerMe,
} from "./api/affiliateMemberApi";

const usd = (minor: number) => `$${((minor || 0) / 100).toFixed(2)}`;
const WINDOWS = [7, 30, 90, 365];
const REFERRAL_STATUS = { signed_up: "Signed up", pending_reward: "Reward pending", approved: "Approved", paid: "Credited" } as const;
const EARNING_STATUS = { pending: "Pending", approved: "Approved", credited: "In your wallet" } as const;

async function copy(text: string) {
  try {
    const Clipboard = require("expo-clipboard") as { setStringAsync: (s: string) => Promise<void> };
    await Clipboard.setStringAsync(text);
    Alert.alert("Copied", "Paste it anywhere to share.");
  } catch {
    Alert.alert("Could not copy", "Please try again.");
  }
}

function HowItWorksBlock({ h, styles }: { h?: HowItWorks; styles: ReturnType<typeof useStyles> }) {
  if (!h) return null;
  return (
    <View style={{ gap: 2, marginTop: space.xs }}>
      <Text style={styles.muted}>{h.reward}</Text>
      <Text style={styles.muted}>{h.frequency}</Text>
      {h.discount ? <Text style={styles.muted}>{h.discount}</Text> : null}
      <Text style={styles.muted}>Rewards go to your NetQwix wallet. Wallet credit can be spent on lessons but not withdrawn.</Text>
    </View>
  );
}

function ApplyCard({ me, onDone }: { me: PartnerMe; onDone: () => void }) {
  const styles = useStyles();
  const [note, setNote] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const submit = async () => {
    setBusy(true);
    setErr("");
    try {
      await applyAsPartner(note.trim());
      onDone();
    } catch (e) {
      setErr(partnerErrorMessage(e, "Could not send your application"));
    } finally {
      setBusy(false);
    }
  };
  const blocked =
    me.blocked_reason === "account_too_new"
      ? `Your account needs to be at least ${me.min_account_age_days ?? 3} days old.`
      : me.blocked_reason === "account_type"
        ? "This account type cannot join the programme."
        : null;
  return (
    <View style={styles.card}>
      <Text style={styles.title}>Earn with NetQwix</Text>
      <Text style={styles.muted}>Share your own link. When people you bring complete a lesson, you earn.</Text>
      <HowItWorksBlock h={me.how_it_works} styles={styles} />
      {blocked ? (
        <Text style={[styles.muted, { marginTop: space.sm }]}>{blocked}</Text>
      ) : (
        <View style={{ gap: space.sm, marginTop: space.sm }}>
          <TextInput
            style={styles.input}
            placeholder="How will you share NetQwix? (optional)"
            value={note}
            onChangeText={setNote}
            maxLength={1000}
            multiline
          />
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: agree }} onPress={() => setAgree((v) => !v)} style={styles.row}>
            <Text style={styles.body}>{agree ? "☑" : "☐"} I agree to the partner terms: no spam, no fake accounts, no buying my own lessons. Rewards can be withheld or reversed for abuse or refunded lessons.</Text>
          </Pressable>
          {err ? <Banner tone="danger" title="Error" description={err} /> : null}
          <Button label={busy ? "Sending…" : "Apply to become a partner"} onPress={submit} disabled={!agree || busy} />
        </View>
      )}
    </View>
  );
}

function Dashboard({ me, reload }: { me: PartnerMe; reload: () => void }) {
  const styles = useStyles();
  const qc = useQueryClient();
  const [days, setDays] = useState(30);
  const stats = useQuery({ queryKey: queryKeys.referral.partnerStats(days), queryFn: () => fetchPartnerStats(days) });
  const referrals = useQuery({ queryKey: queryKeys.referral.partnerReferrals, queryFn: fetchPartnerReferrals });
  const earnings = useQuery({ queryKey: queryKeys.referral.partnerEarnings, queryFn: fetchPartnerEarnings });
  const paused = me.state === "paused";
  const links = (me.links ?? []).filter((l) => l.status !== "archived");

  const addLink = async () => {
    try {
      await createPartnerLink();
      reload();
    } catch (e) {
      Alert.alert("Could not create a link", partnerErrorMessage(e, "Please try again."));
    }
  };
  const toggle = async (id: string, status: "active" | "paused") => {
    try {
      await setPartnerLinkStatus(id, status);
      reload();
      void qc.invalidateQueries({ queryKey: queryKeys.referral.partnerMe });
    } catch (e) {
      Alert.alert("Could not update the link", partnerErrorMessage(e, "Please try again."));
    }
  };
  const share = (url: string) => {
    void Share.share({ message: `Join me on NetQwix for live lessons: ${url}`, url });
  };

  const s = stats.data;
  return (
    <View style={{ gap: space.md }}>
      {paused ? <Banner tone="warning" title="Partner account paused" description={me.paused_reason || "Your links do not count new sign-ups until it is active again."} /> : null}

      <View style={styles.card}>
        <Text style={styles.title}>Your partner links</Text>
        <Pressable onPress={() => me.code && copy(me.code)} accessibilityLabel="Copy your code">
          <Text style={styles.body}>Your code: <Text style={styles.mono}>{me.code}</Text> (tap to copy)</Text>
        </Pressable>
        <HowItWorksBlock h={me.how_it_works} styles={styles} />
        {links.map((l) => (
          <View key={l._id} style={styles.linkRow}>
            <Text style={[styles.mono, { flex: 1 }]} numberOfLines={1}>{l.short_url}</Text>
            {l.status === "paused" ? <Text style={styles.muted}>Paused</Text> : null}
            <Pressable onPress={() => copy(l.short_url)} accessibilityLabel="Copy link"><Text style={styles.action}>Copy</Text></Pressable>
            <Pressable onPress={() => share(l.short_url)} accessibilityLabel="Share link"><Text style={styles.action}>Share</Text></Pressable>
            {l.status === "active" ? (
              <Pressable onPress={() => toggle(l._id, "paused")} accessibilityLabel="Pause link"><Text style={styles.action}>Pause</Text></Pressable>
            ) : (
              <Pressable disabled={paused} onPress={() => toggle(l._id, "active")} accessibilityLabel="Resume link"><Text style={styles.action}>Resume</Text></Pressable>
            )}
          </View>
        ))}
        <Button label="New link" variant="secondary" onPress={addLink} disabled={paused || links.length >= (me.max_links ?? 5)} />
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>Your results</Text>
        <View style={styles.row}>
          {WINDOWS.map((w) => (
            <Pressable key={w} onPress={() => setDays(w)} style={[styles.chip, days === w && styles.chipOn]}>
              <Text style={[styles.body, days === w && styles.chipOnText]}>{w}d</Text>
            </Pressable>
          ))}
        </View>
        {!s ? (
          <Skeleton width="100%" height={64} radius={radii.sm} />
        ) : (
          <View style={styles.grid}>
            {([
              ["Link clicks", String(s.clicks)],
              ["Sign-ups", String(s.signups)],
              ["Completed a lesson", String(s.qualified)],
              ["Earned (in wallet)", usd(s.earned_minor)],
              ["Waiting to be approved", usd(s.pending_minor)],
              ["Approved, crediting", usd(s.approved_minor)],
            ] as const).map(([k, v]) => (
              <View key={k} style={styles.stat}>
                <Text style={styles.muted}>{k}</Text>
                <Text style={styles.statValue}>{v}</Text>
              </View>
            ))}
          </View>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>People you brought</Text>
        {(referrals.data?.rows ?? []).length === 0 ? (
          <Text style={styles.muted}>No sign-ups yet. Share your link to get started.</Text>
        ) : (
          referrals.data?.rows.map((r) => (
            <View key={r._id} style={styles.tableRow}>
              <Text style={[styles.body, { flex: 1 }]}>{r.name}</Text>
              <Text style={styles.muted}>{REFERRAL_STATUS[r.status]}</Text>
              <Text style={[styles.body, { minWidth: 56, textAlign: "right" }]}>{r.reward_minor ? usd(r.reward_minor) : "—"}</Text>
            </View>
          ))
        )}
      </View>

      {(earnings.data?.rows ?? []).length > 0 ? (
        <View style={styles.card}>
          <Text style={styles.title}>Earnings</Text>
          {earnings.data?.rows.map((e) => (
            <View key={e.id} style={styles.tableRow}>
              <Text style={[styles.body, { flex: 1 }]}>{new Date(e.at).toLocaleDateString()} · {e.kind === "first_lesson" ? "First lesson" : "Repeat lesson"}</Text>
              <Text style={styles.muted}>{EARNING_STATUS[e.status]}</Text>
              <Text style={[styles.body, { minWidth: 56, textAlign: "right" }]}>{usd(e.amount_minor)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function PartnerProgramPanel() {
  const styles = useStyles();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: queryKeys.referral.partnerMe, queryFn: fetchPartnerMe });
  const reload = useCallback(() => {
    void qc.invalidateQueries({ queryKey: queryKeys.referral.partnerMe });
  }, [qc]);
  const me = q.data;

  let body: React.ReactNode;
  if (q.isError) {
    body = (
      <View style={styles.card}>
        <Banner tone="danger" title="Could not load" description={partnerErrorMessage(q.error, "Could not load the partner programme")} />
        <Button label="Try again" variant="secondary" onPress={() => q.refetch()} />
      </View>
    );
  } else if (!me) {
    body = <Skeleton width="100%" height={160} radius={radii.md} />;
  } else if (me.state === "none") {
    body = <ApplyCard me={me} onDone={reload} />;
  } else if (me.state === "applied") {
    body = (
      <View style={styles.card}>
        <Text style={styles.title}>Application received</Text>
        <Text style={styles.muted}>We are reviewing your application. You will see your links here as soon as it is approved.</Text>
      </View>
    );
  } else if (me.state === "rejected") {
    body = (
      <View style={{ gap: space.md }}>
        <View style={styles.card}>
          <Text style={styles.title}>Your application was not approved</Text>
          {me.reject_reason ? <Text style={styles.muted}>{me.reject_reason}</Text> : null}
          {!me.can_apply && me.can_apply_after ? <Text style={styles.muted}>You can apply again on {new Date(me.can_apply_after).toLocaleDateString()}.</Text> : null}
        </View>
        {me.can_apply ? <ApplyCard me={me} onDone={reload} /> : null}
      </View>
    );
  } else if (me.state === "ended") {
    body = (
      <View style={styles.card}>
        <Text style={styles.title}>Partner programme</Text>
        <Text style={styles.muted}>Your partner account has ended. Contact support if you think this is a mistake.</Text>
      </View>
    );
  } else {
    body = <Dashboard me={me} reload={reload} />;
  }
  return (
    <ScrollView contentContainerStyle={{ padding: space.md, paddingBottom: space.xl }} keyboardShouldPersistTaps="handled">
      {body}
    </ScrollView>
  );
}

function useStyles() {
  return useThemedStyles((p) =>
    StyleSheet.create({
      card: { backgroundColor: p.surfaceElevated, borderRadius: radii.md, borderWidth: 1, borderColor: p.borderSubtle, padding: space.md, gap: space.sm },
      title: { ...typography.titleSm, color: p.text },
      body: { ...typography.body, color: p.text },
      muted: { ...typography.caption, color: p.textMuted },
      mono: { ...typography.body, color: p.text, fontFamily: "Courier" },
      action: { ...typography.label, color: p.primary },
      input: { ...typography.body, color: p.text, borderWidth: 1, borderColor: p.borderSubtle, borderRadius: radii.sm, padding: space.sm, minHeight: 72 },
      row: { flexDirection: "row", gap: space.xs, alignItems: "center", flexWrap: "wrap" },
      linkRow: { flexDirection: "row", alignItems: "center", gap: space.sm, borderWidth: 1, borderColor: p.borderSubtle, borderRadius: radii.sm, padding: space.xs },
      chip: { paddingHorizontal: space.sm, paddingVertical: 6, borderRadius: radii.md, borderWidth: 1, borderColor: p.borderSubtle },
      chipOn: { backgroundColor: p.primary },
      chipOnText: { color: p.background },
      grid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
      stat: { width: "47%", borderWidth: 1, borderColor: p.borderSubtle, borderRadius: radii.sm, padding: space.sm },
      statValue: { ...typography.titleSm, color: p.text },
      tableRow: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.borderSubtle },
    })
  );
}
