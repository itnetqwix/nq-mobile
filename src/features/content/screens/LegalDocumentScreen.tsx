import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import React from "react";
import { StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";
import { useQuery } from "@tanstack/react-query";
import { ScreenContainer, ScreenLoadingState } from "../../../components/ui";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { queryKeys } from "../../../lib/queryKeys";
import type { AuthStackParamList, HomeStackParamList } from "../../../navigation/types";
import { space, useThemeColors } from "../../../theme";
import { fetchCmsLegal, type CmsLegalSlug } from "../api/cmsApi";
import { buildLegalDocumentHtml } from "../legalDocumentHtml";
import {
  legalUrlForSlug,
  type LegalUrlSlug,
} from "../../../constants/legalUrls";

type Props =
  | NativeStackScreenProps<HomeStackParamList, "LegalDocument">
  | NativeStackScreenProps<AuthStackParamList, "LegalDocument">;

function useLegalDocument(slug: CmsLegalSlug) {
  return useQuery({
    queryKey: queryKeys.content.legal(slug),
    queryFn: () => fetchCmsLegal(slug),
    staleTime: 5 * 60_000,
  });
}

/** The document on its own, for places that cannot navigate to it (the re-consent gate). */
export function LegalDocumentBody({ slug }: { slug: CmsLegalSlug }) {
  const { t } = useAppTranslation();
  const c = useThemeColors();
  const { data, isLoading } = useLegalDocument(slug);

  if (isLoading && !data) {
    return <ScreenLoadingState variant="fullscreen" message={t("splash.preparing", { defaultValue: "Loading" })} />;
  }

  if (!data?.body_html) {
    return <WebView source={{ uri: legalUrlForSlug(slug as LegalUrlSlug) }} style={styles.web} />;
  }

  return (
    <WebView
      source={{
        html: buildLegalDocumentHtml({
          title: data.title,
          bodyHtml: data.body_html,
          textColor: c.text,
          mutedColor: c.textMuted,
          linkColor: c.brandNavy,
          bgColor: c.surface,
          version: data.version,
          publishedAt: data.published_at,
        }),
      }}
      style={styles.web}
    />
  );
}

export function LegalDocumentScreen({ route, navigation }: Props) {
  const slug = route.params.slug as CmsLegalSlug;
  const { t } = useAppTranslation();
  const { data } = useLegalDocument(slug);

  React.useLayoutEffect(() => {
    const titleBySlug: Record<CmsLegalSlug, string> = {
      privacy: t("settings.privacyPolicy"),
      terms: t("settings.termsConditions"),
      cancellation: t("settings.cancellationPolicy"),
      refund: t("settings.refundPolicy"),
      cookies: t("settings.cookiePolicy", { defaultValue: "Cookie policy" }),
      "coach-agreement": t("settings.coachAgreement", { defaultValue: "Coach agreement" }),
    };
    navigation.setOptions({
      title: data?.title ?? titleBySlug[slug],
    });
  }, [navigation, data?.title, slug, t]);

  return (
    <ScreenContainer scroll={false} padding={0}>
      <LegalDocumentBody slug={slug} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  web: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: space.xl },
});
