import React, { useCallback, useMemo } from "react";
import { Alert, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import {
  Card,
  EmptyState,
  GroupedRows,
  Header,
  ListRow,
  Pill,
  ScreenContainer,
  SectionHeader,
  SkeletonRow,
  type IconName,
} from "../../../components/ui";
import { queryKeys } from "../../../lib/queryKeys";
import { radii, space, useThemeColors, useThemedStyles } from "../../../theme";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import {
  fetchEducationResources,
  type EducationResource,
  type EducationResourceType,
} from "../api/educationApi";
import { groupEducationResources } from "../lib/groupEducationResources";
import { openEducationResource } from "../lib/openEducationResource";

const TYPE_ICON: Record<EducationResourceType, IconName> = {
  pdf: "document-text-outline",
  video: "play-circle-outline",
  link: "link-outline",
};

/** Coach "Learn" library: guides, PDFs and how-to videos, grouped by category. */
export function EducationScreen() {
  const navigation = useNavigation();
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const styles = useStyles();

  const q = useQuery({
    queryKey: queryKeys.content.education,
    queryFn: fetchEducationResources,
    staleTime: 60_000,
  });

  const fallbackCategory = t("education.uncategorized", { defaultValue: "General" });
  const sections = useMemo(
    () => groupEducationResources(q.data ?? [], fallbackCategory),
    [q.data, fallbackCategory]
  );

  const typeLabel = useCallback(
    (type: EducationResourceType) =>
      type === "pdf"
        ? t("education.typePdf", { defaultValue: "PDF" })
        : type === "video"
          ? t("education.typeVideo", { defaultValue: "Video" })
          : t("education.typeLink", { defaultValue: "Link" }),
    [t]
  );

  const open = useCallback(
    async (item: EducationResource) => {
      const opened = await openEducationResource(item);
      if (!opened) {
        Alert.alert(
          t("education.openFailedTitle", { defaultValue: "Couldn't open this" }),
          t("education.openFailedBody", { defaultValue: "The link didn't open. Please try again in a moment." })
        );
      }
    },
    [t]
  );

  const header = (
    <Header
      title={t("education.title", { defaultValue: "Learn" })}
      subtitle={t("education.subtitle", {
        defaultValue: "Guides, PDFs and how-to videos to help you get the most from NetQwix.",
      })}
      onBack={() => navigation.goBack()}
    />
  );

  if (q.isLoading) {
    return (
      <ScreenContainer scroll={false}>
        {header}
        <View style={styles.list}>
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
        </View>
      </ScreenContainer>
    );
  }

  if (q.isError && sections.length === 0) {
    return (
      <ScreenContainer scroll={false}>
        {header}
        <EmptyState
          icon="cloud-offline-outline"
          title={t("education.errorTitle", { defaultValue: "Couldn't load the library" })}
          description={t("education.errorBody", { defaultValue: "Check your connection and try again." })}
          actionLabel={t("education.retry", { defaultValue: "Try again" })}
          onAction={() => void q.refetch()}
        />
      </ScreenContainer>
    );
  }

  if (sections.length === 0) {
    return (
      <ScreenContainer scroll={false}>
        {header}
        <EmptyState
          icon="school-outline"
          title={t("education.emptyTitle", { defaultValue: "Nothing here yet" })}
          description={t("education.emptyBody", {
            defaultValue: "Guides and videos will show up here as soon as they're ready.",
          })}
        />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scroll={false}>
      {header}
      <ScrollView
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.brand} />
        }
      >
        {sections.map((section) => (
          <View key={section.category}>
            <SectionHeader label={section.category} variant="title" />
            <Card variant="outlined" padding={0} style={styles.group}>
              <GroupedRows>
                {section.items.map((item) => (
                  <ListRow
                    key={item._id}
                    icon={TYPE_ICON[item.type] ?? "link-outline"}
                    title={item.title}
                    subtitle={item.description || undefined}
                    subtitleLines={3}
                    rightAdornment={<Pill label={typeLabel(item.type)} tone={item.type === "video" ? "brand" : "neutral"} />}
                    accessibilityLabel={t("education.openA11y", {
                      defaultValue: "Open {{title}}",
                      title: item.title,
                    })}
                    onPress={() => void open(item)}
                  />
                ))}
              </GroupedRows>
            </Card>
          </View>
        ))}
      </ScrollView>
    </ScreenContainer>
  );
}

function useStyles() {
  return useThemedStyles(() =>
    StyleSheet.create({
      list: { paddingHorizontal: space.md, paddingBottom: space.xl, gap: space.xs },
      group: { borderRadius: radii.xl, overflow: "hidden" },
    })
  );
}
