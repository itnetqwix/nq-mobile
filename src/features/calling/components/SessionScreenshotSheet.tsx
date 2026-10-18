/**
 * In-call screenshot gallery — vertical 2-up grid (full listing at game plan wrap-up).
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getS3ImageUrl } from "../../../lib/imageUtils";
import { pageSheetPaddingTop } from "../../../lib/ui/useOverlaySheetStyles";
import {
  parseReportScreenshotItems,
  reportScreenshotPreviewUrls,
  type ReportScreenshotItem,
} from "../reportDataUtils";
import { fetchSessionReport } from "../meetingReportApi";
import { Button, Card, EmptyState, Icon, Skeleton } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { layout, radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
import { ScreenshotPdfPreview } from "./ScreenshotPdfPreview";

type Props = {
  visible: boolean;
  sessionId: string;
  trainerId: string;
  traineeId: string;
  onClose: () => void;
  /** Keys already known locally (e.g. after a fresh capture). */
  extraKeys?: string[];
};

export function SessionScreenshotSheet({
  visible,
  sessionId,
  trainerId,
  traineeId,
  onClose,
  extraKeys = [],
}: Props) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles((palette) =>
    StyleSheet.create({
      root: {
        flex: 1,
        paddingHorizontal: space.lg,
        backgroundColor: palette.background,
      },
      header: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginBottom: space.xs,
      },
      headerText: { flex: 1, paddingRight: space.sm },
      title: { ...typography.titleSm, color: palette.text },
      sub: {
        ...typography.bodySm,
        color: palette.textMuted,
        marginTop: 2,
        lineHeight: 20,
      },
      closeBtn: {
        width: layout.minTapTarget,
        height: layout.minTapTarget,
        borderRadius: radii.pill,
        backgroundColor: palette.surfaceMuted,
        alignItems: "center",
        justifyContent: "center",
      },
      grid: {
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: "space-between",
        rowGap: space.sm,
        paddingBottom: space.lg,
      },
      cardWrap: { width: "48.5%" },
      cardInner: { overflow: "hidden", gap: space.xs },
      thumb: {
        width: "100%",
        aspectRatio: 16 / 10,
        borderRadius: radii.sm,
        backgroundColor: palette.surfaceMuted,
      },
      frameLabel: { ...typography.overline, color: palette.brandNavy },
      itemTitle: { ...typography.label, color: palette.text },
      itemNotes: { ...typography.caption, color: palette.textMuted },
      skeletonGrid: {
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: "space-between",
        rowGap: space.sm,
        flex: 1,
      },
      skeletonTile: { width: "48.5%", aspectRatio: 16 / 10, borderRadius: radii.md },
      footer: {
        paddingTop: space.sm,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: palette.border,
      },
    })
  );
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<ReportScreenshotItem[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchSessionReport({
        sessions: sessionId,
        trainer: trainerId,
        trainee: traineeId,
      });
      const data = res?.data ?? res;
      const fromApi = parseReportScreenshotItems(data?.reportData);
      const known = new Set(fromApi.map((i) => i.imageUrl));
      const extras = extraKeys
        .filter((k) => k && !known.has(k))
        .map((imageUrl) => ({ imageUrl, title: "", description: "" }));
      setItems([...fromApi, ...extras]);
    } catch {
      setItems(
        [...new Set(extraKeys)].map((imageUrl) => ({
          imageUrl,
          title: "",
          description: "",
        }))
      );
    } finally {
      setLoading(false);
    }
  }, [extraKeys, sessionId, traineeId, trainerId]);

  useEffect(() => {
    if (visible) void load();
  }, [visible, load]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.root,
          {
            paddingTop: pageSheetPaddingTop(insets, space.md),
            paddingBottom: insets.bottom + space.md,
          },
        ]}
      >
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.title}>{t("calling.screenshotGallery.title")}</Text>
            <Text style={styles.sub}>{t("calling.screenshotGallery.subtitle")}</Text>
          </View>
          <Pressable
            onPress={onClose}
            style={styles.closeBtn}
            accessibilityRole="button"
            accessibilityLabel={t("calling.screenshotGallery.close")}
          >
            <Icon name="close" size={22} color={c.text} />
          </Pressable>
        </View>

        {loading ? (
          <View style={styles.skeletonGrid}>
            {[0, 1, 2, 3].map((i) => (
              <View key={i} style={styles.skeletonTile}>
                <Skeleton width="100%" height={120} radius={radii.md} />
              </View>
            ))}
          </View>
        ) : items.length === 0 ? (
          <EmptyState
            icon="camera-outline"
            title={t("calling.screenshotGallery.empty")}
            description={t("calling.screenshotGallery.emptyHint", {
              defaultValue: "Capture frames during the lesson to build your game plan.",
            })}
          />
        ) : (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={styles.grid}
            showsVerticalScrollIndicator={false}
          >
            {items.map((item, index) => (
              <View key={`${item.imageUrl}-${index}`} style={styles.cardWrap}>
                <Card variant="outlined" padding="sm" style={styles.cardInner}>
                  {(() => {
                    const preview = reportScreenshotPreviewUrls(item.imageUrl);
                    return (
                      <ScreenshotPdfPreview
                        uri={preview.primary || getS3ImageUrl(item.imageUrl)}
                        fallbackUri={preview.fallback}
                        style={styles.thumb}
                        resizeMode="contain"
                      />
                    );
                  })()}
                  <Text style={styles.frameLabel}>
                    {t("calling.screenshotGallery.frame", { index: index + 1 })}
                  </Text>
                  {item.title ? (
                    <Text style={styles.itemTitle} numberOfLines={2}>
                      {item.title}
                    </Text>
                  ) : null}
                  {item.description ? (
                    <Text style={styles.itemNotes} numberOfLines={3}>
                      {item.description}
                    </Text>
                  ) : null}
                </Card>
              </View>
            ))}
          </ScrollView>
        )}

        <View style={styles.footer}>
          <Button
            label={t("calling.screenshotGallery.continue")}
            variant="primary"
            onPress={onClose}
          />
        </View>
      </View>
    </Modal>
  );
}
