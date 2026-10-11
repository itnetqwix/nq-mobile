/**
 * In-call screenshot gallery — vertical 2-up grid (full listing at game plan wrap-up).
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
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
import { Button, Icon } from "@/components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { radii, space, typography, useThemeColors, useThemedStyles } from "../../../theme";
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
      title: { ...typography.titleSm, color: palette.text, flex: 1 },
      closeBtn: {
        width: 44,
        height: 44,
        alignItems: "center",
        justifyContent: "center",
      },
      sub: { ...typography.bodySm, color: palette.textMuted, marginBottom: space.md },
      empty: { ...typography.bodyMd, color: palette.textMuted, marginTop: space.lg },
      grid: {
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: "space-between",
        rowGap: space.sm,
        paddingBottom: space.lg,
      },
      card: {
        width: "48.5%",
        backgroundColor: palette.surfaceElevated,
        borderRadius: radii.md,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.border,
        padding: space.sm,
        gap: space.xs,
      },
      thumb: {
        width: "100%",
        aspectRatio: 16 / 10,
        borderRadius: radii.sm,
        backgroundColor: palette.surfaceMuted,
      },
      frameLabel: { ...typography.overline, color: palette.brandNavy },
      itemTitle: { ...typography.label, color: palette.text },
      itemNotes: { ...typography.caption, color: palette.textMuted },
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
          <Text style={styles.title}>{t("calling.screenshotGallery.title")}</Text>
          <Pressable
            onPress={onClose}
            style={styles.closeBtn}
            accessibilityRole="button"
            accessibilityLabel={t("calling.screenshotGallery.close")}
          >
            <Icon name="close" size={24} color={c.text} />
          </Pressable>
        </View>
        <Text style={styles.sub}>{t("calling.screenshotGallery.subtitle")}</Text>

        {loading ? (
          <ActivityIndicator style={{ marginTop: space.xl }} color={c.brandNavy} />
        ) : items.length === 0 ? (
          <Text style={styles.empty}>{t("calling.screenshotGallery.empty")}</Text>
        ) : (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={styles.grid}
            showsVerticalScrollIndicator={false}
          >
            {items.map((item, index) => (
              <View key={`${item.imageUrl}-${index}`} style={styles.card}>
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
              </View>
            ))}
          </ScrollView>
        )}

        <Button
          label={t("calling.screenshotGallery.continue")}
          variant="primary"
          onPress={onClose}
        />
      </View>
    </Modal>
  );
}
