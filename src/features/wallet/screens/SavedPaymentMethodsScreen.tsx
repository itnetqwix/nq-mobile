/**
 * Saved Payment Methods screen.
 *
 * Lists every card / wallet token the user has added to NetQwix. We render
 * the brand icon + masked last-4 so users can pick the right card without
 * exposing the full PAN. The default card is highlighted with a pill and is
 * pinned to the top of the list so it's easy to find.
 *
 * Why a dedicated screen?
 *   - Settings → Privacy → Cards is a standard pattern users expect.
 *   - Auto top-up needs to reference a `paymentMethodId`; this is where
 *     they discover/manage that linkage.
 *   - GDPR: users have the right to remove individual stored methods.
 *
 * The API is best-effort — if the server hasn't shipped the endpoint yet
 * we render the empty state instead of an error toast.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useCallback, useState } from "react";
import { FlashList } from "@shopify/flash-list";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown, FadeOutLeft, LinearTransition } from "react-native-reanimated";
import { useReduceMotion } from "../../../lib/a11y/useReduceMotion";
import {
  ConfirmSheet,
  EmptyState,
  IconTile,
  MorphRefreshScrollSurface,
  PaymentMethodRowSkeleton,
  Pill,
  PressableScale,
  SkeletonGroup,
} from "../../../components/ui";
import {
  FLASHLIST_PERF_DEFAULTS,
} from "../../../lib/lists/flatListPerf";
import { notify } from "../../../lib/ui/notify";
import { paymentBrandColors } from "../../../theme/brandColors";
import { durations, radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { queryKeys } from "../../../lib/queryKeys";
import {
  deleteSavedPaymentMethod,
  fetchAutoTopUpRule,
  fetchSavedPaymentMethods,
  makePaymentMethodDefault,
  type SavedPaymentMethod,
} from "../walletApi";
import { useSaveCardFlow } from "../hooks/useSaveCardFlow";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { WalletStackParamList } from "../navigation/WalletNavigator";
import { Icon, type IconName } from "@/components/ui";

type Props = NativeStackScreenProps<WalletStackParamList, "WalletPaymentMethods">;

/**
 * Card-brand → icon mapping. Hugeicons doesn't ship per-brand glyphs so we
 * fall back to generic `card-outline` for unrecognised brands; the brand
 * label below the last-4 still clarifies which card it is.
 */
function brandLabel(brand: string): string {
  switch (brand) {
    case "visa":
      return "Visa";
    case "mastercard":
      return "Mastercard";
    case "amex":
      return "American Express";
    case "discover":
      return "Discover";
    case "diners":
      return "Diners Club";
    case "jcb":
      return "JCB";
    case "unionpay":
      return "UnionPay";
    default:
      return brand.toUpperCase();
  }
}

/** ponytail: fixed payment-network hues — not theme tokens. */
function brandColor(brand: string): string {
  switch (brand) {
    case "visa":
      return paymentBrandColors.visa;
    case "mastercard":
      return paymentBrandColors.mastercard;
    case "amex":
      return paymentBrandColors.amex;
    case "discover":
      return paymentBrandColors.discover;
    default:
      return paymentBrandColors.default;
  }
}

function PaymentRow({
  method,
  onMakeDefault,
  onRemove,
}: {
  method: SavedPaymentMethod;
  onMakeDefault: (id: string) => void;
  onRemove: (id: string, isDefault: boolean) => void;
}) {
  const styles = usePaymentMethodStyles();
  const c = useThemeColors();
  const { t  } = useAppTranslation();
  const reduceMotion = useReduceMotion();
  const isWallet = !!method.walletType;
  const iconName: IconName = isWallet
    ? method.walletType === "apple_pay"
      ? "logo-apple"
      : "wallet-outline"
    : "card-outline";

  const label = isWallet
    ? method.walletType === "apple_pay"
      ? t("wallet.cards.applePay")
      : t("wallet.cards.googlePay")
    : brandLabel(method.brand);

  const expiry =
    method.expMonth && method.expYear
      ? `${String(method.expMonth).padStart(2, "0")}/${String(method.expYear).slice(-2)}`
      : null;

  return (
    <Animated.View
      style={styles.row}
      entering={reduceMotion ? undefined : FadeInDown.duration(durations.slow)}
      exiting={reduceMotion ? undefined : FadeOutLeft.duration(durations.base)}
      layout={reduceMotion ? undefined : LinearTransition.duration(durations.base)}
    >
      <View style={[styles.brandBox, { backgroundColor: brandColor(method.brand) }]}>
        <Icon name={iconName} size={22} color={c.brandTextOn} />
      </View>
      <View style={styles.rowInfo}>
        <View style={styles.rowTitleLine}>
          <Text style={styles.brandText} numberOfLines={1}>
            {label}
          </Text>
          {method.isDefault ? (
            <Pill label={t("wallet.cards.default")} tone="success" />
          ) : null}
        </View>
        <Text style={styles.last4}>•••• {method.last4}</Text>
        {expiry ? <Text style={styles.meta}>{t("wallet.cards.expires", { value: expiry })}</Text> : null}
      </View>
      <View style={styles.rowActions}>
        {!method.isDefault ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={t("wallet.cards.makeDefault")}
            onPress={() => onMakeDefault(method.id)}
            style={styles.iconBtn}
          >
            <Icon name="star-outline" size={18} color={c.iconPrimary} />
          </PressableScale>
        ) : null}
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={t("wallet.cards.remove")}
          onPress={() => onRemove(method.id, !!method.isDefault)}
          style={styles.iconBtn}
        >
          <Icon name="trash-outline" size={18} color={c.danger} />
        </PressableScale>
      </View>
    </Animated.View>
  );
}

function usePaymentMethodStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      root: { flex: 1, backgroundColor: c.background },
      list: { padding: space.md, gap: space.sm },
      addCardRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        padding: space.md,
        marginBottom: space.sm,
        borderRadius: radii.xl,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: c.border,
        backgroundColor: c.brandSubtle,
      },
      addCardTitle: { ...typography.bodyMdStrong, color: c.text },
      addCardSub: { ...typography.caption, color: c.textMuted, marginTop: 2 },
      row: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        padding: space.md,
        borderRadius: radii.xl,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: c.border,
        backgroundColor: c.surfaceElevated,
        marginBottom: space.sm,
      },
      brandBox: {
        width: 44,
        height: 32,
        borderRadius: 6,
        alignItems: "center",
        justifyContent: "center",
      },
      rowInfo: { flex: 1, minWidth: 0, gap: 2 },
      rowTitleLine: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: space.sm },
      brandText: { ...typography.bodyMdStrong, color: c.text, flexShrink: 1 },
      last4: { ...typography.bodySm, color: c.text, letterSpacing: 1 },
      meta: { ...typography.caption, color: c.textMuted, marginTop: 2 },
      rowActions: { flexDirection: "row", gap: space.xs },
      iconBtn: {
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: "center",
        justifyContent: "center",
      },
      center: { flex: 1, alignItems: "center", justifyContent: "center" },
    })
  );
}

export function SavedPaymentMethodsScreen({ navigation }: Props) {
  const styles = usePaymentMethodStyles();
  const c = useThemeColors();
  const { t  } = useAppTranslation();
  const queryClient = useQueryClient();
  const { busy: saveCardBusy, runSaveCard } = useSaveCardFlow();

  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: queryKeys.wallet.paymentMethods,
    queryFn: fetchSavedPaymentMethods,
    staleTime: 60_000,
  });

  const makeDefaultMut = useMutation({
    mutationFn: makePaymentMethodDefault,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.wallet.paymentMethods });
      void queryClient.invalidateQueries({ queryKey: queryKeys.wallet.autoTopUp });
    },
    onError: () => {
      notify.error(t("wallet.cards.makeDefaultError", { defaultValue: "Couldn't update your default card." }));
    },
  });

  const removeMut = useMutation({
    mutationFn: deleteSavedPaymentMethod,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.wallet.paymentMethods });
      void queryClient.invalidateQueries({ queryKey: queryKeys.wallet.autoTopUp });
      setPendingRemoveId(null);
    },
    onError: () => {
      setPendingRemoveId(null);
      notify.error(t("wallet.cards.removeError", { defaultValue: "Couldn't remove this card." }));
    },
  });

  const [pendingRemoveId, setPendingRemoveId] = useState<string | null>(null);
  const [pendingAutoTopUpCardId, setPendingAutoTopUpCardId] = useState<string | null>(null);

  const handleAddCard = useCallback(async () => {
    const result = await runSaveCard();
    if (result.ok) {
      await queryClient.invalidateQueries({ queryKey: queryKeys.wallet.paymentMethods });
      await queryClient.invalidateQueries({ queryKey: queryKeys.wallet.autoTopUp });
      notify.success(
        t("wallet.cards.savedBody", {
          defaultValue: "Your payment method is ready for top-ups and checkout.",
        })
      );
      return;
    }
    if (result.code === "canceled") return;
    notify.error(result.message);
  }, [queryClient, runSaveCard, t]);

  const handleMakeDefault = useCallback(
    (id: string) => {
      makeDefaultMut.mutate(id);
    },
    [makeDefaultMut]
  );

  const handleRemove = useCallback(
    (id: string, isDefault: boolean) => {
      if (!isDefault) {
        setPendingRemoveId(id);
        return;
      }

      void fetchAutoTopUpRule()
        .then((rule) => {
          if (rule?.enabled && rule.paymentMethodId === id) {
            setPendingAutoTopUpCardId(id);
            return;
          }
          setPendingRemoveId(id);
        })
        .catch(() => setPendingRemoveId(id));
    },
    []
  );

  if (isLoading) {
    return (
      <View style={styles.root}>
        <SkeletonGroup
          count={3}
          gap={space.sm}
          style={{ padding: space.md }}
          renderRow={() => <PaymentMethodRowSkeleton />}
        />
      </View>
    );
  }

  /**
   * Sort default first → newest added → fallback to brand sort. The user
   * sees the most relevant card at the top without us needing a separate
   * "Default" section header.
   */
  const sorted = [...(data ?? [])].sort((a, b) => {
    if (a.isDefault && !b.isDefault) return -1;
    if (b.isDefault && !a.isDefault) return 1;
    return (b.addedAt ?? "").localeCompare(a.addedAt ?? "");
  });

  return (
    <View style={styles.root}>
      <MorphRefreshScrollSurface onRefresh={refetch} externalRefreshing={isRefetching}>
        {({ refreshControl, onScroll, scrollEventThrottle }) => (
      <FlashList
        data={sorted}
        keyExtractor={(m) => m.id}
        contentContainerStyle={styles.list}
        refreshControl={refreshControl}
        onScroll={onScroll}
        scrollEventThrottle={scrollEventThrottle}
        {...FLASHLIST_PERF_DEFAULTS}
        renderItem={({ item }) => (
          <PaymentRow method={item} onMakeDefault={handleMakeDefault} onRemove={handleRemove} />
        )}
        ListHeaderComponent={
          <PressableScale
            style={styles.addCardRow}
            onPress={() => void handleAddCard()}
            disabled={saveCardBusy}
            accessibilityRole="button"
          >
            <IconTile name="add-circle-outline" size="md" solid />
            <View style={{ flex: 1 }}>
              <Text style={styles.addCardTitle}>
                {t("wallet.cards.addCard", { defaultValue: "Add a card" })}
              </Text>
              <Text style={styles.addCardSub}>
                {t("wallet.cards.addCardSub", {
                  defaultValue: "Save a card for top-ups and checkout — no charge.",
                })}
              </Text>
            </View>
            {saveCardBusy ? (
              <ActivityIndicator size="small" color={c.brandAccent} />
            ) : (
              <Icon name="chevron-forward" size={18} color={c.textMuted} />
            )}
          </PressableScale>
        }
        ListEmptyComponent={
          <EmptyState
            icon="card-outline"
            title={t("wallet.cards.emptyTitle")}
            description={t("wallet.cards.emptyDescription")}
          />
        }
      />
        )}
      </MorphRefreshScrollSurface>
      <ConfirmSheet
        visible={!!pendingRemoveId}
        title={t("wallet.cards.removeTitle")}
        description={t("wallet.cards.removeBody")}
        confirmLabel={t("wallet.cards.remove")}
        cancelLabel={t("common.cancel")}
        destructive
        busy={removeMut.isPending}
        onConfirm={() => pendingRemoveId && removeMut.mutate(pendingRemoveId)}
        onCancel={() => setPendingRemoveId(null)}
      />
      <ConfirmSheet
        visible={!!pendingAutoTopUpCardId}
        title={t("wallet.autoTopUp.removeDefaultTitle", { defaultValue: "Card used for auto top-up" })}
        description={t("wallet.autoTopUp.removeDefaultBody", {
          defaultValue:
            "This card is linked to auto top-up. Set another default card first, or turn off auto top-up.",
        })}
        confirmLabel={t("wallet.autoTopUp.disable", { defaultValue: "Turn off auto top-up" })}
        cancelLabel={t("common.cancel")}
        onConfirm={() => {
          setPendingAutoTopUpCardId(null);
          navigation.navigate("WalletAutoTopUp");
        }}
        onCancel={() => setPendingAutoTopUpCardId(null)}
      />
    </View>
  );
}
