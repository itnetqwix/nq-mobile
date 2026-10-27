import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import {
  Button,
  Card,
  GroupedRows,
  IconTile,
  PressableScale,
  TransactionRowSkeleton,
} from "../../../components/ui";
import { queryKeys } from "../../../lib/queryKeys";
import { space, typography, useThemedStyles } from "../../../theme";
import { fetchWalletLedger } from "../walletApi";
import { formatLedgerAmount, ledgerReferenceLabel } from "../lib/ledgerLabels";
import type { MenuStackParamList } from "../../../navigation/types";

const RECENT_COUNT = 3;

/**
 * Last few wallet movements right on the wallet home (the pattern banking/cash apps lead with),
 * so people see where their money went without opening the full Activity list.
 */
export function WalletRecentActivity() {
  const { t } = useAppTranslation();
  const styles = useStyles();
  const navigation = useNavigation<NativeStackNavigationProp<MenuStackParamList>>();
  const { data, isLoading, isError } = useQuery({
    queryKey: [...queryKeys.wallet.ledger, "recent"],
    queryFn: () => fetchWalletLedger(1, RECENT_COUNT),
    staleTime: 30_000,
  });
  const items = (data?.items ?? []).slice(0, RECENT_COUNT) as any[];

  return (
    <View>
      <View style={styles.header}>
        <Text style={styles.title}>{t("wallet.recentActivity", { defaultValue: "Recent activity" })}</Text>
        {items.length > 0 ? (
          <Pressable
            onPress={() => navigation.navigate("WalletActivity" as never)}
            accessibilityRole="button"
            hitSlop={space.sm}
          >
            <Text style={styles.link}>{t("wallet.seeAll", { defaultValue: "See all" })}</Text>
          </Pressable>
        ) : null}
      </View>

      <Card variant="outlined" padding={0} style={styles.card}>
        {isLoading ? (
          <View style={styles.skeletons}>
            {[0, 1, 2].map((i) => (
              <TransactionRowSkeleton key={i} />
            ))}
          </View>
        ) : isError || items.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>
              {isError
                ? t("wallet.recentError", { defaultValue: "Couldn't load your activity right now." })
                : t("wallet.recentEmpty", { defaultValue: "No activity yet. Add funds to book in one tap." })}
            </Text>
            {!isError ? (
              <Button
                label={t("wallet.addFunds")}
                size="sm"
                variant="secondary"
                fullWidth={false}
                leftIcon="add-circle-outline"
                onPress={() => navigation.navigate("WalletTopUp" as never)}
              />
            ) : null}
          </View>
        ) : (
          <GroupedRows inset={space.md + 40 + space.smd}>
            {items.map((item) => {
              const isCredit = item.entry_type === "credit";
              return (
                <PressableScale
                  key={item.entry_id}
                  pressedScale={0.99}
                  haptic="none"
                  style={styles.row}
                  onPress={() =>
                    item?.entry_id &&
                    navigation.navigate("TransactionDetail", { ledgerEntryId: String(item.entry_id) })
                  }
                >
                  <IconTile name="swap-horizontal" size="md" tone={isCredit ? "green" : "blue"} />
                  <View style={styles.rowText}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {ledgerReferenceLabel(item.reference_type, item.metadata)}
                    </Text>
                    <Text style={styles.rowDate} numberOfLines={1}>
                      {item.createdAt ? new Date(item.createdAt).toLocaleDateString() : ""}
                    </Text>
                  </View>
                  <Text style={[styles.amount, isCredit && styles.credit]} numberOfLines={1}>
                    {formatLedgerAmount(item.entry_type, item.amount_minor)}
                  </Text>
                </PressableScale>
              );
            })}
          </GroupedRows>
        )}
      </Card>
    </View>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      header: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginBottom: space.sm,
      },
      title: { ...typography.titleSm, color: c.textHeading },
      link: { ...typography.label, color: c.brandAccent },
      card: { overflow: "hidden" },
      skeletons: { padding: space.md, gap: space.sm },
      empty: { padding: space.md, gap: space.smd, alignItems: "flex-start" },
      emptyText: { ...typography.bodySm, color: c.textMuted },
      row: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.smd,
        paddingHorizontal: space.md,
        paddingVertical: space.smd,
        minHeight: 56,
      },
      rowText: { flex: 1, minWidth: 0, gap: space.xxs },
      rowTitle: { ...typography.bodyMdStrong, color: c.text },
      rowDate: { ...typography.caption, color: c.textMuted },
      amount: { ...typography.amountSm, color: c.text, flexShrink: 0, maxWidth: 120, textAlign: "right" },
      credit: { color: c.success },
    })
  );
}
