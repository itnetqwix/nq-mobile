import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAppTranslation } from "@/i18n/useAppTranslation";
import { space, useThemedStyles } from "../../../theme";
import type { CmsLegalSlug } from "../../content/api/cmsApi";

type Props = {
  /** Kept so existing call sites compile; signup always accepts terms by continuing. */
  value?: boolean;
  onValueChange?: (next: boolean) => void;
  onOpenLegal?: (slug: CmsLegalSlug) => void;
  /** Signing up as an Expert: also link the Coach Agreement. */
  isCoach?: boolean;
};

export function LegalTermsAcceptance({ onOpenLegal, isCoach = false }: Props) {
  const { t } = useAppTranslation();
  const styles = useStyles();

  const LinkText = ({
    slug,
    label,
  }: {
    slug: CmsLegalSlug;
    label: string;
  }) => (
    <Text style={styles.link} onPress={() => onOpenLegal?.(slug)}>
      {label}
    </Text>
  );

  return (
    <View style={styles.row}>
      <Text style={styles.text}>
        {t("auth.legalTermsNotice", {
          defaultValue: "By creating an account, you agree to our",
        })}{" "}
        <LinkText slug="terms" label={t("auth.termsConditions")} />
        {", "}
        <LinkText slug="privacy" label={t("auth.privacyPolicy")} />
        {", "}
        <LinkText
          slug="cancellation"
          label={t("auth.cancellationPolicy", {
            defaultValue: "Cancellation policy",
          })}
        />
        {", "}
        <LinkText
          slug="cookies"
          label={t("auth.cookiePolicy", { defaultValue: "Cookie policy" })}
        />
        {", "}
        {isCoach ? null : <>{t("auth.legalTermsAnd")}{" "}</>}
        <LinkText
          slug="refund"
          label={t("auth.refundPolicy", { defaultValue: "Refund policy" })}
        />
        {isCoach ? (
          <>
            {", "}
            {t("auth.legalTermsAnd")}{" "}
            <LinkText
              slug="coach-agreement"
              label={t("auth.coachAgreement", { defaultValue: "Coach agreement" })}
            />
          </>
        ) : null}
        .{" "}
        {t("auth.legalNoTolerance", {
          defaultValue:
            "NetQwix has zero tolerance for objectionable content or abusive behavior. Content that breaks our terms is removed and the people responsible are removed from the platform. You can report or block anyone in the app.",
        })}
      </Text>
    </View>
  );
}

function useStyles() {
  return useThemedStyles((c) =>
    StyleSheet.create({
      row: {
        marginVertical: space.sm,
      },
      text: {
        fontSize: 13,
        color: c.textMuted,
        lineHeight: 18,
      },
      link: {
        color: c.brandAccent,
        fontWeight: "600",
        textDecorationLine: "underline",
      },
    })
  );
}
