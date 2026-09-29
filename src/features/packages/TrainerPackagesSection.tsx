import React, { useEffect, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Card, TextField } from "@/components/ui";
import { space, typography, useThemeColors } from "../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { track } from "../../lib/analytics";
import { queryKeys } from "../../lib/queryKeys";
import { getApiErrorMessage } from "../../lib/http/getApiErrorMessage";
import { verifyWalletPin } from "../wallet/walletApi";
import {
  fetchPackageCredits,
  fetchTrainerPackageOffers,
  purchasePackage,
  type LessonPackageOffer,
} from "./packagesApi";

const money = (minor: number) => `$${(minor / 100).toFixed(2)}`;

/** Coach profile: prepaid bundles + remaining lessons (trainee only). */
export function TrainerPackagesSection({ trainerId }: { trainerId: string }) {
  const c = useThemeColors();
  const { t } = useAppTranslation();
  const queryClient = useQueryClient();
  const [buyingId, setBuyingId] = useState<string | null>(null);
  const [pin, setPin] = useState("");

  const offersQuery = useQuery({
    queryKey: queryKeys.packages.offers(trainerId),
    queryFn: () => fetchTrainerPackageOffers(trainerId),
  });
  const creditsQuery = useQuery({
    queryKey: queryKeys.packages.credits(trainerId),
    queryFn: () => fetchPackageCredits(trainerId),
  });
  const offers = (offersQuery.data ?? []).filter((o) => o.pricing);
  const credits = (creditsQuery.data ?? []).filter(
    (x) => x.status === "active" && x.lessons_remaining > 0
  );

  useEffect(() => {
    if (offers.length) track("package_viewed", { trainer_id: trainerId, props: { offers: offers.length } });
  }, [offers.length, trainerId]);

  const buy = useMutation({
    mutationFn: async (offer: LessonPackageOffer) => {
      const { pinSessionToken } = await verifyWalletPin(pin);
      if (!pinSessionToken) throw new Error("PIN verification failed.");
      await purchasePackage(offer._id, pinSessionToken);
      return offer;
    },
    onSuccess: (offer) => {
      setBuyingId(null);
      setPin("");
      void queryClient.invalidateQueries({ queryKey: queryKeys.packages.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.wallet.balance });
      Alert.alert(t("packages.sectionTitle"), t("packages.purchased", { lessons: offer.lessons }));
    },
    onError: (err) => Alert.alert(t("packages.sectionTitle"), getApiErrorMessage(err, t("packages.purchaseFailed"))),
  });

  if (!offers.length && !credits.length) return null;

  return (
    <View style={styles.wrap}>
      <Text style={[styles.title, { color: c.text }]}>{t("packages.sectionTitle")}</Text>
      {credits.map((cr) => (
        <Text key={cr._id} style={[styles.note, { color: c.textSecondary, backgroundColor: c.surfaceMuted }]}>
          {t("packages.youHave", { count: cr.lessons_remaining, minutes: cr.duration_minutes })}
        </Text>
      ))}
      {offers.map((o) => {
        const p = o.pricing!;
        const open = buyingId === o._id;
        return (
          <Card key={o._id} variant="outlined" style={styles.card}>
            <View style={styles.row}>
              <View style={styles.flex}>
                <Text style={[styles.offerTitle, { color: c.text }]}>
                  {o.lessons} × {o.duration_minutes} min
                </Text>
                <Text style={[styles.caption, { color: c.textMuted }]}>
                  {t("packages.perLesson", { price: money(p.perLessonMinor) })}
                  {o.discount_pct > 0
                    ? ` · ${t("packages.save", { pct: o.discount_pct, amount: money(p.savingsMinor) })}`
                    : ""}
                </Text>
              </View>
              <Button
                label={money(p.totalMinor)}
                size="sm"
                fullWidth={false}
                variant={open ? "secondary" : "primary"}
                onPress={() => {
                  setBuyingId(open ? null : o._id);
                  setPin("");
                }}
              />
            </View>
            {open ? (
              <View style={styles.pinWrap}>
                <TextField
                  label={t("packages.pinPrompt")}
                  value={pin}
                  onChangeText={(v) => setPin(v.replace(/\D/g, "").slice(0, 6))}
                  keyboardType="number-pad"
                  secureTextEntry
                  maxLength={6}
                  accessibilityLabel="Wallet PIN"
                />
                <Button
                  label={t("packages.buyFor", { price: money(p.totalMinor) })}
                  disabled={pin.length !== 6}
                  loading={buy.isPending}
                  onPress={() => buy.mutate(o)}
                />
              </View>
            ) : null}
          </Card>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: space.lg, gap: space.sm },
  title: { ...typography.titleSm },
  note: { ...typography.bodySm, padding: space.sm, borderRadius: 8, overflow: "hidden" },
  card: { gap: space.sm },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  flex: { flex: 1 },
  offerTitle: { ...typography.subtitle },
  caption: { ...typography.caption },
  pinWrap: { gap: space.xs },
});
